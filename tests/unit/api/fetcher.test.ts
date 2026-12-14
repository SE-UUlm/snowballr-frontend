import { describe, expect, test, vi } from "vitest";
import { Nothing } from "@se-uulm/snowballr-grpc-client/base";
import type { FetcherInformation } from "@se-uulm/snowballr-grpc-client/fetcher";
import { ApiError } from "#lib/api/errors.js";
import { getAvailableFetchers } from "#lib/api/fetcher.js";
import { mockClientCall, mockFailedClientCall } from "#tests/unit/api/grpc-client-mock.js";

vi.mock("#lib/api/client.js", () => import("#tests/unit/api/grpc-client-mock.js"));
vi.unmock("#lib/api/fetcher.js");

describe("getAvailableFetchers", () => {
    test("When the available fetchers are loaded, then they are returned", async () => {
        const fetchers: FetcherInformation[] = [
            { id: "test", name: "Test Fetcher", description: "", links: [], optionsSchema: {} },
        ];
        const getAvailableFetchersCall = mockClientCall("getAvailableFetchers", { fetchers });

        await expect(getAvailableFetchers()).resolves.toEqual(fetchers);
        expect(getAvailableFetchersCall).toHaveBeenCalledWith(Nothing);
    });

    test("When loading the available fetchers fails, then it rejects with an ApiError", async () => {
        mockFailedClientCall("getAvailableFetchers", "backend down");

        await expect(getAvailableFetchers()).rejects.toBeInstanceOf(ApiError);
    });
});
