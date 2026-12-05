import { describe, expect, test, vi } from "vitest";
import { Nothing } from "@se-uulm/snowballr-grpc-client/base";
import { ApiError } from "#lib/api/errors.js";
import {
    addPaperToReadingList,
    getReadingList,
    isPaperOnReadingList,
    removePaperFromReadingList,
} from "#lib/api/reading-list.js";
import { createPaper } from "#tests/model-builder.js";
import { mockClientCall, mockFailedClientCall } from "#tests/unit/api/grpc-client-mock.js";

vi.mock("#lib/api/client.js", () => import("#tests/unit/api/grpc-client-mock.js"));
vi.unmock("#lib/api/reading-list.js");

describe("getReadingList", () => {
    test("When the reading list is loaded, then its papers are returned", async () => {
        const papers = [createPaper({ id: "1" }), createPaper({ id: "2" })];
        const getReadingListCall = mockClientCall("getReadingList", { papers });

        await expect(getReadingList()).resolves.toEqual(papers);
        expect(getReadingListCall).toHaveBeenCalledWith(Nothing);
    });
});

describe("isPaperOnReadingList", () => {
    test.each([true, false])(
        "When the backend answers %s, then that value is returned",
        async (onReadingList) => {
            const isPaperOnReadingListCall = mockClientCall("isPaperOnReadingList", {
                value: onReadingList,
            });

            await expect(isPaperOnReadingList("7")).resolves.toBe(onReadingList);
            expect(isPaperOnReadingListCall).toHaveBeenCalledWith({ id: "7" });
        },
    );
});

describe("addPaperToReadingList", () => {
    test("When a paper is added, then its ID is sent", async () => {
        const addPaperCall = mockClientCall("addPaperToReadingList", {});

        await expect(addPaperToReadingList("7")).resolves.toBeUndefined();
        expect(addPaperCall).toHaveBeenCalledWith({ id: "7" });
    });
});

describe("removePaperFromReadingList", () => {
    test("When a paper is removed, then its ID is sent", async () => {
        const removePaperCall = mockClientCall("removePaperFromReadingList", {});

        await expect(removePaperFromReadingList("7")).resolves.toBeUndefined();
        expect(removePaperCall).toHaveBeenCalledWith({ id: "7" });
    });
});

describe("reading list calls", () => {
    test.each([
        ["getReadingList", () => getReadingList()],
        ["isPaperOnReadingList", () => isPaperOnReadingList("7")],
        ["addPaperToReadingList", () => addPaperToReadingList("7")],
        ["removePaperFromReadingList", () => removePaperFromReadingList("7")],
    ] as const)("When %s fails, then it rejects with an ApiError", async (method, run) => {
        mockFailedClientCall(method, "backend down");

        await expect(run()).rejects.toBeInstanceOf(ApiError);
    });
});
