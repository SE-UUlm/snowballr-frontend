/* Test setup file, inspired by https://github.com/wd-David/svelte-component-test-recipes?tab=readme-ov-file#setuptestts */
import * as matchers from "@testing-library/jest-dom/matchers";
import { beforeEach, expect, type Mock, vi } from "vitest";
import * as environment from "$app/env";
import * as navigation from "$app/navigation";
import {
    createPaper,
    createProject,
    createProjectPaper,
    createReview,
    createUser,
} from "#tests/model-builder.js";
import { Criteria, Members, Papers, ProjectPapers, Projects, Users } from "#tests/example-data.js";
import { AuthenticationStatus, PaperDecision } from "#lib/api/types.js";
import { ApiError, type ApiErrorKind } from "#lib/api/errors.js";
import ResizeObserver from "resize-observer-polyfill";

type PublicEnvironment = typeof import("$app/env/public");

// Add custom jest matchers
expect.extend(matchers);

// Mock SvelteKit runtime module $app/env
vi.mock("$app/env", (): typeof environment => ({
    browser: false,
    dev: true,
    building: false,
    version: "any",
}));

// Mock SvelteKit runtime module $app/navigation
vi.mock("$app/navigation", (): typeof navigation => ({
    afterNavigate: () => {},
    beforeNavigate: () => {},
    disableScrollHandling: () => {},
    goto: vi.fn(() => Promise.resolve()),
    invalidate: () => Promise.resolve(),
    invalidateAll: () => Promise.resolve(),
    onNavigate: () => {},
    preloadCode: () => Promise.resolve(),
    preloadData: () => Promise.resolve({ type: "loaded", status: 200, data: {} }),
    pushState: () => Promise.resolve(),
    refreshAll: () => Promise.resolve(),
    replaceState: () => Promise.resolve(),
    snapshot: () => {},
}));

// `goto` is one mock for the whole test file and test order is shuffled, so forget the calls and the
// queued results (e.g. `mockRejectedValueOnce`) of the earlier tests. `vi.restoreAllMocks` doesn't.
beforeEach(() => {
    vi.mocked(navigation.goto).mockReset();
});

// Mock SvelteKit runtime module $app/state, inspired by https://stackoverflow.com/questions/79600853/how-to-mock-page-from-app-state-in-sveltekit-vitest-unit-tests
vi.mock("$app/state", async () => {
    // This is to avoid mocking of other logic implemented in $app/state,
    // it can be omitted if you don't care about it.
    const original = await vi.importActual("$app/state");

    return {
        ...original,
        page: { url: new URL("http://localhost") },
    };
});

// Mock SvelteKit runtime module $app/env/public, which reads the variables declared in src/env.ts
vi.mock(
    "$app/env/public",
    (): PublicEnvironment => ({
        PUBLIC_IS_DEV_MODE: undefined,
        // The real domain modules load the gRPC client, which needs a base URL. No request reaches it,
        // because the domain functions are mocked below.
        PUBLIC_API_BASE_URL: "http://backend.invalid",
        PUBLIC_CREDENTIAL_POLICY: undefined,
    }),
);

// Mock browser APIs (for integration tests)
if (typeof window !== "undefined") {
    // Mock window.matchMedia for responsive UI components (e.g., Toaster)
    Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: vi.fn().mockImplementation(function (query) {
            return {
                matches: false,
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
            };
        }),
    });
    // Mock functions related to pointer and scroll events for "Select" components work in integration tests.
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    window.HTMLElement.prototype.hasPointerCapture = vi.fn();
    window.HTMLElement.prototype.releasePointerCapture = vi.fn();
}

// Mock URL.createObjectURL and URL.revokeObjectURL for tests that involve file downloads
global.URL.createObjectURL = vi.fn();
global.URL.revokeObjectURL = vi.fn();

// Use the ResizeObserver polyfill for tests
global.ResizeObserver = ResizeObserver;

// Mocking of the backend API
//
// Tests mock the domain functions in `#lib/api/`, never the transport underneath, so that a domain
// module can switch from gRPC to REST without touching any test that uses it. Only the unit tests of
// the domain modules themselves mock the gRPC client (see `tests/unit/api/grpc-client-mock.ts`).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ApiFunction = (...args: any[]) => Promise<unknown>;

/** Default results of a domain module's functions, keyed by function name. */
type ApiDefaults<M> = {
    [K in keyof M]?: M[K] extends (...args: infer A) => Promise<infer R>
        ? (...args: A) => R
        : never;
};

/**
 * Replaces every async function of a domain module with a mock. A function with a default returns
 * it, every other one rejects with an {@link ApiError} of kind `"unknown"`, like a backend call
 * nobody expected. The module's other exports, e.g. `emptyProject`, stay real.
 *
 * @param module - The real domain module
 * @param defaults - The results of the functions that should succeed by default
 * @returns The mocked module
 */
function mockApiModule<M extends object>(module: M, defaults: ApiDefaults<M> = {}): M {
    const mocked: Record<string, unknown> = { ...(module as Record<string, unknown>) };
    for (const [name, value] of Object.entries(module as Record<string, unknown>)) {
        if (Object.prototype.toString.call(value) !== "[object AsyncFunction]") {
            continue;
        }
        const result = (defaults as Record<string, ((...args: unknown[]) => unknown) | undefined>)[
            name
        ];
        mocked[name] = vi.fn(async (...args: unknown[]) => {
            if (result === undefined) {
                throw new ApiError("unknown", `${name} is not mocked`);
            }
            return result(...args);
        });
    }
    return mocked as M;
}

