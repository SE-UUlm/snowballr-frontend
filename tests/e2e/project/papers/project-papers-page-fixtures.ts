import { test as base } from "#tests/e2e/utils/fixtures/isolated-fixture.js";
import {
    getUniqueSequence,
    NUM_PAPERS_PER_STAGE,
    ProjectPapersPageModel,
} from "#tests/e2e/project/papers/project-papers-page-model.js";
import { expect } from "@playwright/test";
import { Author, type Paper } from "@se-uulm/snowballr-grpc-client/paper";
import { createUniquePaper } from "#tests/e2e/utils/helper/papers.js";
import { HomePageModel } from "#tests/e2e/homepage/home-page-model.js";
import { ProjectDashboardPageModel } from "#tests/e2e/project/dashboard/project-dashboard-page-model.js";
import { ProjectNavigationBarModel } from "#tests/e2e/project/project-navigation-bar-model.js";

type ProjectPapersPageFixtures = {
    projectPapersPage: ProjectPapersPageModel;
    homePage: HomePageModel;
    projectDashboardPage: ProjectDashboardPageModel;
    projectNavigationBar: ProjectNavigationBarModel;
};

const TOTAL_PAPERS = NUM_PAPERS_PER_STAGE * 2;

/**
 * Extends the default **custom** fixture by providing the page object models for the
 * - project papers page
 * - home page
 * - project dashboard page
 * - project navigation bar
 */
export const test = base.extend<ProjectPapersPageFixtures>({
    /**
     * Create a project with 2 stages and `NUM_PAPERS_PER_STAGE` papers in each stage.
     * The papers are created with unique titles and authors.
     * The papers are added to the project in the order they are created.
     * The local project paper ids are stored in `localProjectPaperIds` for later use.
     */
    projectPapersPage: async ({ page, apiClient, backend }, use) => {
        const projectPapersPage = new ProjectPapersPageModel(page);

        try {
            const project = await apiClient.createProject({ name: projectPapersPage.projectName })
                .response;
            projectPapersPage.projectId = project.id;
            backend.setMaxStage(project.id, 1);

            // One call after another: the backend fails concurrent changes of the same data.
            const createdPapers: Paper[] = [];
            for (let i = 0; i < TOTAL_PAPERS; i++) {
                const stageIndex = Math.floor(i / NUM_PAPERS_PER_STAGE);
                const paperIndex = i % NUM_PAPERS_PER_STAGE;
                const uniqueSequence = getUniqueSequence(i);
                const title = `Paper ${stageIndex}/${paperIndex} (${uniqueSequence})`;
                const year = 1990 + i;

                const authors: Author[] = [
                    {
                        firstName: stageIndex === 0 ? `Alpha${paperIndex}` : `Beta${paperIndex}`,
                        lastName: "Author",
                    },
                ];

                createdPapers.push(
                    await apiClient.createPaper(createUniquePaper({ title, authors, year }))
                        .response,
                );
                projectPapersPage.projectPaperNames.push(title);
            }

            for (const [i, paper] of createdPapers.entries()) {
                const projectPaper = await apiClient.addPaperToProject({
                    projectId: projectPapersPage.projectId,
                    stage: Math.floor(i / NUM_PAPERS_PER_STAGE) === 0 ? 0n : 1n,
                    paperId: paper.id,
                }).response;
                projectPapersPage.localProjectPaperIds.push(projectPaper.localId);
            }

            await page.goto(`project/${projectPapersPage.projectId}/papers`);
            await expect(projectPapersPage.showFiltersButton).toBeVisible();

            await use(projectPapersPage);
        } finally {
            // Soft delete the project after all tests.
            apiClient.softDeleteProject({ id: projectPapersPage.projectId });
        }
    },

    homePage: async ({ page }, use) => {
        await use(new HomePageModel(page));
    },

    projectDashboardPage: async ({ page }, use) => {
        await use(new ProjectDashboardPageModel(page));
    },

    projectNavigationBar: async ({ page }, use) => {
        await use(new ProjectNavigationBarModel(page));
    },
});
