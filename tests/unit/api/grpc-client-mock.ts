// The generated gRPC client, mocked for the unit tests of the domain modules in `#lib/api/`. Only these
// tests see the gRPC client: every other test mocks the domain functions (see `tests/setupTest.ts`).
// Each test file mocks the client and takes the domain module under test out of the shared mock:
//
//     vi.mock("#lib/api/client.js", () => import("#tests/unit/api/grpc-client-mock.js"));
//     vi.unmock("#lib/api/project.js");
//
// This file goes away once the last domain module calls REST (step 5 of docs/REST_MIGRATION_PLAN.md).
import { beforeEach, type Mock, type MockInstance, vi } from "vitest";
import type { ISnowballRClient } from "@se-uulm/snowballr-grpc-client/main.client";
import { RpcError, type RpcStatus } from "@protobuf-ts/runtime-rpc";
import type { GrpcStatusCode } from "@protobuf-ts/grpcweb-transport";

/**
 * Mock of the `UnaryCall` of `@protobuf-ts/runtime-rpc`.
 *
 * Only mocks the `response` and `status` properties and ignores other properties of the
 * `UnaryCall`. `call` from `#lib/api/grpc.js` awaits both. Build it with {@link mockUnaryCall}.
 */
interface MockUnaryCall<T> {
    response: Promise<T>;
    status: Promise<RpcStatus>;
}

/**
 * Builds a {@link MockUnaryCall} whose status settles like the transport's: `OK` once the response
 * resolves, and with the same error if it rejects.
 *
 * @param response - The response the call resolves or rejects with
 * @returns The mocked call
 */
export function mockUnaryCall<T>(response: Promise<T>): MockUnaryCall<T> {
    const status = response.then((): RpcStatus => ({ code: "OK", detail: "OK" }));
    // Like the transport, a status nobody awaits must not cause an unhandled rejection.
    status.catch(() => {});
    return { response, status };
}

/** The response type of a client method, e.g. `{ users: User[] }` for `getAllUsers`. */
type ClientResponse<T extends keyof ISnowballRClient> = Awaited<
    ReturnType<ISnowballRClient[T]>["response"]
>;

/** The mocked methods of the client, by name, see {@link client}. */
const methods: Record<string, Mock> = {};

/**
 * The mocked client. Each method is a `vi.fn()` without an implementation, created on first access,
 * so a call nobody mocked fails like a broken call and the domain function rejects with an
 * `ApiError` of kind `"unknown"`.
 */
export const client = new Proxy(methods, {
    get: (target, name: string) => (target[name] ??= vi.fn()),
}) as unknown as ISnowballRClient;

// The methods are shared by all tests of a file and test order is shuffled, so each test starts
// with methods that nobody mocked and that weren't called.
beforeEach(() => {
    for (const method of Object.values(methods)) {
        method.mockReset();
    }
});

/**
 * Mocks a client method to return a specific value.
 *
 * @param methodName - The name of the method to mock
 * @param value - The value to return
 * @returns A mock instance of the method
 */
export function mockClientCall<T extends keyof ISnowballRClient, R extends ClientResponse<T>>(
    methodName: T,
    value: R,
): MockInstance<ISnowballRClient[T]> {
    const method = (client[methodName] as unknown as Mock).mockReset();

    return method.mockImplementation(function () {
        return mockUnaryCall(Promise.resolve(value));
    });
}

/**
 * Mocks a client method to fail.
 *
 * @example
 * ```ts
 * // Fails like the backend does when the email address is taken
 * mockFailedClientCall("register", "email already in use", "ALREADY_EXISTS");
 * ```
 *
 * @param methodName - The name of the method to mock
 * @param errorMessage - The error message to fail with
 * @param code - The gRPC status code to fail with, by name. Without it, the call rejects with a plain
 * `Error`, which the API layer reports as kind `"unknown"`.
 * @returns A mock instance of the method
 */
export function mockFailedClientCall<T extends keyof ISnowballRClient>(
    methodName: T,
    errorMessage = "",
    code?: keyof typeof GrpcStatusCode,
): MockInstance<ISnowballRClient[T]> {
    const method = (client[methodName] as unknown as Mock).mockReset();

    return method.mockImplementation(function () {
        const error =
            code === undefined ? new Error(errorMessage) : new RpcError(errorMessage, code);
        return mockUnaryCall(Promise.reject(error));
    });
}
