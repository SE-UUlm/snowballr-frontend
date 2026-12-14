import { Paper } from "@se-uulm/snowballr-grpc-client/paper";
import { Project_Paper } from "@se-uulm/snowballr-grpc-client/project";
import AddPaperDialogButton from "#lib/components/composites/project-components/AddPaperDialogButton.svelte";
import { mockApi, mockFailedApi } from "#tests/setupTest.js";
import {
    addPaperToProject,
    searchFetcherPaperCandidates,
    searchLocalPaperCandidates,
} from "#lib/api/project-paper.js";
import { render, screen } from "@testing-library/svelte";
import { expect, test, describe, beforeEach, afterEach, vi, assert } from "vitest";
import userEvent from "@testing-library/user-event";
import { createProject, createProjectSettings, loading } from "#tests/model-builder.js";

describe("AddPaperDialogButton", () => {
    const user = userEvent.setup();

    const projectWithFetcher = createProject({
        settings: createProjectSettings({
            fetchers: { testFetcher: { options: {} } },
        }),
    });

    beforeEach(() => {
        mockApi(searchLocalPaperCandidates, []);
        mockApi(searchFetcherPaperCandidates, []);
        mockApi(addPaperToProject, Project_Paper.create());
    });

    afterEach(async () => {
        vi.restoreAllMocks();
    });

    async function search(query: string) {
        const searchBox = screen.getByPlaceholderText("Search Query");
        await user.type(searchBox, query);
        await user.type(searchBox, "{enter}");
    }

    async function selectPaper(index: number) {
        const all = screen.getAllByTestId("add-paper-to-selected");
        assert(index < all.length);
        await user.click(all[index]);
    }

    async function unselectPaper(index: number) {
        const all = screen.getAllByTestId("remove-paper-from-selected");
        assert(index < all.length);
        await user.click(all[index]);
    }

    test("When local papers could not be fetched, then an error is displayed", async () => {
        mockFailedApi(searchLocalPaperCandidates);

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: true,
                includeFetchers: false,
                loadingProject: loading(createProject()),
            },
        });

        await search("test");

        expect(
            await screen.findByText("Failed to search for local papers", { exact: false }),
        ).toBeVisible();
    });

    test("When fetcher papers could not be fetched, then an error is displayed", async () => {
        mockFailedApi(searchFetcherPaperCandidates);

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: false,
                includeFetchers: true,
                loadingProject: loading(projectWithFetcher),
            },
        });

        await search("test");

        expect(
            await screen.findByText("Failed to search for fetcher papers", { exact: false }),
        ).toBeVisible();
    });

    test("When local papers are successfully fetched, then they are displayed", async () => {
        mockApi(
            searchLocalPaperCandidates,
            [
                {
                    title: "Foo",
                    authors: [{ firstName: "Alice", lastName: "Smith" }],
                    year: 2025,
                    publicationName: "Journal of Testing",
                },
            ].map((paper) => Paper.create(paper)),
        );

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: true,
                includeFetchers: false,
                loadingProject: loading(createProject()),
            },
        });

        await search("test");

        expect(await screen.findByText("Foo", { exact: false })).toBeVisible();
        expect(await screen.findByText("Alice Smith", { exact: false })).toBeVisible();
        expect(await screen.findByText("Journal of Testing", { exact: false })).toBeVisible();
        expect(await screen.findByText("2025", { exact: false })).toBeVisible();
        expect(screen.getAllByTestId("paper-available-to-be-added").length).toBe(1);
    });

    test("When fetcher papers are successfully fetched, then they are displayed", async () => {
        mockApi(
            searchFetcherPaperCandidates,
            [
                {
                    title: "Foo",
                    authors: [{ firstName: "Alice", lastName: "Smith" }],
                    year: 2025,
                    publicationName: "Journal of Testing",
                },
            ].map((paper) => Paper.create(paper)),
        );

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: false,
                includeFetchers: true,
                loadingProject: loading(projectWithFetcher),
            },
        });

        await search("test");

        expect(await screen.findByText("Foo", { exact: false })).toBeVisible();
        expect(await screen.findByText("Alice Smith", { exact: false })).toBeVisible();
        expect(await screen.findByText("Journal of Testing", { exact: false })).toBeVisible();
        expect(await screen.findByText("2025", { exact: false })).toBeVisible();
    });

    test("When local and fetcher papers are successfully fetched, then they are displayed", async () => {
        mockApi(
            searchLocalPaperCandidates,
            [{ id: "1", title: "Foo" }].map((paper) => Paper.create(paper)),
        );
        mockApi(
            searchFetcherPaperCandidates,
            [{ id: "2", title: "Bar" }].map((paper) => Paper.create(paper)),
        );

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: true,
                includeFetchers: true,
                loadingProject: loading(projectWithFetcher),
            },
        });

        await search("test");

        expect(await screen.findByText("Foo", { exact: false })).toBeVisible();
        expect(await screen.findByText("Bar", { exact: false })).toBeVisible();
    });

    test("When local and fetcher papers return a paper with the same id, then only the local one is shown", async () => {
        mockApi(
            searchLocalPaperCandidates,
            [{ id: "1", title: "Foo" }].map((paper) => Paper.create(paper)),
        );
        mockApi(
            searchFetcherPaperCandidates,
            [{ id: "1", title: "Bar" }].map((paper) => Paper.create(paper)),
        );

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: true,
                includeFetchers: true,
                loadingProject: loading(projectWithFetcher),
            },
        });

        await search("test");

        expect(await screen.findByText("Foo", { exact: false })).toBeVisible();
        expect(screen.queryByText("Bar", { exact: false })).not.toBeInTheDocument();
    });

    test("When local and fetcher papers share the same non-empty external id, then only the local one is shown", async () => {
        mockApi(
            searchLocalPaperCandidates,
            [
                {
                    id: "1",
                    title: "Foo",
                    externalIds: [{ type: "DOI", displayType: "DOI", value: "10.1/abc" }],
                },
            ].map((paper) => Paper.create(paper)),
        );
        mockApi(
            searchFetcherPaperCandidates,
            [
                {
                    title: "Bar",
                    externalIds: [{ type: "DOI", displayType: "DOI", value: "10.1/abc" }],
                },
            ].map((paper) => Paper.create(paper)),
        );

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: true,
                includeFetchers: true,
                loadingProject: loading(projectWithFetcher),
            },
        });

        await search("test");

        expect(await screen.findByText("Foo", { exact: false })).toBeVisible();
        expect(screen.queryByText("Bar", { exact: false })).not.toBeInTheDocument();
    });

    test("When local and fetcher papers each only have a blank external id, then both are shown", async () => {
        mockApi(
            searchLocalPaperCandidates,
            [
                {
                    id: "1",
                    title: "Foo",
                    externalIds: [{ type: "", displayType: "", value: "" }],
                },
            ].map((paper) => Paper.create(paper)),
        );
        mockApi(
            searchFetcherPaperCandidates,
            [{ title: "Bar", externalIds: [{ type: "", displayType: "", value: "" }] }].map(
                (paper) => Paper.create(paper),
            ),
        );

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: true,
                includeFetchers: true,
                loadingProject: loading(projectWithFetcher),
            },
        });

        await search("test");

        expect(await screen.findByText("Foo", { exact: false })).toBeVisible();
        expect(await screen.findByText("Bar", { exact: false })).toBeVisible();
    });

    // Regression guard for #699. Fetcher papers that SnowballR does not know yet arrive without an
    // id, and used to be given their index in the response as one. Local ids are small numbers too,
    // so those synthetic ids collided and the new papers were silently dropped.
    test("When new fetcher papers sit at the indices of local paper ids, then they are still shown", async () => {
        mockApi(
            searchLocalPaperCandidates,
            [
                { id: "0", title: "Local Zero" },
                { id: "1", title: "Local One" },
            ].map((paper) => Paper.create(paper)),
        );
        mockApi(
            searchFetcherPaperCandidates,
            [
                { id: "", title: "Fresh Alpha" },
                { id: "", title: "Fresh Beta" },
            ].map((paper) => Paper.create(paper)),
        );

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: true,
                includeFetchers: true,
                loadingProject: loading(projectWithFetcher),
            },
        });

        await search("test");

        expect(await screen.findByText("Local Zero", { exact: false })).toBeVisible();
        expect(await screen.findByText("Local One", { exact: false })).toBeVisible();
        expect(await screen.findByText("Fresh Alpha", { exact: false })).toBeVisible();
        expect(await screen.findByText("Fresh Beta", { exact: false })).toBeVisible();
    });

    test("When a paper with undefined authors is encountered, then 'Unknown Authors' is displayed", async () => {
        mockApi(
            searchLocalPaperCandidates,
            [{ title: "Foo", authors: undefined }].map((paper) => Paper.create(paper)),
        );

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: true,
                includeFetchers: false,
                loadingProject: loading(createProject()),
            },
        });

        await search("test");

        expect(await screen.findByText("Foo", { exact: false })).toBeVisible();
        expect(await screen.findByText("Unknown Authors", { exact: false })).toBeVisible();
    });

    test("When a paper is selected, then it moves to the selected list", async () => {
        mockApi(
            searchLocalPaperCandidates,
            [{ title: "Foo" }].map((paper) => Paper.create(paper)),
        );

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: true,
                includeFetchers: false,
                loadingProject: loading(createProject()),
            },
        });

        await search("test");

        expect(await screen.findByText("Foo", { exact: false })).toBeVisible();
        expect(screen.getAllByTestId("paper-available-to-be-added").length).toBe(1);
        expect(screen.queryByTestId("paper-to-be-added")).not.toBeInTheDocument();
        await selectPaper(0);
        expect(screen.queryByTestId("paper-available-to-be-added")).not.toBeInTheDocument();
        expect(screen.getAllByTestId("paper-to-be-added").length).toBe(1);
        expect(await screen.findByText("Foo", { exact: false })).toBeVisible();
    });

    test("When a paper is deselected, then it is removed", async () => {
        mockApi(
            searchLocalPaperCandidates,
            [{ title: "Foo" }].map((paper) => Paper.create(paper)),
        );

        render(AddPaperDialogButton, {
            target: document.body,
            props: {
                open: true,
                projectId: "1",
                stage: 1n,
                includeLocal: true,
                includeFetchers: false,
                loadingProject: loading(createProject()),
            },
        });

        await search("test");
        await selectPaper(0);
        mockApi(searchLocalPaperCandidates, []);
        await search("test");

        expect(await screen.findByText("Foo", { exact: false })).toBeVisible();
        expect(screen.queryByTestId("paper-available-to-be-added")).not.toBeInTheDocument();
        expect(screen.getAllByTestId("paper-to-be-added").length).toBe(1);
        await unselectPaper(0);
        expect(screen.queryByTestId("paper-available-to-be-added")).not.toBeInTheDocument();
        expect(screen.queryByTestId("paper-to-be-added")).not.toBeInTheDocument();
        expect(screen.queryByText("Foo", { exact: false })).not.toBeInTheDocument();
    });
});
