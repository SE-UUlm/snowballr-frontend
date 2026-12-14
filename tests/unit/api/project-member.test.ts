import { describe, expect, test, vi } from "vitest";
import { MemberRole } from "@se-uulm/snowballr-grpc-client/project";
import { ApiError } from "#lib/api/errors.js";
import {
    getProjectMembers,
    removeProjectMember,
    setProjectMemberRole,
} from "#lib/api/project-member.js";
import { createUser } from "#tests/model-builder.js";
import { mockClientCall, mockFailedClientCall } from "#tests/unit/api/grpc-client-mock.js";

vi.mock("#lib/api/client.js", () => import("#tests/unit/api/grpc-client-mock.js"));
vi.unmock("#lib/api/project-member.js");

describe("getProjectMembers", () => {
    test("When the members are loaded, then they are requested by project ID and returned", async () => {
        const members = [{ user: createUser({ id: "1" }), role: MemberRole.ADMIN }];
        const getMembersCall = mockClientCall("getProjectMembers", { members });

        await expect(getProjectMembers("project-1")).resolves.toEqual(members);
        expect(getMembersCall).toHaveBeenCalledWith({ id: "project-1" });
    });
});

describe("removeProjectMember", () => {
    test("When a member is removed, then the project ID and their email address are sent", async () => {
        const removeMemberCall = mockClientCall("removeProjectMember", {});

        await expect(removeProjectMember("project-1", "jane@example.com")).resolves.toBeUndefined();
        expect(removeMemberCall).toHaveBeenCalledExactlyOnceWith({
            projectId: "project-1",
            userEmail: "jane@example.com",
        });
    });

    test("When the last admin is removed, then it rejects with a failed-precondition error", async () => {
        mockFailedClientCall("removeProjectMember", "last admin", "FAILED_PRECONDITION");

        await expect(removeProjectMember("project-1", "jane@example.com")).rejects.toMatchObject({
            kind: "failed-precondition",
        });
    });
});

describe("setProjectMemberRole", () => {
    test("When the role of a member is set, then the project, the member and the role are sent", async () => {
        const updateRoleCall = mockClientCall("updateProjectMemberRole", {});

        await expect(
            setProjectMemberRole("project-1", "user-1", MemberRole.ADMIN),
        ).resolves.toBeUndefined();
        expect(updateRoleCall).toHaveBeenCalledExactlyOnceWith({
            projectId: "project-1",
            userId: "user-1",
            newRole: MemberRole.ADMIN,
        });
    });
});

describe("project member calls", () => {
    test.each([
        ["getProjectMembers", "getProjectMembers", () => getProjectMembers("project-1")],
        [
            "removeProjectMember",
            "removeProjectMember",
            () => removeProjectMember("project-1", "jane@example.com"),
        ],
        [
            "setProjectMemberRole",
            "updateProjectMemberRole",
            () => setProjectMemberRole("project-1", "user-1", MemberRole.ADMIN),
        ],
    ] as const)("When %s fails, then it rejects with an ApiError", async (_, method, run) => {
        mockFailedClientCall(method, "backend down");

        await expect(run()).rejects.toBeInstanceOf(ApiError);
    });
});
