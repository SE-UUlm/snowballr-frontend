import { beforeEach, describe, expect, test, vi } from "vitest";
import { Project, SnowballingType } from "@se-uulm/snowballr-grpc-client/project";
import {
    commitProjectSetting,
    loadProjectSetting,
    PROJECT_SETTING_SUCCESS_MESSAGE,
    type ProjectSettingDescriptor,
} from "#lib/model/project-setting.js";
import { createProject, createProjectSettings } from "#tests/model-builder.js";
import { mockApi, mockFailedApi } from "#tests/setupTest.js";
import { updateProjectSettings } from "#lib/api/project.js";
import { toast } from "svelte-sonner";
import { invalidate } from "$app/navigation";
import { loadPrimedProject } from "#lib/model/cache/project-cache.js";
import { similarityThresholdSetting } from "#lib/components/composites/settings/project-settings/slr/SimilarityThresholdSetting.svelte";
import { numberOfReviewersSetting } from "#lib/components/composites/settings/project-settings/review/NumberOfReviewersSettings.svelte";
import { snowballingTypeSetting } from "#lib/components/composites/settings/project-settings/slr/SnowballingTypeSettings.svelte";
import { maybeAsDecisionSetting } from "#lib/components/composites/settings/project-settings/slr/MaybeAsDecisionSetting.svelte";

vi.mock("svelte-sonner", () => ({
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), promise: vi.fn() },
}));

vi.mock("$app/navigation", () => ({
    invalidate: vi.fn(() => Promise.resolve()),
}));

/** A setting stored directly on the project settings. */
const similarityThreshold: ProjectSettingDescriptor<number> = {
    read: (project) => project.settings?.similarityThreshold ?? 0.5,
    toPatch: (value) => ({ similarityThreshold: value }),
    action: "updating the similarity threshold",
};

const PROJECT_ID = "project-1";

describe("loadProjectSetting", () => {
    test("When the project resolves, then the setting is read from it", async () => {
        const project = createProject({
            settings: createProjectSettings({ similarityThreshold: 0.6 }),
        });

        const result = await loadProjectSetting(similarityThreshold, Promise.resolve(project));

        expect(result).toEqual({ loaded: true, value: 0.6 });
    });

    test("When the project has no settings, then the descriptor's default is used", async () => {
        const result = await loadProjectSetting(
            similarityThreshold,
            Promise.resolve(Project.create()),
        );

        expect(result).toEqual({ loaded: true, value: 0.5 });
    });

    test("When the project fails to load, then a load error is returned", async () => {
        const result = await loadProjectSetting(
            similarityThreshold,
            Promise.reject(new Error("Failed to load project")),
        );

        expect(result).toEqual({
            loaded: false,
            error: expect.objectContaining({ errorTitle: "Failed to Load Project Settings" }),
        });
    });
});

describe("commitProjectSetting", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    test("When a setting is committed, then the project's settings are updated with its patch", async () => {
        const updateCall = mockApi(updateProjectSettings, createProject());

        await commitProjectSetting(similarityThreshold, 0.65, PROJECT_ID);

        expect(updateCall).toHaveBeenCalledExactlyOnceWith(PROJECT_ID, {
            similarityThreshold: 0.65,
        });
    });

    test("When a setting is committed successfully, then no error is returned", async () => {
        mockApi(updateProjectSettings, createProject());

        const error = await commitProjectSetting(similarityThreshold, 0.65, PROJECT_ID);

        expect(error).toBeUndefined();
    });

    test("When a setting is committed successfully, then a success toast is shown", async () => {
        mockApi(updateProjectSettings, createProject());

        await commitProjectSetting(similarityThreshold, 0.65, PROJECT_ID);

        expect(toast.success).toHaveBeenCalledWith(PROJECT_SETTING_SUCCESS_MESSAGE);
    });

    test("When the descriptor overrides the success message, then that message is shown", async () => {
        mockApi(updateProjectSettings, createProject());

        await commitProjectSetting(
            { ...similarityThreshold, successMessage: "Threshold saved." },
            0.65,
            PROJECT_ID,
        );

        expect(toast.success).toHaveBeenCalledWith("Threshold saved.");
    });

    test("When the success toast is disabled, then no toast is shown", async () => {
        mockApi(updateProjectSettings, createProject());

        await commitProjectSetting(similarityThreshold, 0.65, PROJECT_ID, { toastSuccess: false });

        expect(toast.success).not.toHaveBeenCalled();
    });

    test("When the update fails, then an action error naming the action is returned", async () => {
        mockFailedApi(updateProjectSettings);

        const error = await commitProjectSetting(similarityThreshold, 0.65, PROJECT_ID);

        expect(error?.errorTitle).toBe("Failed to Update Project Settings");
        expect(error?.errorDetails).toContain("updating the similarity threshold");
    });

    test("When the update fails, then no success toast is shown", async () => {
        mockFailedApi(updateProjectSettings);

        await commitProjectSetting(similarityThreshold, 0.65, PROJECT_ID);

        expect(toast.success).not.toHaveBeenCalled();
    });

    test("When a setting is committed successfully, then the loaded project is invalidated", async () => {
        mockApi(updateProjectSettings, createProject());

        await commitProjectSetting(similarityThreshold, 0.65, PROJECT_ID);

        expect(invalidate).toHaveBeenCalledWith("data:getProjectById");
    });

    test("When a setting is committed successfully, then the updated project is handed to the project layout", async () => {
        const updatedProject = createProject({
            id: PROJECT_ID,
            settings: createProjectSettings({ similarityThreshold: 0.65 }),
        });
        mockApi(updateProjectSettings, updatedProject);
        // Simulate the project layout's load function, which is rerun by the invalidation
        const fetchProject = vi.fn();
        let loadingProject: Promise<Project> | undefined;
        vi.mocked(invalidate).mockImplementationOnce(async () => {
            loadingProject = loadPrimedProject(
                { params: { projectId: PROJECT_ID }, depends: vi.fn() },
                fetchProject,
            );
        });

        await commitProjectSetting(similarityThreshold, 0.65, PROJECT_ID);

        expect(await loadingProject).toEqual(updatedProject);
        expect(fetchProject).not.toHaveBeenCalled();
    });

    test("When refreshing the project fails, then the committed setting is still reported as saved", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        mockApi(updateProjectSettings, createProject());
        vi.mocked(invalidate).mockRejectedValueOnce(new Error("Invalidation failed"));

        const error = await commitProjectSetting(similarityThreshold, 0.65, PROJECT_ID);

        expect(error).toBeUndefined();
        expect(toast.success).toHaveBeenCalledWith(PROJECT_SETTING_SUCCESS_MESSAGE);
        consoleError.mockRestore();
    });

    test("When the update fails, then the loaded project is not invalidated", async () => {
        mockFailedApi(updateProjectSettings);

        await commitProjectSetting(similarityThreshold, 0.65, PROJECT_ID);

        expect(invalidate).not.toHaveBeenCalled();
    });

    test("When an enum setting is committed, then its enum value is in the patch", async () => {
        const updateCall = mockApi(updateProjectSettings, createProject());
        const snowballingType: ProjectSettingDescriptor<SnowballingType> = {
            read: (project) => project.settings?.snowballingType ?? SnowballingType.UNSPECIFIED,
            toPatch: (value) => ({ snowballingType: value }),
            action: "updating the Snowballing Type",
        };

        await commitProjectSetting(snowballingType, SnowballingType.FORWARD, PROJECT_ID);

        expect(updateCall).toHaveBeenCalledExactlyOnceWith(PROJECT_ID, {
            snowballingType: SnowballingType.FORWARD,
        });
    });
});

