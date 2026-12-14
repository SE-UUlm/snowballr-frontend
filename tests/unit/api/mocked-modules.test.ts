import { describe, expect, test, vi } from "vitest";
import { realApiFunctions } from "#tests/setupTest.js";

// `tests/setupTest.ts` mocks every domain module of `#lib/api/` by name, because `vi.mock` is hoisted.
// A domain module missing from that list would make real backend calls in every test that doesn't
// mock them, so this test checks the list against the files.

/** The modules of `src/lib/api/` that aren't domain modules: the wiring the domain modules use. */
const infrastructureModules = new Set([
    "client",
    "errors",
    "fetch",
    "fieldmask",
    "grpc",
    "grpc-devtools",
    "types",
]);

const apiModules = import.meta.glob<Record<string, unknown>>("/src/lib/api/*.ts");

const domainModules = Object.entries(apiModules)
    .map(([path, load]) => ({ name: path.replace(/^.*\/|\.ts$/g, ""), load }))
    .filter(({ name }) => !infrastructureModules.has(name));

describe("Mocked domain modules", () => {
    test("When the API modules are listed, then domain modules are found", () => {
        expect(domainModules.length).toBeGreaterThan(0);
    });

    test.each(domainModules.map(({ name, load }) => [name, load] as const))(
        "When the domain module %s is imported in a test, then its backend functions are mocked",
        async (_name, load) => {
            const module = await load();

            const unmocked = Object.entries(module)
                .filter(
                    ([name, value]) => typeof value === "function" && !realApiFunctions.has(name),
                )
                .filter(([, value]) => !vi.isMockFunction(value))
                .map(([name]) => name);

            expect(unmocked).toEqual([]);
        },
    );
});
