import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserContext, Page, Request, Route } from "@playwright/test";
import { GrpcWebFetchTransport } from "@protobuf-ts/grpcweb-transport";
import { SnowballRClient } from "@se-uulm/snowballr-grpc-client/main.client";
import { Cookie, CookieJar } from "tough-cookie";
import { BACKEND_IMAGE, POSTGRES_IMAGE } from "#tests/e2e/utils/helper/backend-version.js";
import {
    GrpcWebTranslator,
    type GrpcWebResponse,
} from "#tests/e2e/utils/helper/grpc-web-translator.js";

/**
 * The base URL of the gRPC-Web API as the frontend sees it (`PUBLIC_API_BASE_URL` in
 * `playwright.config.ts`). Nothing listens there: `DockerBackend.setupRouting` answers every request.
 */
export const GRPC_WEB_BASE_URL = "http://localhost:3001";

const GRPC_SERVICE = "snowballr.SnowballR";
const GRPC_PORT = 8080;
const REST_PORT = 8090;
const DATABASE_SCHEMA = "snowballr";
const DATABASE_PASSWORD = "e2e-password";
/** Set on every container of a stack, e.g. to remove what an aborted run left behind. */
const LABEL = "snowballr-e2e";
const STARTUP_TIMEOUT_MS = 90_000;

export type User = {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
};

function docker(...args: string[]): string {
    return execFileSync("docker", args, {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
    }).trim();
}

function isDockerAvailable(): boolean {
    try {
        docker("version");
        return true;
    } catch {
        return false;
    }
}

if (!isDockerAvailable()) {
    console.error("Docker does not seem to be installed or running.");
    process.exit(1);
}

/** The JWT key pair of all stacks of this process, base64-encoded DER as the backend expects. */
const jwtKeys = (() => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    return {
        privateKey: privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"),
        publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    };
})();

/**
 * Cheap Argon2 parameters for the backend's password hashes, read by Password4j from the file that
 * the system property `psw4j.configuration` names. With the backend's own (64 MiB, 20 iterations),
 * registering and signing in take seconds each, and every test does both.
 */
const PASSWORD_HASHING_CONFIGURATION = "/tmp/psw4j-e2e.properties";
const passwordHashingConfigurationFile = (() => {
    const file = join(mkdtempSync(join(tmpdir(), "snowballr-e2e-")), "psw4j.properties");
    writeFileSync(
        file,
        [
            "global.salt.length=64",
            "hash.argon2.memory=1024",
            "hash.argon2.iterations=1",
            "hash.argon2.parallelism=1",
            "hash.argon2.length=64",
            "hash.argon2.type=id",
            "hash.argon2.version=19",
        ].join("\n"),
    );
    return file;
})();

/**
 * Manages a dockerized backend stack: a PostgreSQL database and the real backend, configured for tests
 * (REST enabled, dummy fetchers and mailer, registrations verified automatically).
 * Use `DockerBackend.create()` instead of trying to construct a new instance using `new`.
 * DO NOT FORGET to call `dispose` after you are finished using this instance to stop the containers
 * and free up resources.
 *
 * The browser talks gRPC-Web to `GRPC_WEB_BASE_URL`. `setupRouting` translates these requests to
 * native gRPC (see `grpc-web-translator.ts`), as the stack contains no gRPC-Web proxy.
 *
 * The backend shares the network namespace of the database container, so it reaches the database on
 * `localhost` and the stack needs no network of its own. Every network Docker creates adds an
 * interface on the host, and Chromium aborts running requests with `ERR_NETWORK_CHANGED` when it
 * notices one.
 */
export class DockerBackend {
    private readonly translator: GrpcWebTranslator;

    private constructor(
        private readonly databaseContainer: string,
        private readonly backendContainer: string,
        /** The backend's native gRPC endpoint. */
        readonly grpcEndpoint: string,
        /** The backend's REST endpoint (its paths start with `/api/v1`). */
        readonly restEndpoint: string,
    ) {
        this.translator = new GrpcWebTranslator(grpcEndpoint);
    }