describe("Descriptors", () => {
    // The descriptors above are fixtures that mirror the real ones. These tests use the descriptors
    // the settings sections actually ship, and pin for each of them: which patch it sends, that
    // `read` and `toPatch` agree on the same field (by reading the value back out of a project with
    // the patch applied), and what it falls back to when the project defines nothing. How a patch
    // goes on the wire is tested with `updateProjectSettings` in tests/unit/api/project.test.ts.

    beforeEach(() => {
        vi.clearAllMocks();
    });

    /** Commits a value through a descriptor and returns the patch and a project it is applied to. */
    async function committedPatch<T>(descriptor: ProjectSettingDescriptor<T>, value: T) {
        const updateCall = mockApi(updateProjectSettings, createProject());
        await commitProjectSetting(descriptor, value, PROJECT_ID, { toastSuccess: false });
        const [, patch] = updateCall.mock.calls[0];
        return { patch, project: Project.create({ settings: patch }) };
    }

    test("When the similarity threshold is committed, then it targets similarity_threshold", async () => {
        const { patch, project } = await committedPatch(similarityThresholdSetting, 0.8);

        expect(patch).toEqual({ similarityThreshold: 0.8 });
        expect(similarityThresholdSetting.read(project)).toBe(0.8);
    });

    test("When a project defines no similarity threshold, then it falls back to 0.5", () => {
        expect(similarityThresholdSetting.read(Project.create())).toBe(0.5);
    });

    test("When the number of reviewers is committed, then it targets number_of_reviewers", async () => {
        const { patch, project } = await committedPatch(numberOfReviewersSetting, 4);

        expect(patch).toEqual({ decisionMatrix: { numberOfReviewers: 4 } });
        expect(numberOfReviewersSetting.read(project)).toBe(4);
    });

    test("When a project defines no number of reviewers, then it falls back to 2", () => {
        expect(numberOfReviewersSetting.read(Project.create())).toBe(2);
    });

    test("When the snowballing type is committed, then it targets snowballing_type", async () => {
        const { patch, project } = await committedPatch(
            snowballingTypeSetting,
            String(SnowballingType.FORWARD),
        );

        expect(patch).toEqual({ snowballingType: SnowballingType.FORWARD });
        expect(snowballingTypeSetting.read(project)).toBe(String(SnowballingType.FORWARD));
    });

    test("When a project defines no snowballing type, then it falls back to unspecified", () => {
        expect(snowballingTypeSetting.read(Project.create())).toBe(
            String(SnowballingType.UNSPECIFIED),
        );
    });

    test("When maybe as decision is committed, then it targets review_maybe_allowed", async () => {
        const { patch, project } = await committedPatch(maybeAsDecisionSetting, true);

        expect(patch).toEqual({ reviewMaybeAllowed: true });
        expect(maybeAsDecisionSetting.read(project)).toBe(true);
    });

    test("When a project defines no maybe as decision, then it falls back to false", () => {
        expect(maybeAsDecisionSetting.read(Project.create())).toBe(false);
    });
});
