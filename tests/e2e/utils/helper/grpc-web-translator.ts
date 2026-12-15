import { connect, type ClientHttp2Session, type IncomingHttpHeaders } from "node:http2";

/*
Translates gRPC-Web calls to native gRPC, so that the tests can run against the real backend without
the gRPC-Web proxy that is deployed in front of it. All SnowballR RPCs are unary, which keeps this small.

Both protocols frame each message the same way (1 byte flag, 4 bytes big-endian length, payload), so the
request body is passed on as it is. The differences are in the response:
- gRPC sends the status in HTTP/2 trailers (or, for a "trailers-only" error, in the headers), while
  gRPC-Web appends it to the body as a trailer frame (flag 0x80) holding HTTP/1-style header lines.
- `application/grpc-web-text`, which the frontend's transport uses by default, base64-encodes the
  request and response bodies.

Cookies are carried as `cookie` and `set-cookie` metadata, as the backend's `AuthenticationInterceptor`
expects them from the proxy.

This file is deleted at the cutover to REST (step 6 of `docs/REST_MIGRATION_PLAN.md`).
 */

const TRAILER_FRAME = 0x80;

/** gRPC status `UNAVAILABLE`, reported when the backend can't be reached at all. */
const UNAVAILABLE = 14;

/** Response metadata that is part of the protocol and not passed on to the gRPC-Web client. */
const PROTOCOL_HEADERS = new Set(["content-type", "content-length", "date", "grpc-encoding"]);

export type GrpcWebRequest = {
    /** The path of the method, e.g. `/snowballr.SnowballR/GetCurrentUser`. */
    path: string;
    /** The request's `content-type`, `application/grpc-web(-text)(+proto)`. */
    contentType: string;
    /** The request's `Cookie` header, if any. */
    cookie?: string;
    /** The (still encoded) gRPC-Web request body. */
    body: Buffer;
};

export type GrpcWebResponse = {
    /** The response headers, including any `set-cookie` headers sent by the backend. */
    headers: [name: string, value: string][];
    /** The (already encoded) gRPC-Web response body, including the trailer frame. */
    body: Buffer;
};

/**
 * Translates gRPC-Web calls to native gRPC calls to the backend at `endpoint` and their responses back.
 * Holds one HTTP/2 connection, which is reopened if it closes. Call `close` when done.
 */
export class GrpcWebTranslator {
    private session: ClientHttp2Session | undefined;

    /** @param endpoint - the backend's native gRPC endpoint, e.g. `http://localhost:8080` */
    constructor(readonly endpoint: string) {}

    /**
     * Sends a gRPC-Web request to the backend via native gRPC and returns the gRPC-Web response.
     *
     * @param request - the gRPC-Web request
     * @param patchMessage - optionally changes the (binary protobuf) response message
     */
    async translate(
        request: GrpcWebRequest,
        patchMessage: (message: Uint8Array) => Uint8Array = (message) => message,
    ): Promise<GrpcWebResponse> {
        const isText = request.contentType.startsWith("application/grpc-web-text");
        const message = isText ? decodeBase64Chunks(request.body.toString()) : request.body;

        let result: GrpcResult;
        try {
            result = await this.call(request.path, message, request.cookie);
        } catch (error) {
            result = {
                headers: {},
                data: Buffer.alloc(0),
                trailers: {
                    "grpc-status": `${UNAVAILABLE}`,
                    "grpc-message": encodeURIComponent(`${error}`),
                },
            };
        }

        const messages = parseFrames(result.data).map((frame) =>
            createFrame(0, patchMessage(frame)),
        );
        const body = Buffer.concat([...messages, createTrailerFrame(result)]);
        return {
            headers: [
                ["content-type", `application/grpc-web${isText ? "-text" : ""}+proto`],
                ...toHeaderList(result.headers),
            ],
            body: isText ? Buffer.from(body.toString("base64")) : body,
        };
    }

    /** Closes the connection to the backend. */
    close() {
        this.session?.close();
        this.session = undefined;
    }

    private getSession(): ClientHttp2Session {
        if (this.session === undefined || this.session.closed || this.session.destroyed) {
            this.session = connect(this.endpoint);
            // Errors surface on the individual streams; without a listener, they would crash the worker.
            this.session.on("error", () => {});
        }
        return this.session;
    }

    private call(path: string, message: Buffer, cookie: string | undefined): Promise<GrpcResult> {
        return new Promise((resolve, reject) => {
            const stream = this.getSession().request({
                ":method": "POST",
                ":path": path,
                "content-type": "application/grpc+proto",
                te: "trailers",
                ...(cookie ? { cookie } : {}),
            });

            let headers: IncomingHttpHeaders = {};
            let trailers: IncomingHttpHeaders = {};
            const chunks: Buffer[] = [];
            stream.on("response", (responseHeaders) => (headers = responseHeaders));
            stream.on("trailers", (responseTrailers) => (trailers = responseTrailers));
            stream.on("data", (chunk: Buffer) => chunks.push(chunk));
            stream.on("end", () => resolve({ headers, data: Buffer.concat(chunks), trailers }));
            stream.on("error", reject);
            stream.end(message);
        });
    }
}

type GrpcResult = { headers: IncomingHttpHeaders; data: Buffer; trailers: IncomingHttpHeaders };

/**
 * Creates the gRPC-Web trailer frame from the gRPC trailers. A "trailers-only" response (sent for
 * errors) carries the status in its headers instead.
 */
function createTrailerFrame({ headers, trailers }: GrpcResult): Buffer {
    const source = trailers["grpc-status"] !== undefined ? trailers : headers;
    const lines = ["grpc-status", "grpc-message"]
        .filter((name) => source[name] !== undefined)
        .map((name) => `${name}:${source[name]}\r\n`)
        .join("");
    return createFrame(TRAILER_FRAME, Buffer.from(lines || `grpc-status:${UNAVAILABLE}\r\n`));
}

/** Splits a gRPC (or gRPC-Web) body into the payloads of its frames. */
function parseFrames(buffer: Buffer): Uint8Array[] {
    const payloads: Uint8Array[] = [];
    let offset = 0;
    while (offset + 5 <= buffer.length) {
        const length = buffer.readUInt32BE(offset + 1);
        payloads.push(buffer.subarray(offset + 5, offset + 5 + length));
        offset += 5 + length;
    }
    return payloads;
}

/** Creates a frame: 1 byte flag, 4 bytes big-endian length, payload. */
function createFrame(flag: number, payload: Uint8Array): Buffer {
    const header = Buffer.alloc(5);
    header[0] = flag;
    header.writeUInt32BE(payload.length, 1);
    return Buffer.concat([header, payload]);
}

/** Turns the backend's response metadata (e.g. `set-cookie`) into gRPC-Web response headers. */
function toHeaderList(headers: IncomingHttpHeaders): [string, string][] {
    return Object.entries(headers)
        .filter(([name]) => !name.startsWith(":") && !name.startsWith("grpc-"))
        .filter(([name]) => !PROTOCOL_HEADERS.has(name))
        .flatMap(([name, value]) =>
            (Array.isArray(value) ? value : [value ?? ""]).map((item): [string, string] => [
                name,
                item,
            ]),
        );
}

/** A grpc-web-text body may consist of several separately padded base64 chunks. */
function decodeBase64Chunks(text: string): Buffer {
    const chunks = text.trim().split(/(?<==)(?=[^=])/);
    return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk, "base64")));
}