    /**
     * Starts a new stack on random ports and waits until the backend is ready.
     *
     * DO NOT FORGET to call `dispose` after you are finished using this instance to stop the
     * containers and free up resources.
     */
    static async create(): Promise<DockerBackend> {
        const label = `--label=${LABEL}`;
        let databaseContainer: string | undefined;
        let backendContainer: string | undefined;
        try {
            databaseContainer = docker(
                ...["run", "--rm", "--pull=never", "--detach", label],
                // The backend's ports, as it uses this container's network. Ephemeral host ports
                // without `0`, which podman doesn't support.
                ...["--publish", `${GRPC_PORT}`, "--publish", `${REST_PORT}`],
                `--env=POSTGRES_PASSWORD=${DATABASE_PASSWORD}`,
                POSTGRES_IMAGE,
            );
            await waitForDatabase(databaseContainer);

            backendContainer = docker(
                ...["run", "--rm", "--pull=never", "--detach", label],
                `--network=container:${databaseContainer}`,
                `--volume=${passwordHashingConfigurationFile}:${PASSWORD_HASHING_CONFIGURATION}:ro`,
                ...Object.entries(backendEnvironment()).map(
                    ([key, value]) => `--env=${key}=${value}`,
                ),
                BACKEND_IMAGE,
            );
            const backend = new DockerBackend(
                databaseContainer,
                backendContainer,
                `http://localhost:${hostPort(databaseContainer, GRPC_PORT)}`,
                `http://localhost:${hostPort(databaseContainer, REST_PORT)}`,
            );
            await backend.waitUntilReady();
            return backend;
        } catch (error) {
            removeContainers([backendContainer, databaseContainer]);
            throw error;
        }
    }

    /** Stops the containers of the stack. */
    dispose() {
        this.translator.close();
        removeContainers([this.backendContainer, this.databaseContainer]);
    }

    /**
     * Deletes all data, so that the next test starts with an empty database. The backend creates its
     * tables on startup and keeps no data in memory, apart from fetcher jobs that are still running.
     */
    resetDatabase() {
        this.sql(`DO $$ BEGIN EXECUTE (
            SELECT 'TRUNCATE ' || string_agg(format('%I.%I', schemaname, tablename), ', ') || ' RESTART IDENTITY CASCADE'
            FROM pg_tables WHERE schemaname = '${DATABASE_SCHEMA}'
        ); END $$;`);
    }

    /** Returns what the backend logged since the given time. */
    logsSince(since: Date): string {
        return execFileSync(
            "docker",
            ["logs", `--since=${since.toISOString()}`, this.backendContainer],
            {
                encoding: "utf8",
                stdio: ["ignore", "pipe", "pipe"],
                maxBuffer: 64 * 1024 * 1024,
            },
        );
    }

    /**
     * Raises the highest stage of a project, so that papers can be added to its later stages.
     *
     * Through the API, a stage only comes into existence when the fetchers add the references of
     * an accepted paper to it, which is slow and gives no control over the papers. Use the API for
     * everything else.
     *
     * @param projectId - the ID of the project
     * @param maxStage - the new highest stage
     */
    setMaxStage(projectId: string, maxStage: number) {
        this.sql(
            `UPDATE ${DATABASE_SCHEMA}.project SET max_stage = :'maxStage' WHERE id = :'id';`,
            {
                id: projectId,
                maxStage: `${maxStage}`,
            },
        );
    }

    /**
     * Lets a paper cite another one, so that each shows up in the other's references.
     *
     * Through the API, citations only come from the fetchers, see `setMaxStage`.
     *
     * @param paperId - the ID of the citing paper
     * @param citedPaperId - the ID of the cited paper
     */
    addCitation(paperId: string, citedPaperId: string) {
        this.sql(
            `INSERT INTO ${DATABASE_SCHEMA}.citation (paper_id, cited_paper_id) VALUES (:'paperId', :'citedPaperId');`,
            { paperId, citedPaperId },
        );
    }

    /** Runs SQL statements; `:'name'` in them inserts the value of `variables[name]` as a literal. */
    private sql(statements: string, variables: Record<string, string> = {}) {
        execFileSync(
            "docker",
            [
                ...["exec", "--interactive", this.databaseContainer, "psql", "--username=postgres"],
                ...["--quiet", "--set=ON_ERROR_STOP=1"],
                ...Object.entries(variables).map(([name, value]) => `--set=${name}=${value}`),
            ],
            // Statements from stdin, as psql doesn't insert variables into `--command`.
            { input: statements, stdio: ["pipe", "ignore", "pipe"] },
        );
    }

    /**
     * Answers every gRPC-Web request of the page by translating it to a native gRPC call to this
     * backend, passing on the page's cookies and storing the cookies the backend sets.
     */
    async setupRouting(page: Page) {
        await page.route(`**/${GRPC_SERVICE}/**`, (route) => this.respond(page.context(), route));
    }

