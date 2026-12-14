import { expect } from "@playwright/test";
import { reloadWait } from "#tests/e2e/utils/helper/helper.js";
import { test } from "#tests/e2e/project/settings/slr/project-slr-settings-page-fixture.js";
import type { ProjectSLRSettingsPageModel } from "#tests/e2e/project/settings/slr/project-slr-settings-page-model.js";

test.describe("SLR Settings Navigation", () => {
    test("When navigating to the project slr settings, then the page is displayed", async ({
        page,
        projectSLRSettingsPage,
        homePage,
        projectNavigationBar,
        projectSettingsSideBar,
    }) => {
        // Directly navigate to the project slr settings
        await page.goto("/");

        await homePage.openProject(projectSLRSettingsPage.projectName);
        await projectNavigationBar.settingsTab.click();
        await projectSettingsSideBar.slr.click();
        await expect(projectSLRSettingsPage.maybeAsDecisionSwitch).toBeVisible();
    });
});

test.describe("SLR Settings Tests - Maybe as Decision", () => {
    test("When the 'Maybe as Decision' option is turned on, then the option 'Maybe' should be visible", async ({
        projectSLRSettingsPage,
        projectPaperViewPage,
    }) => {
        await projectSLRSettingsPage.toggleMaybeAsDecisionSwitch(true);

        await projectPaperViewPage.openProjectPaperView(
            projectSLRSettingsPage.projectId,
            projectSLRSettingsPage.projectPaperId,
        );

        await expect(projectPaperViewPage.maybeButton).toBeVisible();
    });

    test("When the 'Maybe as Decision' option is turned off, then the option 'Maybe' should not be visible", async ({
        projectSLRSettingsPage,
        projectPaperViewPage,
    }) => {
        await projectSLRSettingsPage.toggleMaybeAsDecisionSwitch(false);

        await projectPaperViewPage.openProjectPaperView(
            projectSLRSettingsPage.projectId,
            projectSLRSettingsPage.projectPaperId,
        );

        await expect(projectPaperViewPage.maybeButton).not.toBeVisible();
    });

    test("When the user reloads the page, then the 'Maybe as Decision' setting is persisted", async ({
        page,
        projectSLRSettingsPage,
    }) => {
        await projectSLRSettingsPage.toggleMaybeAsDecisionSwitch(true);
        await reloadWait(page, projectSLRSettingsPage.heading);
        await expect(projectSLRSettingsPage.maybeAsDecisionSwitch).toBeChecked();

        await projectSLRSettingsPage.toggleMaybeAsDecisionSwitch(false);
        await reloadWait(page, projectSLRSettingsPage.heading);
        await expect(projectSLRSettingsPage.maybeAsDecisionSwitch).not.toBeChecked();
    });

    test.fixme("When the project is set to 'ACTIVE_LOCKED', then a warning is shown, that the SLR settings cannot be changed", async () => {});
    test.fixme("When the current user is not a project admin, then the user gets redirected to the general settings tab", async () => {});
});

/**
 * Returns the similarity threshold one step below the current one. The tests change it by one step
 * only, because the slider is disabled while a step is saved, so further steps would get lost.
 */
async function oneStepBelowSimilarityThreshold(page: ProjectSLRSettingsPageModel) {
    return Math.round(((await page.getSimilarityThreshold()) - 0.05) * 100) / 100;
}

test.describe("SLR Settings Tests - Similarity Threshold", () => {
    test("When the similarity threshold slider is changed, then the new value is saved", async ({
        page,
        projectSLRSettingsPage,
    }) => {
        await expect(projectSLRSettingsPage.similarityThresholdSlider).toBeEnabled();

        await projectSLRSettingsPage.setSimilarityThreshold(
            await oneStepBelowSimilarityThreshold(projectSLRSettingsPage),
        );

        await expect(page.getByText("Successfully updated the project settings.")).toBeVisible();
    });

    test("When the user reloads the page, then the similarity threshold setting is persisted", async ({
        page,
        projectSLRSettingsPage,
    }) => {
        const threshold = await oneStepBelowSimilarityThreshold(projectSLRSettingsPage);
        await projectSLRSettingsPage.setSimilarityThreshold(threshold);
        await reloadWait(page, projectSLRSettingsPage.heading);

        expect(await projectSLRSettingsPage.getSimilarityThreshold()).toBe(threshold);
    });
});

test.describe("SLR Settings Tests - Snowballing Type", () => {
    test("When the snowballing type is changed, then the new value is saved", async ({
        projectSLRSettingsPage,
    }) => {
        await projectSLRSettingsPage.selectSnowballingType("Backward");
    });

    test("When the user reloads the page, then the snowballing type setting is persisted", async ({
        page,
        projectSLRSettingsPage,
    }) => {
        await projectSLRSettingsPage.selectSnowballingType("Backward");
        await reloadWait(page, projectSLRSettingsPage.heading);

        await expect(projectSLRSettingsPage.snowballingTypeBackwardRadio).toBeChecked();
    });
});
