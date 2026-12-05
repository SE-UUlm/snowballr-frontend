import { render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, test, vi } from "vitest";
import PaperBookmarkButton from "#lib/components/composites/button/PaperBookmarkButton.svelte";
import userEvent from "@testing-library/user-event";
import { mockApi, mockFailedApi, mockPendingApi } from "#tests/setupTest.js";
import {
    addPaperToReadingList,
    isPaperOnReadingList,
    removePaperFromReadingList,
} from "#lib/api/reading-list.js";

describe("PaperBookmarkButton", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    test("When the paper is not bookmarked, then bookmark button has 'Add to reading list' tooltip", () => {
        mockApi(isPaperOnReadingList, false);
        render(PaperBookmarkButton, {
            target: document.body,
            props: {
                paperId: "1",
                isBookmarkedDefault: false,
            },
        });

        const button = screen.getByRole("button");
        expect(button).toHaveAttribute("data-state", "closed");
        expect(button).toHaveAttribute("aria-label", "Add to reading list");
    });

    test("When the paper is bookmarked, then the bookmark button has a 'Remove from reading list' tooltip", () => {
        mockApi(isPaperOnReadingList, true);
        render(PaperBookmarkButton, {
            target: document.body,
            props: {
                paperId: "1",
                isBookmarkedDefault: true,
            },
        });

        const button = screen.getByRole("button");
        expect(button).toHaveAttribute("data-state", "closed");
        expect(button).toHaveAttribute("aria-label", "Remove from reading list");
    });

    test("When the button is not bookmarked and hovered, then button has 'Add to reading list' tooltip", async () => {
        mockApi(isPaperOnReadingList, false);
        const user = userEvent.setup();
        render(PaperBookmarkButton, {
            target: document.body,
            props: {
                paperId: "1",
                isBookmarkedDefault: false,
            },
        });

        const button = screen.getByRole("button");
        expect(button).toHaveAttribute("aria-label", "Add to reading list");
        await user.hover(button);

        await waitFor(() => {
            expect(button).toHaveAttribute("data-state", "instant-open");
        });

        const tooltip = screen.getByText("Add to reading list");
        expect(tooltip).toBeInTheDocument();
    });

    test("When the button is bookmarked and hovered, then button has 'Remove from reading list' tooltip", async () => {
        mockApi(isPaperOnReadingList, true);
        const user = userEvent.setup();
        render(PaperBookmarkButton, {
            target: document.body,
            props: {
                paperId: "1",
                isBookmarkedDefault: true,
            },
        });

        const button = screen.getByRole("button");
        expect(button).toHaveAttribute("aria-label", "Remove from reading list");
        await user.hover(button);

        await waitFor(() => {
            expect(button).toHaveAttribute("data-state", "instant-open");
        });

        const tooltip = screen.getByText("Remove from reading list");
        expect(tooltip).toBeInTheDocument();
    });

    test("When the button is clicked, then the bookmark state is toggled", async () => {
        mockApi(isPaperOnReadingList, false); // initially not bookmarked
        mockApi(addPaperToReadingList, undefined);
        mockApi(removePaperFromReadingList, undefined);

        const user = userEvent.setup();
        const testFunction = vi.fn();
        render(PaperBookmarkButton, {
            target: document.body,
            props: {
                paperId: "1",
                isBookmarkedDefault: false,
                onPaperChangedBookmarkStatus: testFunction,
            },
        });

        const button = screen.getByRole("button");
        expect(button).toHaveAttribute("aria-label", "Add to reading list");

        await user.click(button);
        expect(button).toHaveAttribute("aria-label", "Remove from reading list");

        mockApi(isPaperOnReadingList, true); // now bookmarked

        await user.click(button);
        expect(button).toHaveAttribute("aria-label", "Add to reading list");

        // Check that the callback function was called twice (once for each click)
        expect(testFunction).toHaveBeenCalledTimes(2);
    });

    test("When the button is clicked and the addToPaperList API call fails, then the button is not toggled", async () => {
        mockApi(isPaperOnReadingList, false); // initially not bookmarked
        mockFailedApi(addPaperToReadingList);

        const user = userEvent.setup();
        const testFunction = vi.fn();
        render(PaperBookmarkButton, {
            target: document.body,
            props: {
                paperId: "1",
                isBookmarkedDefault: false,
                onPaperChangedBookmarkStatus: testFunction,
            },
        });

        const button = screen.getByRole("button");
        expect(button).toHaveAttribute("aria-label", "Add to reading list");

        await user.click(button);
        expect(button).toHaveAttribute("aria-label", "Add to reading list");

        expect(testFunction).not.toHaveBeenCalled();
    });

    test("When the button is clicked and the removeFromPaperList API call fails, then the button is not toggled", async () => {
        mockApi(isPaperOnReadingList, true); // initially bookmarked
        mockFailedApi(removePaperFromReadingList);

        const user = userEvent.setup();
        const testFunction = vi.fn();
        render(PaperBookmarkButton, {
            target: document.body,
            props: {
                paperId: "1",
                isBookmarkedDefault: true,
                onPaperChangedBookmarkStatus: testFunction,
            },
        });

        const button = screen.getByRole("button");
        expect(button).toHaveAttribute("aria-label", "Remove from reading list");

        await user.click(button);
        expect(button).toHaveAttribute("aria-label", "Remove from reading list");

        expect(testFunction).not.toHaveBeenCalled();
    });

    test("When the isPaperOnReadingList API call fails, then the button stays disabled", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        const statusCall = mockFailedApi(isPaperOnReadingList);

        render(PaperBookmarkButton, {
            target: document.body,
            props: {
                paperId: "1",
                isBookmarkedDefault: false,
            },
        });

        // Wait until the failure was handled, so the assertion sees the state after the call settled
        await waitFor(() => expect(consoleError).toHaveBeenCalled());
        expect(statusCall).toHaveBeenCalledOnce();
        const button = screen.getByRole("button");
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute("aria-label", "Couldn't load reading list status");
    });

    test("When the paperId changes, then the button is disabled until the new status arrives", async () => {
        mockApi(isPaperOnReadingList, false);
        const { rerender } = render(PaperBookmarkButton, {
            target: document.body,
            props: { paperId: "1" },
        });
        const button = screen.getByRole("button");
        await waitFor(() => expect(button).toBeEnabled());

        const { call, resolve } = mockPendingApi(isPaperOnReadingList);
        await rerender({ paperId: "2" });

        expect(call).toHaveBeenCalledWith("2");
        expect(button).toBeDisabled();

        resolve(true);
        await waitFor(() => expect(button).toBeEnabled());
        expect(button).toHaveAttribute("aria-label", "Remove from reading list");
    });

    test("When adding the paper is cancelled, then no error is logged and the button is not toggled", async () => {
        const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
        mockApi(isPaperOnReadingList, false);
        const addCall = mockFailedApi(addPaperToReadingList, "cancelled");

        const user = userEvent.setup();
        render(PaperBookmarkButton, {
            target: document.body,
            props: { paperId: "1" },
        });
        const button = screen.getByRole("button");
        await waitFor(() => expect(button).toBeEnabled());

        await user.click(button);

        await waitFor(() => expect(button).toBeEnabled());
        expect(addCall).toHaveBeenCalledOnce();
        expect(button).toHaveAttribute("aria-label", "Add to reading list");
        expect(consoleError).not.toHaveBeenCalled();
    });
});
