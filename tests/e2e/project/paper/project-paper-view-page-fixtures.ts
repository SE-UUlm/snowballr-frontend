import { test as base } from "#tests/e2e/utils/fixtures/isolated-fixture.js";
import { ProjectPaperViewPageModel } from "#tests/e2e/project/paper/project-paper-view-page-model.js";
import { Project, SnowballingType } from "@se-uulm/snowballr-grpc-client/project";
import { Criteria, Reviews } from "#tests/example-data.js";
import type { Paper } from "@se-uulm/snowballr-grpc-client/paper";
import { createUniquePaper } from "#tests/e2e/utils/helper/papers.js";
import { SettingsSidebarModel } from "#tests/e2e/settings/settings-sidebar-model.js";
import { ReviewSettingsPageModel } from "#tests/e2e/settings/review/review-settings-page-model.js";
import { HomePageModel } from "#tests/e2e/homepage/home-page-model.js";
import { expect } from "@playwright/test";
import { ProjectDashboardPageModel } from "#tests/e2e/project/dashboard/project-dashboard-page-model.js";
import { ProjectPapersPageModel } from "#tests/e2e/project/papers/project-papers-page-model.js";
import { ProjectNavigationBarModel } from "#tests/e2e/project/project-navigation-bar-model.js";
import { buildFieldMask } from "#lib/api/fieldmask.js";

type ProjectPaperViewPageFixtures = {
    projectPaperViewPage: ProjectPaperViewPageModel;
    decideOnPaper: ProjectPaperViewPageModel;
    paperNavigation: ProjectPaperViewPageModel;
    homePage: HomePageModel;
    projectDashboardPage: ProjectDashboardPageModel;
    reviewSettingsPage: ReviewSettingsPageModel;
    projectPapersPage: ProjectPapersPageModel;
    projectNavigationBar: ProjectNavigationBarModel;
    settingsSideBar: SettingsSidebarModel;
};

/**
 * Extends the default **custom** fixture by providing the page object models for the
 * - project paper view page
 * - home page
 * - project dashboard page
 * - review settings page
 * - project papers page
 * - project navigation bar
 * - settings sidebar
 *
 * Additionally, it provides a setup for the use cases:
 * - decide on paper
 * - paper navigation
 */
export const test = base.extend<ProjectPaperViewPageFixtures>({
    projectPaperViewPage: async ({ page, apiClient, backend }, use) => {
        const projectPaperViewPage = new ProjectPaperViewPageModel(page);
        let project: Project | undefined = undefined;
        let paper: Paper | undefined = undefined;

        try {
            project = await apiClient.createProject({
                name: projectPaperViewPage.projectName,
            }).response;
            // The create paper tests add papers to stage 1.
            backend.setMaxStage(project.id, 1);

            paper = await apiClient.createPaper(createUniquePaper({ title: "Paper 1" })).response;

            const projectPaper = await apiClient.addPaperToProject({
                projectId: project.id,
                paperId: paper.id,
                stage: 0n,
            }).response;

            projectPaperViewPage.projectPaperNames.push(paper.title);

            projectPaperViewPage.projectId = project.id;
            projectPaperViewPage.localProjectPaperIds.push(projectPaper.localId);

            await page.goto(`/project/${project.id}/dashboard`);
            await expect(
                projectPaperViewPage.getHeading(projectPaperViewPage.projectName),
            ).toBeVisible();
            await use(projectPaperViewPage);
        } finally {
            if (project) await apiClient.softDeleteProject({ id: project.id });
        }
    },

    decideOnPaper: async ({ page, apiClient }, use) => {
        const projectPaperViewPage = new ProjectPaperViewPageModel(page);

        try {
            const project: Project = await apiClient.createProject({
                name: projectPaperViewPage.projectName,
            }).response;
            projectPaperViewPage.projectId = project.id;

            const projectSettings: Partial<Project> = {
                id: project.id,
                settings: {
                    reviewMaybeAllowed: true,
                    similarityThreshold: 0,
                    fetchers: {},
                    snowballingType: SnowballingType.UNSPECIFIED,
                },
            };
            await apiClient.updateProject({
                project: Project.create(projectSettings),
                mask: buildFieldMask(projectSettings, "project"),
            }).response;

            // One call after another: the backend fails concurrent changes of the same data.
            for (const criterion of [
                Criteria.demoCriterion1,
                Criteria.demoCriterion2,
                Criteria.demoCriterion3,
            ]) {
                await apiClient.createCriterion({
                    ...criterion,
                    projectId: projectPaperViewPage.projectId,
                }).response;
            }

            const papers: Paper[] = [];
            for (let i = 0; i < 4; i++) {
                papers.push(
                    await apiClient.createPaper(
                        createUniquePaper({ title: `Paper ${i} to decide on` }),
                    ).response,
                );
            }

            for (const paper of papers) {
                const projectPaper = await apiClient.addPaperToProject({
                    projectId: projectPaperViewPage.projectId,
                    paperId: paper.id,
                    stage: 0n,
                }).response;
                projectPaperViewPage.localProjectPaperIds.push(projectPaper.localId);
                projectPaperViewPage.projectPaperNames.push(projectPaper.paper!.title);
            }

            await page.goto("/");
            await expect(new HomePageModel(page).heading).toBeVisible();
            await use(projectPaperViewPage);
        } finally {
            await apiClient.softDeleteProject({ id: projectPaperViewPage.projectId });
        }
    },

    paperNavigation: async ({ page, apiClient }, use) => {
        const projectPaperViewPage = new ProjectPaperViewPageModel(page);

        try {
            const project: Project = await apiClient.createProject({
                name: projectPaperViewPage.projectName,
            }).response;
            projectPaperViewPage.projectId = project.id;
            // One call after another: the backend fails concurrent changes of the same data.
            const papers: Paper[] = [];
            for (let i = 0; i < 3; i++) {
                papers.push(
                    await apiClient.createPaper(
                        createUniquePaper({ title: `Paper ${i} to navigate` }),
                    ).response,
                );
            }
            for (const paper of papers) {
                const projectPaper = await apiClient.addPaperToProject({
                    projectId: projectPaperViewPage.projectId,
                    paperId: paper.id,
                    stage: 0n,
                }).response;
                projectPaperViewPage.localProjectPaperIds.push(projectPaper.localId);
                projectPaperViewPage.projectPaperNames.push(projectPaper.paper!.title);
                if (parseInt(projectPaper.localId, 10) % 2 !== 0) {
                    await apiClient.createReview({
                        projectId: projectPaperViewPage.projectId,
                        paperId: paper.id,
                        ...Reviews.demoReview1,
                        // The project has no criteria.
                        selectedCriteriaIds: [],
                    });
                }
            }

            await page.goto("/");
            await expect(new HomePageModel(page).heading).toBeVisible();
            await use(projectPaperViewPage);
        } finally {
            await apiClient.softDeleteProject({ id: projectPaperViewPage.projectId });
        }
    },

    homePage: async ({ page }, use) => {
        await use(new HomePageModel(page));
    },

    projectDashboardPage: async ({ page }, use) => {
        await use(new ProjectDashboardPageModel(page));
    },

    reviewSettingsPage: async ({ page }, use) => {
        await use(new ReviewSettingsPageModel(page));
    },

    projectPapersPage: async ({ page }, use) => {
        await use(new ProjectPapersPageModel(page));
    },

    projectNavigationBar: async ({ page }, use) => {
        await use(new ProjectNavigationBarModel(page));
    },

    settingsSideBar: async ({ page }, use) => {
        await use(new SettingsSidebarModel(page));
    },
});
