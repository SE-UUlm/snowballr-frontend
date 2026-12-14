import { test as base } from "#tests/e2e/utils/fixtures/backend-fixture.js";
import { AuthSnowballRClient, type User } from "#tests/e2e/utils/helper/backend.js";
import { alice } from "#tests/e2e/utils/helper/users.js";

/**
 * Extends the default test fixture and provides fundamental functionality
 * for end-to-end tests against the real backend.
 *
 * This custom fixture should be imported using:
 * `import { test } from "#tests/e2e/utils/fixtures/isolated-fixture.js";`
 * instead of the default Playwright import:
 * `import { test } from "@playwright/test";`
 *
 * Each worker starts one backend stack, and all of its data is deleted before
 * each test, allowing for strict isolation. See `shared-fixture.ts` for a
 * variant that keeps the data and only gives each test a new user instead.
 * The test driver is properly authenticated and can directly make calls without
 * needing to sign in. No need to `page.goto("/signin")` or anything like that.
 * A `SnowballRClient` is also created and authenticated to allow for easy
 * test setup using direct api calls instead of going through the frontend.
 *
 * To start without instantly authenticating, set the `user` option of the
 * fixture to `null`.
 *
 * Provided Services/Options:
 * - user: The user which should be newly registered and authenticated as.
 *         This may be changed based on your requirements. Set it to `null`
 *         to disable creation of and authentication as a new user.
 *         Defaults to `alice`.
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
    user: User | null;
    apiClient: AuthSnowballRClient;
}>({
    user: [alice, { option: true }],
    apiClient: [
        async ({ backend, user }, use) => {
            backend.resetDatabase();
            const client = new AuthSnowballRClient(backend);

            if (user) {
                await client.register(user);
                await client.login({ email: user.email, password: user.password });
            }
            await use(client);
        },
        { auto: true },
    ],
    page: async ({ user, page, backend, apiClient }, use) => {
        await backend.setupRouting(page);
        if (user !== null) await apiClient.injectCredentials(page);
        await use(page);
    },
});
