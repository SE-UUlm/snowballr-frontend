import { render, screen, waitFor } from "@testing-library/svelte";
import { describe, expect, test, vi } from "vitest";
import PaperDecisionButton from "#lib/components/composites/paper-components/paper-view/PaperDecisionButton.svelte";
import userEvent from "@testing-library/user-event";
import { ReviewDecision } from "@se-uulm/snowballr-grpc-client/review";
import { mockApi, mockFailedApi } from "#tests/setupTest.js";
import { createReview } from "#lib/api/review.js";
import {
    type IsProjectArchivedContext,
    mockIsProjectArchivedContext,
    mockSelectedCriteriaContextWithInitialData,
    type SelectedCriteriaContext,
    type WasReviewedContext,
} from "#tests/integration/test-helper.js";
import { ProjectPapers } from "#tests/example-data.js";
import { projectPaperLoading } from "#lib/global-state/project-paper-loading-state.svelte.js";
import { goto } from "$app/navigation";
import { toast } from "svelte-sonner";
import {
    createProject,
    createProjectPaper,
    createReview as buildReview,
} from "#tests/model-builder.js";

vi.mock("svelte-sonner", () => ({
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

type CombinedContext = SelectedCriteriaContext | WasReviewedContext | IsProjectArchivedContext;

const project = createProject({ id: "project-1" });

describe("PaperDecisionButton", () => {
    test("When the variant is 'accept', then button is visualized and acts as the accept button ", async () => {
        const mockCall = mockApi(createReview, buildReview());

        render(PaperDecisionButton, {
            context: new Map<symbol, CombinedContext>([
                ...mockSelectedCriteriaContextWithInitialData(["1"]),
                ...mockIsProjectArchivedContext(),
            ]),
            props: {
                variant: "accepted",
                project,
                loadingProjectPaper: Promise.resolve(ProjectPapers.demoProjectPaper1),
            },
        });
        projectPaperLoading.isLoading = false;

        const acceptButton = screen.getByRole("button");
        expect(acceptButton).toBeInTheDocument();
        await waitFor(() => expect(acceptButton).toHaveTextContent("Accept"));
        expect(acceptButton).toHaveClass("bg-accept-green");

        await userEvent.hover(acceptButton);
        await waitFor(() => expect(acceptButton).toHaveAttribute("data-state", "instant-open"));
        const tooltip = screen.getByText("Accept paper");
        expect(tooltip).toBeInTheDocument();

        await userEvent.click(acceptButton);
        expect(mockCall).toHaveBeenCalledExactlyOnceWith(
            project.id,
            ProjectPapers.demoProjectPaper1.paper!.id,
            ReviewDecision.ACCEPTED,
            ["1"],
        );
    });

    test("When the variant is 'decline', then button is visualized and acts as the decline button ", async () => {
        const mockCall = mockApi(createReview, buildReview());

        render(PaperDecisionButton, {
            context: new Map<symbol, CombinedContext>([
                ...mockSelectedCriteriaContextWithInitialData(["1"]),
                ...mockIsProjectArchivedContext(),
            ]),
            props: {
                variant: "declined",
                project,
                loadingProjectPaper: Promise.resolve(ProjectPapers.demoProjectPaper1),
            },
        });
        projectPaperLoading.isLoading = false;

        const declineButton = screen.getByRole("button");
        expect(declineButton).toBeInTheDocument();
        await waitFor(() => expect(declineButton).toHaveTextContent("Decline"));
        expect(declineButton).toHaveClass("bg-decline-red");

        await userEvent.hover(declineButton);
        await waitFor(() => expect(declineButton).toHaveAttribute("data-state", "instant-open"));
        const tooltip = screen.getByText("Decline paper");
        expect(tooltip).toBeInTheDocument();

        await userEvent.click(declineButton);
        expect(mockCall).toHaveBeenCalledExactlyOnceWith(
            project.id,
            ProjectPapers.demoProjectPaper1.paper!.id,
            ReviewDecision.DECLINED,
            ["1"],
        );
    });

    test("When the variant is 'maybe', then button is visualized and acts as the maybe button ", async () => {
        const mockCall = mockApi(createReview, buildReview());

        render(PaperDecisionButton, {
            context: new Map<symbol, CombinedContext>([
                ...mockSelectedCriteriaContextWithInitialData(["1"]),
                ...mockIsProjectArchivedContext(),
            ]),
            props: {
                variant: "maybe",
                project,
                loadingProjectPaper: Promise.resolve(ProjectPapers.demoProjectPaper1),
            },
        });
        projectPaperLoading.isLoading = false;

        const maybeButton = screen.getByRole("button");
        expect(maybeButton).toBeInTheDocument();
        await waitFor(() => expect(maybeButton).toHaveTextContent("Maybe"));
        expect(maybeButton).toHaveClass("bg-maybe-yellow");

        await userEvent.hover(maybeButton);
        await waitFor(() => expect(maybeButton).toHaveAttribute("data-state", "instant-open"));
        const tooltip = screen.getByText("Mark paper as undecided");
        expect(tooltip).toBeInTheDocument();

        await userEvent.click(maybeButton);
        expect(mockCall).toHaveBeenCalledExactlyOnceWith(
            project.id,
            ProjectPapers.demoProjectPaper1.paper!.id,
            ReviewDecision.MAYBE,
            ["1"],
        );
    });

    test("When submitting the review fails, then the button can be used again and a retry sends the same decision", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        mockFailedApi(createReview, "unavailable");
        const isSubmittingReview = { value: false };

        render(PaperDecisionButton, {
            context: new Map<symbol, CombinedContext>([
                ...mockSelectedCriteriaContextWithInitialData(["1"]),
                ...mockIsProjectArchivedContext(),
            ]),
            props: {
                variant: "accepted",
                project,
                isSubmittingReview,
                loadingProjectPaper: Promise.resolve(ProjectPapers.demoProjectPaper1),
            },
        });
        projectPaperLoading.isLoading = false;

        const acceptButton = screen.getByRole("button");
        await waitFor(() => expect(acceptButton).toBeEnabled());
        await userEvent.click(acceptButton);

        await waitFor(() => expect(acceptButton).toBeEnabled());
        expect(acceptButton).toHaveTextContent("Accept");
        expect(acceptButton).not.toHaveClass("ring-1");
        expect(isSubmittingReview.value).toBe(false);
        expect(projectPaperLoading.isLoading).toBe(false);

        const retriedCall = mockApi(createReview, buildReview());
        await userEvent.click(acceptButton);
        await waitFor(() =>
            expect(retriedCall).toHaveBeenCalledExactlyOnceWith(
                project.id,
                ProjectPapers.demoProjectPaper1.paper!.id,
                ReviewDecision.ACCEPTED,
                ["1"],
            ),
        );
    });

    test("When the paper decision button was already clicked, then the button is disabled", async () => {
        render(PaperDecisionButton, {
            context: new Map<symbol, CombinedContext>([
                ...mockSelectedCriteriaContextWithInitialData(),
                ...mockIsProjectArchivedContext(),
            ]),
            props: {
                variant: "accepted",
                project,
                userReview: buildReview(),
                loadingProjectPaper: Promise.resolve(ProjectPapers.demoProjectPaper1),
            },
        });
        projectPaperLoading.isLoading = false;

        const decisionButton = screen.getByRole("button", { name: /Accept/ });
        expect(decisionButton).toBeDisabled();
    });

    test("When the paper is part of a archived project, then the decision button is disabled", async () => {
        render(PaperDecisionButton, {
            context: new Map<symbol, CombinedContext>([
                ...mockSelectedCriteriaContextWithInitialData(),
                ...mockIsProjectArchivedContext(true),
            ]),
            props: {
                variant: "accepted",
                project,
                loadingProjectPaper: Promise.resolve(ProjectPapers.demoProjectPaper1),
            },
        });
        projectPaperLoading.isLoading = false;

        const decisionButton = screen.getByRole("button", { name: /Accept/ });
        expect(decisionButton).toBeDisabled();
    });
    test("When the review is submitted and the next paper opens, then no 'No more papers' toast is shown", async () => {
        vi.mocked(toast.info).mockClear();
        mockApi(createReview, buildReview());
        const currentPaper = createProjectPaper({ localId: "1" });
        const nextPaper = createProjectPaper({ localId: "2" });

        const { rerender } = render(PaperDecisionButton, {
            context: new Map<symbol, CombinedContext>([
                ...mockSelectedCriteriaContextWithInitialData(),
                ...mockIsProjectArchivedContext(),
            ]),
            props: {
                variant: "accepted",
                project,
                loadingProjectPaper: Promise.resolve(currentPaper),
                nextProjectPaper: nextPaper,
            },
        });
        projectPaperLoading.isLoading = false;
        // Like the navigation button, which forgets the neighbor once the next paper loads
        vi.mocked(goto).mockImplementationOnce(async () => {
            await rerender({ nextProjectPaper: undefined });
        });

        await userEvent.click(screen.getByRole("button", { name: /Accept/ }));

        await waitFor(() =>
            expect(goto).toHaveBeenCalledWith(`/project/${project.id}/paper/${nextPaper.localId}`),
        );
        await waitFor(() => expect(projectPaperLoading.isLoading).toBe(false));
        expect(toast.info).not.toHaveBeenCalled();
    });
    test("When the project is archived, then the shortcut does not submit a review", async () => {
        const createReviewCall = mockApi(createReview, buildReview());
        render(PaperDecisionButton, {
            context: new Map<symbol, CombinedContext>([
                ...mockSelectedCriteriaContextWithInitialData(),
                ...mockIsProjectArchivedContext(true),
            ]),
            props: {
                variant: "accepted",
                project,
                loadingProjectPaper: Promise.resolve(createProjectPaper()),
            },
        });
        projectPaperLoading.isLoading = false;

        await userEvent.keyboard("{Control>}a{/Control}");

        expect(createReviewCall).not.toHaveBeenCalled();
    });

    test("When another review is being submitted, then the shortcut does not submit a review", async () => {
        const createReviewCall = mockApi(createReview, buildReview());
        render(PaperDecisionButton, {
            context: new Map<symbol, CombinedContext>([
                ...mockSelectedCriteriaContextWithInitialData(),
                ...mockIsProjectArchivedContext(),
            ]),
            props: {
                variant: "declined",
                project,
                isSubmittingReview: { value: true },
                loadingProjectPaper: Promise.resolve(createProjectPaper()),
            },
        });
        projectPaperLoading.isLoading = false;

        await userEvent.keyboard("{Control>}d{/Control}");

        expect(createReviewCall).not.toHaveBeenCalled();
    });

    test("When the button is enabled, then the shortcut submits a review", async () => {
        const createReviewCall = mockApi(createReview, buildReview());
        const projectPaper = createProjectPaper();
        render(PaperDecisionButton, {
            context: new Map<symbol, CombinedContext>([
                ...mockSelectedCriteriaContextWithInitialData(),
                ...mockIsProjectArchivedContext(),
            ]),
            props: {
                variant: "maybe",
                project,
                loadingProjectPaper: Promise.resolve(projectPaper),
            },
        });
        projectPaperLoading.isLoading = false;
        await waitFor(() => expect(screen.getByRole("button")).toBeEnabled());

        await userEvent.keyboard("{Control>}s{/Control}");

        await waitFor(() =>
            expect(createReviewCall).toHaveBeenCalledExactlyOnceWith(
                project.id,
                projectPaper.paper!.id,
                ReviewDecision.MAYBE,
                [],
            ),
        );
    });
});
