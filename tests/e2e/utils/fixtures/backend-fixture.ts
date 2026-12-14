import { writeFile } from "node:fs/promises";
import { test as base } from "@playwright/test";
import { DockerBackend } from "#tests/e2e/utils/helper/backend.js";

/**
 * The common base of `shared-fixture.ts` and `isolated-fixture.ts`; tests use one of those instead.
 *
 * Provides `backend`, a dockerized backend stack (PostgreSQL + the real backend) per worker. Both
 * fixtures build on this one definition, so a worker running tests of both keeps a single stack.
 * When a test fails, the backend's logs during the test are attached to its report.
 */
export const test = base.extend<{ backendLogs: void }, { backend: DockerBackend }>({
    backend: [
        async ({}, use) => {
            const backend = await DockerBackend.create();
            try {
                await use(backend);
            } finally {
                backend.dispose();
            }
        },
        // Starting the JVM takes a while, more so when several workers start at once.
        { scope: "worker", timeout: 120_000 },
    ],
    backendLogs: [
        async ({ backend }, use, testInfo) => {
            const start = new Date();
            await use();
            if (testInfo.status !== testInfo.expectedStatus) {
                const path = testInfo.outputPath("backend.log");
                await writeFile(path, backend.logsSince(start));
                await testInfo.attach("backend-logs", { path, contentType: "text/plain" });
            }
        },
        { auto: true },
    ],
});
