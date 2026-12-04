import { expect, test, describe, beforeEach, afterEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/svelte";
import CreateProjectDialog from "#lib/components/composites/project-components/CreateProjectDialog.svelte";
import userEvent from "@testing-library/user-event";
import { mockUserContext, waitForDialogFocus } from "#tests/integration/test-helper.js";
import { mockApi, mockFailedApi, mockPendingApi } from "#tests/setupTest.js";
import { ApiError } from "#lib/api/errors.js";
import { createProject } from "#lib/api/project.js";
import { getInviteCandidates, inviteUserToProject } from "#lib/api/invitation.js";
import { goto } from "$app/navigation";
import { createProject as createDemoProject, createUser } from "#tests/model-builder.js";

describe("CreateProjectDialog", () => {
    const invitee = createUser({
        email: "ada.lovelace@example.com",
        firstName: "Ada",
        lastName: "Lovelace",
    });
    const secondInvitee = createUser({
        email: "alan.turing@example.com",
        firstName: "Alan",
        lastName: "Turing",
    });

    beforeEach(() => {
        mockApi(createProject, createDemoProject());
        mockApi(inviteUserToProject, undefined);
        mockApi(getInviteCandidates, [invitee, secondInvitee]);
    });

    afterEach(async () => {
        vi.restoreAllMocks();
    });

    async function openCreateProjectDialogIfNotOpen() {
        const user = userEvent.setup();

        const dialog = screen.queryByTestId("dialog-content");
        if (dialog?.getAttribute("data-state") === "open") {
            return;
        }

        const trigger = screen.getByRole("button", { name: "Create new Project" });
        await waitFor(() => {
            expect(trigger).not.toHaveStyle({ pointerEvents: "none" });
        });

        await user.click(trigger);

        await waitFor(() => {
            expect(screen.getByTestId("dialog-content")).toHaveAttribute("data-state", "open");
        });
        // The dialog moves the focus once it opened, which would swallow the keys typed meanwhile
        await waitForDialogFocus();
    }

    async function closeCreateProjectDialog() {
        const user = userEvent.setup();
        await user.click(screen.getByRole("button", { name: "Cancel" }));
    }

    async function submitNewProject(invitees = [invitee]) {
        const user = userEvent.setup();
        await openCreateProjectDialogIfNotOpen();

        const projectNameInput = screen.getByRole("textbox", { name: "Name" });
        await user.type(projectNameInput, "Test project");
        await user.tab();

        const membersInput = screen.getByRole("textbox", { name: "Members" });
        for (const { email } of invitees) {
            await user.type(membersInput, email);
            await user.tab();
        }

        const createButton = screen.getByRole("button", { name: "Create Project" });
        await user.click(createButton);
    }

    test("When the component is rendered, then the trigger button is shown, but no dialog", () => {
        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        expect(screen.getByText("Create new Project")).toBeInTheDocument();
        expect(
            screen.queryByText("Start a new SLR and invite other members."),
        ).not.toBeInTheDocument();
    });

    test("When the trigger button is clicked, then the dialog for creating the project is opened", async () => {
        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await openCreateProjectDialogIfNotOpen();

        expect(screen.getByText("Start a new SLR and invite other members.")).toBeInTheDocument();
    });

    test("When the dialog is closed, then the invitation candidates and project name inputs are reset", async () => {
        const user = userEvent.setup();
        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await openCreateProjectDialogIfNotOpen();

        const projectNameInput = screen.getByRole("textbox", { name: "Name" });
        await user.type(projectNameInput, "Test project");
        await user.tab();

        const membersInput = screen.getByRole("textbox", { name: "Members" });
        await user.type(membersInput, invitee.email);
        await user.tab();

        const chip = screen.getByText(invitee.firstName, { exact: false });
        expect(chip).toBeInTheDocument();

        const cancelButton = screen.getByRole("button", { name: "Cancel" });
        await user.click(cancelButton);

        await openCreateProjectDialogIfNotOpen();

        const chipAfterCancel = screen.queryByText(invitee.firstName, {
            exact: false,
        });
        expect(chipAfterCancel).not.toBeInTheDocument();
        const inputProjectName = screen.queryByText("Test project");
        expect(inputProjectName).not.toBeInTheDocument();
    });

    test("When the project name is not valid, then no project is created", async () => {
        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        const user = userEvent.setup();
        await openCreateProjectDialogIfNotOpen();

        const createButton = screen.getByRole("button", { name: "Create Project" });
        await user.click(createButton);

        expect(
            screen.queryByText("Success! Your new project has been created successfully.", {
                exact: false,
            }),
        ).not.toBeInTheDocument();
    });

    test("When the project was created and the user were invited successfully, then a success dialog is opened", async () => {
        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await submitNewProject();

        expect(
            await screen.findByText("Success! Your new project has been created successfully.", {
                exact: false,
            }),
        ).toBeInTheDocument();
    });

    test("When an error occurred during creating the project, then an error message is displayed", async () => {
        mockFailedApi(createProject);

        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await submitNewProject();

        expect(await screen.findByText("Failed to Create Project")).toBeInTheDocument();
        expect(
            screen.queryByText("Success! Your new project has been created successfully.", {
                exact: false,
            }),
        ).not.toBeInTheDocument();

        await closeCreateProjectDialog();

        mockApi(createProject, createDemoProject());
        mockFailedApi(inviteUserToProject);

        await submitNewProject();

        expect(await screen.findByText("Failed to Invite Members")).toBeInTheDocument();
        expect(
            screen.queryByText("Success! Your new project has been created successfully.", {
                exact: false,
            }),
        ).not.toBeInTheDocument();
    });

    test("When the invitations failed and the user tries again, then the project is created only once", async () => {
        const createProjectCall = mockApi(
            createProject,
            createDemoProject({ id: "created-project" }),
        );
        mockFailedApi(inviteUserToProject);

        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await submitNewProject();
        expect(await screen.findByText("Failed to Invite Members")).toBeInTheDocument();

        const inviteUserCall = mockApi(inviteUserToProject, undefined);
        const user = userEvent.setup();
        await user.click(screen.getByRole("button", { name: "Create Project" }));

        expect(
            await screen.findByText("Success! Your new project has been created successfully.", {
                exact: false,
            }),
        ).toBeInTheDocument();
        expect(createProjectCall).toHaveBeenCalledOnce();
        expect(inviteUserCall).toHaveBeenCalledExactlyOnceWith("created-project", invitee.email);
    });

    test("When the dialog was closed after the invitations failed and the next project creation fails, then nobody is invited to the earlier project", async () => {
        mockApi(createProject, createDemoProject({ id: "created-project" }));
        mockFailedApi(inviteUserToProject);

        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await submitNewProject();
        expect(await screen.findByText("Failed to Invite Members")).toBeInTheDocument();
        await closeCreateProjectDialog();

        mockFailedApi(createProject);
        const inviteUserCall = mockApi(inviteUserToProject, undefined);
        await submitNewProject();

        expect(await screen.findByText("Failed to Create Project")).toBeInTheDocument();
        expect(inviteUserCall).not.toHaveBeenCalled();
        expect(
            screen.queryByText("Success! Your new project has been created successfully.", {
                exact: false,
            }),
        ).not.toBeInTheDocument();
    });

    test("When the invitations failed, then the error says so and the project name can't be changed anymore", async () => {
        mockFailedApi(inviteUserToProject);

        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await submitNewProject();

        expect(await screen.findByText("Failed to Invite Members")).toBeInTheDocument();
        expect(screen.getByText("The project was created", { exact: false })).toBeInTheDocument();
        expect(screen.queryByText("Failed to Create Project")).not.toBeInTheDocument();
        expect(screen.getByRole("textbox", { name: "Name" })).toBeDisabled();
    });

    test("When the dialog is closed while the project is being created, then it stays open and the new project can be opened afterwards", async () => {
        const createProjectCall = mockPendingApi(createProject);

        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await submitNewProject();
        expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
        await closeCreateProjectDialog();

        expect(screen.getByTestId("dialog-content")).toHaveAttribute("data-state", "open");

        createProjectCall.resolve(createDemoProject({ id: "created-project" }));

        const user = userEvent.setup();
        await user.click(await screen.findByRole("button", { name: "Open" }));

        expect(goto).toHaveBeenCalledWith(
            expect.stringContaining("/project/created-project/dashboard"),
        );
    });

    test("When some invitations failed and the user tries again, then only the failed ones are sent again", async () => {
        mockApi(createProject, createDemoProject({ id: "created-project" }));
        mockApi(inviteUserToProject, undefined).mockImplementation(async (_projectId, email) => {
            if (email === secondInvitee.email) {
                throw new ApiError("unknown", "");
            }
        });

        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await submitNewProject([invitee, secondInvitee]);
        expect(await screen.findByText("Failed to Invite Members")).toBeInTheDocument();

        const retriedInviteUserCall = mockApi(inviteUserToProject, undefined);
        const user = userEvent.setup();
        await user.click(screen.getByRole("button", { name: "Create Project" }));

        expect(
            await screen.findByText("Success! Your new project has been created successfully.", {
                exact: false,
            }),
        ).toBeInTheDocument();
        expect(retriedInviteUserCall).toHaveBeenCalledExactlyOnceWith(
            "created-project",
            secondInvitee.email,
        );
    });

    test("When the invitations failed and the user tries again, then the old error is hidden while the invitations are resent", async () => {
        mockApi(createProject, createDemoProject({ id: "created-project" }));
        mockFailedApi(inviteUserToProject);

        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await submitNewProject();
        expect(await screen.findByText("Failed to Invite Members")).toBeInTheDocument();

        const retriedInviteUserCall = mockPendingApi(inviteUserToProject);
        const user = userEvent.setup();
        await user.click(screen.getByRole("button", { name: "Create Project" }));

        await waitFor(() => expect(retriedInviteUserCall.call).toHaveBeenCalled());
        expect(screen.queryByText("Failed to Invite Members")).not.toBeInTheDocument();
        retriedInviteUserCall.resolve(undefined);
    });

    test("When opening the created project fails, then the open button stops loading", async () => {
        vi.mocked(goto).mockRejectedValueOnce(new Error("navigation failed"));
        vi.spyOn(console, "error").mockImplementation(() => {});

        render(CreateProjectDialog, {
            target: document.body,
            context: mockUserContext,
        });

        await submitNewProject();
        const user = userEvent.setup();
        const openButton = await screen.findByRole("button", { name: "Open" });
        await user.click(openButton);

        await waitFor(() => expect(goto).toHaveBeenCalled());
        await waitFor(() => expect(screen.getByRole("button", { name: "Open" })).toBeEnabled());
    });
});
