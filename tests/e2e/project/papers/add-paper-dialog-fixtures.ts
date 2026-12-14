import { test as base } from "#tests/e2e/utils/fixtures/isolated-fixture.js";
import { expect } from "@playwright/test";
import {
    Project,
    SnowballingType,
    type Project_Settings,
} from "@se-uulm/snowballr-grpc-client/project";
import type { Paper } from "@se-uulm/snowballr-grpc-client/paper";
import { createUniquePaper } from "#tests/e2e/utils/helper/papers.js";
import { AddPaperDialogModel } from "#tests/e2e/project/papers/add-paper-dialog-model.js";

/**
 * Search query used by the add paper dialog tests.
 *
 * The only local candidates are the ones created below, and the backend's dummy fetchers find the
 * papers of `FETCHER_ONLY_PAPER_TITLES` (dialog model) for it.
 */
export const SEARCH_QUERY = "Reality";

/** Titles of the papers that are put into the local database but not into the project. */
export const LOCAL_CANDIDATE_TITLES = [
    `${SEARCH_QUERY} in the Small`,
    `${SEARCH_QUERY} in the Large`,
];

type AddPaperDialogFixtures = {
    addPaperDialog: AddPaperDialogModel;
    projectId: string;
};

/**
 * Provides a project whose stage 0 is open and ready for the "Search & Add" dialog.
 *
 * The project has exactly one fetcher configured, so the dialog offers the fetcher source, and each
 * fetcher-only paper is found once rather than once per dummy fetcher of the backend. A
 * couple of papers matching {@link SEARCH_QUERY} exist in the local database but are deliberately
 * *not* part of the project, which is what makes them local candidates.
 */
export const test = base.extend<AddPaperDialogFixtures>({
    projectId: async ({ apiClient, page }, use) => {
        let projectId = "";
        try {
            const project: Project = await apiClient.createProject({ name: "Intake Project" })
                .response;
            projectId = project.id;

            // Exactly one fetcher is configured, so each fetcher-only paper is found once rather
            // than once per dummy fetcher. The dummy fetchers find the same papers, so which one it
            // is does not matter, as long as it needs no options.
            const { fetchers: availableFetchers } = await apiClient.getAvailableFetchers({})
                .response;
            const fetchers = availableFetchers.filter((fetcher) =>
                Object.values(fetcher.optionsSchema).every((option) => !option.required),
            );
            expect(fetchers.length).toBeGreaterThan(0);

            const settings: Project_Settings = {
                reviewMaybeAllowed: false,
                similarityThreshold: 0.5,
                fetchers: { [fetchers[0].id]: { options: {} } },
                snowballingType: SnowballingType.BOTH,
            };
            await apiClient.updateProject({
                project: Project.create({ id: projectId, settings }),
                // The fetchers are a map whose keys are fetcher ids, and those contain spaces, so
                // the mask names the map as a whole rather than being derived from its entries.
                mask: { paths: ["project.settings.fetchers"] },
            }).response;

            // One call after another: the backend fails concurrent changes of the same data.
            const localCandidates: Paper[] = [];
            for (const title of LOCAL_CANDIDATE_TITLES) {
                localCandidates.push(
                    await apiClient.createPaper(createUniquePaper({ title })).response,
                );
            }
            expect(localCandidates).toHaveLength(LOCAL_CANDIDATE_TITLES.length);

            await page.goto(`project/${projectId}/papers`);
            // Wait for the papers page itself before any test touches the stage accordion.
            await expect(page.getByRole("button", { name: "Filter", exact: false })).toBeVisible();

            await use(projectId);
        } finally {
            if (projectId !== "") await apiClient.softDeleteProject({ id: projectId });
        }
    },

    addPaperDialog: async ({ page, projectId }, use) => {
        expect(projectId).not.toBe("");

        const addPaperDialog = new AddPaperDialogModel(page);
        await addPaperDialog.openStage();

        await use(addPaperDialog);
    },
});
