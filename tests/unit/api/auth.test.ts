import { describe, expect, test, vi } from "vitest";
import { Nothing } from "@se-uulm/snowballr-grpc-client/base";
import { AuthenticationStatus } from "@se-uulm/snowballr-grpc-client/authentication";
import {
    getAuthenticationStatus,
    login,
    logout,
    register,
    renewSession,
    verifyEmail,
} from "#lib/api/auth.js";
import { ApiError } from "#lib/api/errors.js";
import { mockClientCall, mockFailedClientCall } from "#tests/unit/api/grpc-client-mock.js";

vi.mock("#lib/api/client.js", () => import("#tests/unit/api/grpc-client-mock.js"));
vi.unmock("#lib/api/auth.js");

describe("getAuthenticationStatus", () => {
    test("When the status is loaded, then it is returned", async () => {
        const getStatusCall = mockClientCall("getAuthenticationStatus", {
            authenticationStatus: AuthenticationStatus.ACCESS_TOKEN_EXPIRED,
        });

        await expect(getAuthenticationStatus()).resolves.toBe(
            AuthenticationStatus.ACCESS_TOKEN_EXPIRED,
        );
        expect(getStatusCall).toHaveBeenCalledWith(Nothing);
    });
});

describe("renewSession", () => {
    test("When the session is renewed, then the renewal is requested", async () => {
        const renewCall = mockClientCall("renewSession", {});

        await expect(renewSession()).resolves.toBeUndefined();
        expect(renewCall).toHaveBeenCalledWith(Nothing);
    });
});

describe("login", () => {
    test("When the user signs in, then the credentials are sent", async () => {
        const loginCall = mockClientCall("login", {});
        const credentials = { email: "jane@example.com", password: "secret" };

        await expect(login(credentials)).resolves.toBeUndefined();
        expect(loginCall).toHaveBeenCalledWith(credentials);
    });

    test("When the credentials are wrong, then it rejects with kind unauthenticated", async () => {
        mockFailedClientCall("login", "wrong password", "UNAUTHENTICATED");

        await expect(login({ email: "jane@example.com", password: "wrong" })).rejects.toMatchObject(
            { kind: "unauthenticated" },
        );
    });
});

describe("logout", () => {
    test("When the user signs out, then the logout is requested", async () => {
        const logoutCall = mockClientCall("logout", {});

        await expect(logout()).resolves.toBeUndefined();
        expect(logoutCall).toHaveBeenCalledWith(Nothing);
    });
});

describe("register", () => {
    const registration = {
        firstName: "Jane",
        lastName: "Doe",
        email: "jane@example.com",
        password: "secret",
    };

    test("When a user registers, then the registration is sent", async () => {
        const registerCall = mockClientCall("register", {});

        await expect(register(registration)).resolves.toBeUndefined();
        expect(registerCall).toHaveBeenCalledWith(registration);
    });

    test("When the email address is taken, then it rejects with kind already-exists", async () => {
        mockFailedClientCall("register", "email already in use", "ALREADY_EXISTS");

        await expect(register(registration)).rejects.toMatchObject({ kind: "already-exists" });
    });
});

describe("verifyEmail", () => {
    test("When an email address is verified, then the token is sent", async () => {
        const verifyCall = mockClientCall("verifyEmail", {});

        await expect(verifyEmail("token-1")).resolves.toBeUndefined();
        expect(verifyCall).toHaveBeenCalledWith({ token: "token-1" });
    });

    test.each([
        ["INVALID_ARGUMENT", "invalid-argument"],
        ["NOT_FOUND", "not-found"],
    ] as const)(
        "When the backend fails with %s, then it rejects with kind %s",
        async (code, kind) => {
            mockFailedClientCall("verifyEmail", "verification failed", code);

            await expect(verifyEmail("token-1")).rejects.toMatchObject({ kind });
        },
    );
});

describe("authentication calls", () => {
    test.each([
        ["getAuthenticationStatus", () => getAuthenticationStatus()],
        ["renewSession", () => renewSession()],
        ["logout", () => logout()],
    ] as const)("When %s fails, then it rejects with an ApiError", async (method, run) => {
        mockFailedClientCall(method, "backend down");

        await expect(run()).rejects.toBeInstanceOf(ApiError);
    });
});