    /**
     * Answers an intercepted gRPC-Web request with the response of this backend.
     *
     * @param context - the browser context whose cookies are sent and updated
     * @param route - the intercepted request
     * @param patchMessage - optionally changes the (binary protobuf) response message
     */
    async respond(
        context: BrowserContext,
        route: Route,
        patchMessage?: (message: Uint8Array) => Uint8Array,
    ) {
        const request = route.request();
        const corsHeaders = await getCorsHeaders(request);
        if (request.method() === "OPTIONS") {
            await route.fulfill({ status: 204, headers: corsHeaders });
            return;
        }

        const url = new URL(request.url());
        const cookies = await context.cookies(url.href);
        const response = await this.translator.translate(
            {
                path: url.pathname.substring(url.pathname.indexOf(`/${GRPC_SERVICE}/`)),
                contentType: (await request.headerValue("content-type")) ?? "",
                cookie: cookies.map(({ name, value }) => `${name}=${value}`).join("; "),
                body: request.postDataBuffer() ?? Buffer.alloc(0),
            },
            patchMessage,
        );

        await storeCookies(context, url, response);
        await route.fulfill({
            status: 200,
            headers: {
                ...corsHeaders,
                ...Object.fromEntries(response.headers.filter(([name]) => name !== "set-cookie")),
            },
            body: response.body,
        });
    }

    /** Translates a gRPC-Web request of the Node API client, see `AuthSnowballRClient`. */
    translate(...args: Parameters<GrpcWebTranslator["translate"]>) {
        return this.translator.translate(...args);
    }

    private async waitUntilReady() {
        const deadline = Date.now() + STARTUP_TIMEOUT_MS;
        while (true) {
            try {
                // A connection to a port that's published but not yet listened on may hang.
                const response = await fetch(`${this.restEndpoint}/actuator/health`, {
                    signal: AbortSignal.timeout(2_000),
                });
                if (response.ok) return;
            } catch {
                // not listening yet
            }
            if (!isRunning(this.backendContainer) || Date.now() > deadline) {
                throw new Error(
                    `The backend did not start. Its logs:\n${containerLogs(this.backendContainer)}`,
                );
            }
            await new Promise((resolve) => setTimeout(resolve, 250));
        }
    }
}

/** The backend's configuration, see the backend's `wiki/Configuration.md`. */
function backendEnvironment(): Record<string, string> {
    return {
        // Unlike `PRODUCTION`, allows the dummy fetchers and mailer.
        PROFILE: "DEVELOPMENT",
        PORT: `${GRPC_PORT}`,
        REST_API_ENABLED: "true",
        DATABASE_HOST: "localhost",
        DATABASE_PASSWORD,
        DATABASE_SEED_USER_ENABLED: "false",
        AUTH_BYPASS_ENABLED: "false",
        REGISTRATION_AUTO_VERIFY_ENABLED: "true",
        // An `http` URL also makes the backend set its cookies without `Secure`.
        FRONTEND_BASE_URL: "http://localhost:4173",
        MAILER_IMPLEMENTATION: "DUMMY",
        FETCHER_IMPLEMENTATION: "DUMMY",
        LOG_LEVEL: "INFO",
        JWT_PRIVATE_KEY_BASE64: jwtKeys.privateKey,
        JWT_PUBLIC_KEY_BASE64: jwtKeys.publicKey,
        JAVA_TOOL_OPTIONS: `-Dpsw4j.configuration=${PASSWORD_HASHING_CONFIGURATION}`,
    };
}

/**
 * Waits until PostgreSQL accepts TCP connections. While the image initializes the database, a
 * temporary server only listens on its Unix socket, so checking via TCP skips that phase.
 */
async function waitForDatabase(container: string) {
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (true) {
        try {
            docker("exec", container, "pg_isready", "--host=127.0.0.1", "--username=postgres");
            return;
        } catch {
            if (!isRunning(container) || Date.now() > deadline) {
                throw new Error(
                    `The database did not start. Its logs:\n${containerLogs(container)}`,
                );
            }
            await new Promise((resolve) => setTimeout(resolve, 250));
        }
    }
}

function hostPort(container: string, port: number): number {
    // e.g. "0.0.0.0:32768", followed by "[::]:32768" if IPv6 is enabled
    return parseInt(docker("port", container, `${port}`).split("\n")[0].split(":").pop()!);
}

function isRunning(container: string): boolean {
    try {
        return docker("inspect", "--format={{.State.Running}}", container) === "true";
    } catch {
        // already removed (`--rm`)
        return false;
    }
}

