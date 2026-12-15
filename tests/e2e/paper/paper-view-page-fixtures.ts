import { test as base } from "#tests/e2e/utils/fixtures/isolated-fixture.js";
import { PaperViewPageModel } from "#tests/e2e/paper/paper-view-page-model.js";
import { createUniquePaper } from "#tests/e2e/utils/helper/papers.js";
import { expect } from "@playwright/test";
import { HomePageModel } from "#tests/e2e/homepage/home-page-model.js";
import { ProjectPaperViewPageModel } from "#tests/e2e/project/paper/project-paper-view-page-model.js";
import { NavigationBarModel } from "#tests/e2e/navigation-bar-model.js";
import { ReadingListPageModel } from "#tests/e2e/readinglist/reading-list-page-model.js";
import type { Project } from "@se-uulm/snowballr-grpc-client/project";
import type { Paper } from "@se-uulm/snowballr-grpc-client/paper";

type PaperViewPageFixtures = {
    paperViewPage: PaperViewPageModel;
    homePage: HomePageModel;
    projectPaperViewPage: ProjectPaperViewPageModel;
    readingListPage: ReadingListPageModel;
    navigationBar: NavigationBarModel;
};

/**
 * Extends the default **custom** fixture by providing the page object models for the
 * - paper view page
 * - home page
 * - project paper view page
 * - reading list page
 * - navigation bar
 */
export const test = base.extend<PaperViewPageFixtures>({
    paperViewPage: async ({ page, apiClient, backend }, use) => {
        const paperViewPage = new PaperViewPageModel(page);
        let project: Project | undefined = undefined;
        let papers: Paper[] | undefined = undefined;

        try {
            project = await apiClient.createProject({
                name: paperViewPage.projectName,
            }).response;

            // One call after another: the backend fails concurrent changes of the same data.
            papers = [];
            for (const title of paperViewPage.paperNames) {
                papers.push(await apiClient.createPaper(createUniquePaper({ title })).response);
            }

            for (const paper of papers) {
                await apiClient.addPaperToProject({
                    projectId: project.id,
                    paperId: paper.id,
                    stage: 0n,
                }).response;
            }
            // Paper 0 cites paper 1, so paper 0 is in paper 1's forward references, the tab that
            // the paper view opens with.
            backend.addCitation(papers[0].id, papers[1].id);

            // Go to paper 1 instead of 0 so the navigation test doesn't have to scroll in the list entries
            await page.goto(`/paper/${papers[1].id}`);

            await expect(paperViewPage.getReferencesListEntry(0)).toBeVisible({ timeout: 20_000 });
            await use(paperViewPage);
        } finally {
            if (project) await apiClient.softDeleteProject({ id: project.id });
        }
    },

    homePage: async ({ page }, use) => {
        await use(new HomePageModel(page));
    },

    projectPaperViewPage: async ({ page }, use) => {
        await use(new ProjectPaperViewPageModel(page));
    },

    readingListPage: async ({ page }, use) => {
        await use(new ReadingListPageModel(page));
    },

    navigationBar: async ({ page }, use) => {
        await use(new NavigationBarModel(page));
    },
});
