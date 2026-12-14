import { Members, Users } from "#tests/example-data.js";
import { mockApi } from "#tests/setupTest.js";
import { getProjectMembers } from "#lib/api/project-member.js";
import { getPendingInvitations } from "#lib/api/invitation.js";
import { describe, expect, test } from "vitest";
import { loadMembers } from "#lib/utils/project-member-settings-helper.js";
import { MemberRole } from "@se-uulm/snowballr-grpc-client/project";

describe("LoadMembers", () => {
    test("When member is invitee, then isInvitationPending is true", async () => {
        const getMembersCall = mockApi(getProjectMembers, [
            Members.demoMember1,
            Members.demoMember2,
        ]);
        const getInvitationsCall = mockApi(getPendingInvitations, [Users.henryMoore]);

        const result = await loadMembers("1");

        expect(result).toEqual([
            { ...{ user: Users.henryMoore, role: MemberRole.DEFAULT }, isInvitationPending: true },
            { ...Members.demoMember2, isInvitationPending: false },
            { ...Members.demoMember1, isInvitationPending: false },
        ]);
        expect(getMembersCall).toHaveBeenCalledExactlyOnceWith("1");
        expect(getInvitationsCall).toHaveBeenCalledExactlyOnceWith("1");
    });
});
