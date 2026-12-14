import { randomUUID } from "node:crypto";
import { test as base } from "#tests/e2e/utils/fixtures/backend-fixture.js";
import { AuthSnowballRClient, type User } from "#tests/e2e/utils/helper/backend.js";
import { alice } from "#tests/e2e/utils/helper/users.js";

/**
 * Extends the default test fixture and provides fundamental functionality
 * for end-to-end tests against the real backend.
 *
 * This custom fixture should be imported using:
 * `import { test } from "#tests/e2e/utils/fixtures/shared-fixture.js";`
 * instead of the default Playwright import:
 * `import { test } from "@playwright/test";`
 *
 * Each worker starts one backend stack, which keeps its data between tests,
 * providing looser isolation. Each test gets a new user, so it doesn't see
 * the projects and settings of other tests, but it does see e.g. their papers
 * and users. See `isolated-fixture.ts` for a variant that deletes all data
 * before each test.
 * The test driver is properly authenticated and can directly make calls without
 * needing to sign in. No need to `page.goto("/signin")` or anything like that.
 * A `SnowballRClient` is also created and authenticated to allow for easy
 * test setup using direct api calls instead of going through the frontend.
 *
 * Provided Services:
 * - user: The user that is newly registered for the test and authenticated
 *         as: `alice` with an email address of its own.
 * - backend: The worker's dockerized backend stack. The ports are chosen
 *            automatically. You most likely don't need to interact with this
 *            manually.
 * - apiClient: An authenticated instance of SnowballRClient connected to
 *              `backend`. It is authenticated as `user`.
 * - page: API calls are automatically routed to `backend`, and the correct
 *         authentication credentials are automatically injected.
 *         This page will thus be logged in and make backend calls as `user`.
 */
export const test = base.extend<{
    user: User;
    apiClient: AuthSnowballRClient;
}>({
    user: async ({}, use) => {
        const [localPart, domain] = alice.email.split("@");
        await use({ ...alice, email: `${localPart}+${randomUUID().slice(0, 8)}@${domain}` });
    },
    apiClient: [
        async ({ backend, user }, use) => {
            const client = new AuthSnowballRClient(backend);
            await client.register(user);
            await client.login({ email: user.email, password: user.password });
            await use(client);
        },
        { auto: true },
    ],
    page: async ({ page, backend, apiClient }, use) => {
        await backend.setupRouting(page);
        await apiClient.injectCredentials(page);
        await use(page);
    },
});
