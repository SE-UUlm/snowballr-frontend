import { beforeEach, describe, expect, test } from "vitest";
import { load } from "#routes/paper/[paperId]/+page.js";
import { createPaper } from "#tests/model-builder.js";
import { mockApi, mockFailedApi } from "#tests/setupTest.js";
import {
    getBackwardReferencedPapers,
    getForwardReferencedPapers,
    getPaper,
} from "#lib/api/paper.js";

type PaperPageData = Record<
    "loadingPaper" | "backwardReferencedPapers" | "forwardReferencedPapers",
    Promise<unknown>
>;

const paper = createPaper({ id: "paper-1" });
const backwardPapers = [createPaper({ id: "backward-1" })];
const forwardPapers = [createPaper({ id: "forward-1" })];

function loadPaperPage(): PaperPageData {
    const event = { params: { paperId: paper.id } };
    return load(event as unknown as Parameters<typeof load>[0]) as PaperPageData;
}

/** Waits for every promise of the page data and reports which of them rejected. */
async function settle(data: PaperPageData) {
    const entries = Object.entries(data);
    const results = await Promise.allSettled(entries.map(([, promise]) => promise));
    return Object.fromEntries(entries.map(([key], i) => [key, results[i].status]));
}

describe("Paper page loader", () => {
    beforeEach(() => {
        mockApi(getPaper, paper);
        mockApi(getBackwardReferencedPapers, backwardPapers);
        mockApi(getForwardReferencedPapers, forwardPapers);
    });

    test("When the page loads, then the paper and its references are requested by the paper ID", async () => {
        const getPaperCall = mockApi(getPaper, paper);
        const getBackwardCall = mockApi(getBackwardReferencedPapers, backwardPapers);
        const getForwardCall = mockApi(getForwardReferencedPapers, forwardPapers);

        const data = loadPaperPage();

        await expect(data.loadingPaper).resolves.toEqual(paper);
        await expect(data.backwardReferencedPapers).resolves.toEqual(backwardPapers);
        await expect(data.forwardReferencedPapers).resolves.toEqual(forwardPapers);
        expect(getPaperCall).toHaveBeenCalledExactlyOnceWith("paper-1");
        expect(getBackwardCall).toHaveBeenCalledExactlyOnceWith("paper-1");
        expect(getForwardCall).toHaveBeenCalledExactlyOnceWith("paper-1");
    });

    test("When loading the references fails, then only the references fail to load", async () => {
        mockFailedApi(getBackwardReferencedPapers);
        mockFailedApi(getForwardReferencedPapers);

        const data = loadPaperPage();

        expect(await settle(data)).toEqual({
            loadingPaper: "fulfilled",
            backwardReferencedPapers: "rejected",
            forwardReferencedPapers: "rejected",
        });
    });

    test("When loading the paper fails, then nothing loads", async () => {
        mockFailedApi(getPaper);

        const data = loadPaperPage();

        expect(await settle(data)).toEqual({
            loadingPaper: "rejected",
            backwardReferencedPapers: "rejected",
            forwardReferencedPapers: "rejected",
        });
    });
});
