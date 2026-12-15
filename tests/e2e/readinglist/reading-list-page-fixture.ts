import { test as base } from "#tests/e2e/utils/fixtures/shared-fixture.js";
import {
    EXTRA_PAPER_TITLE,
    NUM_PAPERS_DEFAULT,
    PREDICTABLE_PAPER_TITLE_PREFIX,
    ReadingListPageModel,
} from "#tests/e2e/readinglist/reading-list-page-model.js";
import { HomePageModel } from "#tests/e2e/homepage/home-page-model.js";
import { expect } from "@playwright/test";
import type { Project } from "@se-uulm/snowballr-grpc-client/project";
import type { Paper } from "@se-uulm/snowballr-grpc-client/paper";
import { createUniquePaper } from "#tests/e2e/utils/helper/papers.js";
import { ProjectPaperViewPageModel } from "#tests/e2e/project/paper/project-paper-view-page-model.js";
import { NavigationBarModel } from "#tests/e2e/navigation-bar-model.js";

type ReadingListPageFixtures = {
    readingListPage: ReadingListPageModel;
    homePage: HomePageModel;
    projectPaperView: ProjectPaperViewPageModel;
    navigationBar: NavigationBarModel;
};

/**
 * Extends the default **custom** fixture by providing the page object models for the
 * - reading list page and
 * - home page
 * - project paper view page
 * - navigation bar
 *
 * It navigates to the reading list before each test, clears the current version of the
 * reading list and adds default papers to keep a consistent
 * starting state for each test
 */
export const test = base.extend<ReadingListPageFixtures>({
    readingListPage: async ({ page, apiClient }, use) => {
        const readingListPage = new ReadingListPageModel(page);
        try {
            const project: Project = await apiClient.createProject({
                name: "Project 1",
            }).response;
            readingListPage.projectId = project.id;

            // One call after another: the backend fails concurrent changes of the same data.
            const createdPapers: Paper[] = [];
            for (let i = 0; i < NUM_PAPERS_DEFAULT; i++) {
                createdPapers.push(
                    await apiClient.createPaper(
                        createUniquePaper({ title: `${PREDICTABLE_PAPER_TITLE_PREFIX} ${i}` }),
                    ).response,
                );
            }
            const extraPaper = await apiClient.createPaper(
                createUniquePaper({ title: EXTRA_PAPER_TITLE }),
            ).response;
            await apiClient.addPaperToProject({
                projectId: readingListPage.projectId,
                paperId: extraPaper.id,
                stage: 0n,
            }).response;

            readingListPage.defaultPaperIds = createdPapers.map((p) => p.id);
            readingListPage.extraPaperId = extraPaper.id;

            for (const id of readingListPage.defaultPaperIds) {
                await apiClient.addPaperToReadingList({ id }).response;
            }

            await page.goto("/readinglist");
            await expect(readingListPage.heading).toBeVisible();
            await use(readingListPage);
        } finally {
            await apiClient.softDeleteProject({ id: readingListPage.projectId });
        }
    },
    homePage: async ({ page }, use) => {
        await use(new HomePageModel(page));
    },

    projectPaperView: async ({ page }, use) => {
        await use(new ProjectPaperViewPageModel(page));
    },

    navigationBar: async ({ page }, use) => {
        await use(new NavigationBarModel(page));
    },
});
