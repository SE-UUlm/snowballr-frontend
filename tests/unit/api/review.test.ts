import { describe, expect, test, vi } from "vitest";
import { ReviewDecision } from "@se-uulm/snowballr-grpc-client/review";
import { ApiError } from "#lib/api/errors.js";
import { createReview } from "#lib/api/review.js";
import { createReview as buildReview } from "#tests/model-builder.js";
import { mockClientCall, mockFailedClientCall } from "#tests/unit/api/grpc-client-mock.js";

vi.mock("#lib/api/client.js", () => import("#tests/unit/api/grpc-client-mock.js"));
vi.unmock("#lib/api/review.js");

describe("createReview", () => {
    test("When a review is created, then the project, the paper, the decision and the criteria are sent", async () => {
        const review = buildReview({ id: "r1", decision: ReviewDecision.ACCEPTED });
        const createReviewCall = mockClientCall("createReview", review);

        await expect(
            createReview("project-1", "paper-1", ReviewDecision.ACCEPTED, ["c1", "c2"]),
        ).resolves.toEqual(review);
        expect(createReviewCall).toHaveBeenCalledExactlyOnceWith({
            projectId: "project-1",
            paperId: "paper-1",
            decision: ReviewDecision.ACCEPTED,
            selectedCriteriaIds: ["c1", "c2"],
        });
    });

    test("When creating the review fails, then it rejects with an ApiError", async () => {
        mockFailedClientCall("createReview", "backend down");

        await expect(
            createReview("project-1", "paper-1", ReviewDecision.DECLINED, []),
        ).rejects.toBeInstanceOf(ApiError);
    });
});