// The base mock of the backend API. Override it in your tests with `mockApi`, `mockFailedApi` and
// `mockPendingApi`; only the defaults that many tests rely on live here.
vi.mock("#lib/api/auth.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/auth.js")>(), {
        getAuthenticationStatus: () => AuthenticationStatus.AUTHENTICATED,
    }),
);
vi.mock("#lib/api/user.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/user.js")>(), {
        getCurrentUser: () => Users.johnDoe,
        getUserById: (userId) => createUser({ id: userId }),
    }),
);
vi.mock("#lib/api/project.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/project.js")>(), {
        getProject: (projectId) => createProject({ id: projectId }),
        listProjectsForUser: () => Object.values(Projects),
        listArchivedProjectsForUser: () => [Object.values(Projects).at(-1)!],
    }),
);
vi.mock("#lib/api/paper.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/paper.js")>(), {
        getPaper: (paperId) => createPaper({ id: paperId }),
        getForwardReferencedPapers: () => Object.values(Papers).slice(0, 3),
        getBackwardReferencedPapers: () => Object.values(Papers).slice(0, 3),
    }),
);
vi.mock("#lib/api/review.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/review.js")>(), {
        createReview: (_projectPaperId, decision, selectedCriteriaIds) =>
            createReview({ decision, selectedCriteriaIds }),
    }),
);
vi.mock("#lib/api/criterion.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/criterion.js")>(), {
        listCriteria: () => Object.values(Criteria),
    }),
);
vi.mock("#lib/api/project-paper.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/project-paper.js")>(), {
        listProjectPapers: () => Object.values(ProjectPapers),
        getNextPaper: (projectPaperId) => createProjectPaper({ id: projectPaperId }),
        getPreviousPaper: (projectPaperId) => createProjectPaper({ id: projectPaperId }),
        getNextPaperToReview: (projectPaperId) => createProjectPaper({ id: projectPaperId }),
        getPapersToReview: () =>
            Object.values(ProjectPapers).filter((paper) =>
                [PaperDecision.UNREVIEWED, PaperDecision.IN_REVIEW].includes(paper.decision),
            ),
    }),
);
vi.mock("#lib/api/project-member.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/project-member.js")>(), {
        getProjectMembers: () => Object.values(Members),
    }),
);
vi.mock("#lib/api/invitation.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/invitation.js")>(), {
        getPendingInvitations: () => [Object.values(Users).at(0)!],
    }),
);
vi.mock("#lib/api/reading-list.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/reading-list.js")>(), {
        getReadingList: () => Object.values(Papers),
        isPaperOnReadingList: () => false,
    }),
);
vi.mock("#lib/api/fetcher.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/fetcher.js")>(), {
        getAvailableFetchers: () => [],
    }),
);
vi.mock("#lib/api/export.js", async (importOriginal) =>
    mockApiModule(await importOriginal<typeof import("#lib/api/export.js")>(), {
        getAvailableExportFormats: () => ["JSON", "XML", "CSV"],
    }),
);

/**
 * Resets the mock behind a domain function, which the base mock above put there, including results
 * queued with e.g. `mockResolvedValueOnce`, and lets
 * `configure` set its new behaviour. Vitest's mock types don't resolve for a generic function, so
 * `configure` gets the mock loosely typed; the helpers below type their arguments instead.
 *
 * @param fn - The domain function, as imported from its module
 * @param configure - Sets the behaviour of the reset mock
 * @returns The same function, typed as the mock it is
 */
function remock<F extends ApiFunction>(
    fn: F,
    configure: (mock: Mock<ApiFunction>) => void,
): Mock<F> {
    configure((fn as unknown as Mock<ApiFunction>).mockReset());
    return fn as unknown as Mock<F>;
}

/**
 * Mocks a domain function of `#lib/api/` to resolve with a specific value.
 *
 * @example
 * ```ts
 * import { getProject } from "#lib/api/project.js";
 *
 * const getProjectCall = mockApi(getProject, createProject({ id: "project-1" }));
 * ```
 *
 * @param fn - The domain function to mock, as imported from its module
 * @param value - The value to resolve with
 * @returns The mocked function
 */
export function mockApi<F extends ApiFunction>(fn: F, value: Awaited<ReturnType<F>>): Mock<F> {
    return remock(fn, (mock) => mock.mockResolvedValue(value));
}

/**
 * Mocks a domain function of `#lib/api/` to reject with an {@link ApiError}.
 *
 * @example
 * ```ts
 * // Fails like the backend does when the email address is taken
 * mockFailedApi(register, "already-exists");
 * ```
 *
 * @param fn - The domain function to mock, as imported from its module
 * @param kind - The kind of the error
 * @param message - The message of the error
 * @returns The mocked function
 */
export function mockFailedApi<F extends ApiFunction>(
    fn: F,
    kind: ApiErrorKind = "unknown",
    message = "",
): Mock<F> {
    return remock(fn, (mock) => mock.mockRejectedValue(new ApiError(kind, message)));
}

/**
 * Mocks a domain function of `#lib/api/` to stay pending until the returned `resolve` is called, e.g.
 * to act while a request is still in flight.
 *
 * @param fn - The domain function to mock, as imported from its module
 * @returns The mocked function and a function that resolves every pending call with the given value
 */
export function mockPendingApi<F extends ApiFunction>(
    fn: F,
): { call: Mock<F>; resolve: (value: Awaited<ReturnType<F>>) => void } {
    let resolveResponse: (value: Awaited<ReturnType<F>>) => void = () => {};
    const response = new Promise<Awaited<ReturnType<F>>>((resolve) => {
        resolveResponse = resolve;
    });

    const call = remock(fn, (mock) => mock.mockReturnValue(response));
    return { call, resolve: (value) => resolveResponse(value) };
}