function containerLogs(container: string): string {
    try {
        return docker("logs", "--tail=50", container);
    } catch {
        return "(the container was removed, so its logs are gone)";
    }
}

function removeContainers(containers: (string | undefined)[]) {
    for (const container of containers) {
        if (container === undefined) continue;
        try {
            docker("rm", "--force", container);
        } catch {
            // already removed
        }
    }
}

/**
 * The page (`localhost:4173`) and the API (`GRPC_WEB_BASE_URL`) have different origins, so the
 * browser only accepts responses with CORS headers and sends a preflight request first.
 */
async function getCorsHeaders(request: Request): Promise<Record<string, string>> {
    return {
        "access-control-allow-origin": (await request.headerValue("origin")) ?? "*",
        "access-control-allow-credentials": "true",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers":
            (await request.headerValue("access-control-request-headers")) ?? "*",
        "access-control-expose-headers": "grpc-status, grpc-message",
    };
}

/**
 * Stores the cookies the backend sets in the browser context. They are not passed on as
 * `set-cookie` headers, since browsers differ in whether they apply those of fulfilled responses.
 */
async function storeCookies(context: BrowserContext, url: URL, response: GrpcWebResponse) {
    for (const [name, value] of response.headers) {
        if (name !== "set-cookie") continue;
        const cookie = Cookie.parse(value);
        if (cookie === undefined) continue;

        const domain = cookie.domain ?? url.hostname;
        const path = cookie.path ?? "/";
        const expiry = cookie.expiryTime();
        if (expiry !== undefined && expiry <= Date.now()) {
            await context.clearCookies({ name: cookie.key, domain, path });
        } else {
            await context.addCookies([
                {
                    name: cookie.key,
                    value: cookie.value,
                    domain,
                    path,
                    expires: expiry === undefined || expiry === Infinity ? -1 : expiry / 1000,
                    httpOnly: cookie.httpOnly,
                    secure: cookie.secure,
                    sameSite: toSameSite(cookie.sameSite),
                },
            ]);
        }
    }
}

function toSameSite(sameSite: string | undefined): "Strict" | "Lax" | "None" {
    switch (sameSite?.toLowerCase()) {
        case "strict":
            return "Strict";
        case "none":
            return "None";
        default:
            return "Lax";
    }
}

/**
 * A `SnowballRClient` for setting up test data from Node. It sends its gRPC-Web requests through the
 * backend's translator and keeps the authentication cookies, which Node's `fetch` doesn't do.
 */
export class AuthSnowballRClient extends SnowballRClient {
    private readonly cookieJar: CookieJar;

    constructor(backend: DockerBackend) {
        const cookieJar = new CookieJar();
        const translatingFetch = async (
            input: string | URL | globalThis.Request,
            init?: RequestInit,
        ) => {
            const url = input instanceof globalThis.Request ? input.url : `${input}`;
            const headers = new Headers(init?.headers);
            const response = await backend.translate({
                path: new URL(url).pathname,
                contentType: headers.get("content-type") ?? "",
                cookie: await cookieJar.getCookieString(url),
                body: Buffer.from(await new Response(init?.body).arrayBuffer()),
            });
            for (const [name, value] of response.headers) {
                if (name === "set-cookie") await cookieJar.setCookie(value, url);
            }
            return new Response(new Uint8Array(response.body), {
                status: 200,
                headers: response.headers,
            });
        };

        super(new GrpcWebFetchTransport({ baseUrl: GRPC_WEB_BASE_URL, fetch: translatingFetch }));
        this.cookieJar = cookieJar;
    }

    /**
     * Injects the authentication cookies into a playwright page. This way, the page does not need
     * to go through the sign in process.
     */
    async injectCredentials(page: Page) {
        const cookies = await this.cookieJar.getCookies(`${GRPC_WEB_BASE_URL}/${GRPC_SERVICE}`);
        await page.context().addCookies(
            cookies.map((cookie) => {
                const expiry = cookie.expiryTime() ?? Infinity;
                return {
                    name: cookie.key,
                    value: cookie.value,
                    domain: cookie.domain ?? "",
                    path: cookie.path ?? "/",
                    expires: expiry === Infinity ? -1 : expiry / 1000,
                    httpOnly: cookie.httpOnly,
                    secure: cookie.secure,
                    sameSite: toSameSite(cookie.sameSite),
                };
            }),
        );
    }
}
