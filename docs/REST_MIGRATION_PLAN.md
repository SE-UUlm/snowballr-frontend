# gRPC-Web → REST Migration Plan (Frontend)

Migration of the frontend from the gRPC-Web client (`@se-uulm/snowballr-grpc-client`) to the REST API that the
backend adds alongside gRPC, using the generated `@se-uulm/snowballr-api-client` (`typescript-fetch`).

Tracking issue: [#827](https://github.com/SE-UUlm/snowballr-frontend/issues/827). Backend counterpart:
[`REST_MIGRATION_PLAN.md`](https://github.com/SE-UUlm/snowballr-backend/blob/develop/docs/REST_MIGRATION_PLAN.md)
and [SE-UUlm/snowballr-backend#536](https://github.com/SE-UUlm/snowballr-backend/issues/536).

**Strategy:** per domain on `develop`, behind the existing API layer. Since
[#771](https://github.com/SE-UUlm/snowballr-frontend/issues/771), routes and components only call the domain
functions in `src/lib/api/`, catch `ApiError` and import types from `#lib/api/types.js`. Both clients live side by
side inside `src/lib/api/`, and a domain module switches from gRPC to REST without its callers noticing. Types switch
**first** for all domains, so callers change exactly once and the conversion code only ever shrinks.

> **Biggest risk: mixed types.** Shared types such as `Paper`, `Project` and `User` flow through several domains. If
> they switched per domain, callers would mix gRPC and REST shapes of the same type. Step 4 (types first) must land
> before the first domain switches.

## Locked decisions

| Area                | Decision                                                                                                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rollout             | Per domain on `develop`; both transports coexist inside `src/lib/api/`                                                                                                                                                              |
| Production          | A frontend release is cut before the migration; production stays on it until the migration is done                                                                                                                                  |
| Types               | `#lib/api/types.ts` re-exports the generated REST types, aliased to our names where the generated ones are clumsy (e.g. `ProjectResponse` → `Project`). No hand-written frontend domain model                                       |
| Type switch         | All of `types.ts` switches in one step, before any transport. Modules still on gRPC convert gRPC → REST shapes at their edge (one adapter per module) until they switch                                                             |
| Required fields     | Non-nullable backend properties are `required` in `openapi.json`, so the generated types are non-optional ([backend#743](https://github.com/SE-UUlm/snowballr-backend/issues/743))                                                  |
| Updates             | Domain functions keep their intent-style signatures (`renameProject`, `setProjectFetchers`, ...). Project settings use an explicit partial update, `PATCH` ([backend#744](https://github.com/SE-UUlm/snowballr-backend/issues/744)) |
| Errors              | `ApiError` and `ApiErrorKind` stay. Mapped from the `ProblemDetail` `errorCode` property first, HTTP status as fallback ([backend#742](https://github.com/SE-UUlm/snowballr-backend/issues/742))                                    |
| Base URL            | `PUBLIC_REST_API_BASE_URL` holds the origin only (the spec paths already contain `/api/v1`) and is passed as `basePath`. At cutover, `PUBLIC_API_BASE_URL` takes its value and the second variable is removed                       |
| Import boundary     | `@se-uulm/snowballr-api-client` is restricted to `src/lib/api/` and `tests/` by ESLint, like the gRPC packages                                                                                                                      |
| Integration tests   | Mock our domain functions instead of the gRPC client, so switching a domain touches no component test                                                                                                                               |
| Unit tests          | Each switched domain module is tested with a fake `fetch` via `setFetch`: method, URL, body and `ProblemDetail` → `ApiError`. This runs the real generated client                                                                   |
| E2E backend         | The real backend image replaces the mock backend: pinned tag, REST enabled, dummy fetcher, auto-verified registration, logging mailer                                                                                               |
| E2E isolation       | One Postgres + backend stack per Playwright worker. The shared fixture uses fresh users per test; the isolated fixture truncates all tables before each test                                                                        |
| E2E proxy           | The browser's gRPC-Web requests are translated to native gRPC in `page.route` by a small TypeScript translator (all RPCs are unary). It is deleted at cutover                                                                       |
| E2E seeding         | Test data is seeded with the generated REST client (in Node, with `fetch-cookie`), even while the browser still talks gRPC                                                                                                          |
| Domain readiness    | A domain switches only once its backend side is complete on `develop` (controllers, Bean Validation, `errorCode`, `@WebMvcTest`) and a beta client with it is published. The order follows the backend's                            |
| Dependency versions | The REST client is pinned to an exact version and excluded from `minimumReleaseAge`, like the gRPC client. Both clients always match the pinned e2e backend image, so every bump of the image bumps them too                        |

Domains (the 12 backend services, used as the per-domain unit of work in step 5):
`Authentication`, `User`, `Project`, `Paper`, `Review`, `Criterion`, `ProjectPaper`, `ProjectMember`,
`Invitation`, `ReadingList`, `Fetcher`, `Export`. Each has its module in `src/lib/api/` (e.g. `auth.ts`, `project-paper.ts`).

---

## Step 1: Integration tests mock the domain functions

Tracked by [#831](https://github.com/SE-UUlm/snowballr-frontend/issues/831).

Today `mockApiCall`, `mockFailedApiCall` and `mockPendingApiCall` in `tests/setupTest.ts` are keyed on
`ISnowballRClient` method names, and 72 files under `tests/` import the gRPC packages.

- [x] Add a typed helper that mocks a domain function (e.g. `mockApi(getProject, value)`), one that makes it reject
      with an `ApiError` of a given kind, and a pending variant
- [x] Move the base mock in `tests/setupTest.ts` from the client methods to the domain functions, without default
      results and reset before each test
- [x] Migrate the integration tests and the route loader and model unit tests to it
- [x] Move the gRPC client mock into a helper used only by the API module unit tests (`tests/unit/api/`); they keep
      testing the gRPC transport until step 5 moves each to a fake `fetch`
- [x] Remove `mockApiCall`, `mockFailedApiCall`, `mockPendingApiCall`, `getReturnValue`, `mockUnaryCall` and the
      client mock from `tests/setupTest.ts`
- [x] Update wiki/Testing.md and `AGENTS.md`

## Step 2: E2E against the real backend

Tracked by [SE-UUlm/snowballr#69](https://github.com/SE-UUlm/snowballr/issues/69) (frontend part:
[#542](https://github.com/SE-UUlm/snowballr-frontend/issues/542)).

- [x] Replace `mock-backend-version.js` with a pinned `ghcr.io/se-uulm/snowballr-backend` image and its configuration
      (`tests/e2e/utils/helper/backend-version.js`, `v0.3.0`)
- [x] Start one Postgres + backend stack per worker; truncate all tables for the isolated fixture
- [x] Check that the fetcher orchestrator and scheduler hold no state that a truncate leaves stale: the scheduler's
      jobs live in the database, and only fetch jobs still in flight survive in the orchestrator's queue. The tests
      start no fetching: no test accepts a paper in a project with fetchers
- [x] TypeScript gRPC-Web → gRPC translator in `page.route`, including cookie and `set-cookie` ↔ metadata
      (`tests/e2e/utils/helper/grpc-web-translator.ts`)
- [ ] Seed test data with the generated REST client. Deferred to a follow-up: the fixtures still seed through the
      gRPC client (through the translator), and the REST API of `v0.3.0` cannot archive a project, which the visual
      seed needs. Data that the API cannot create (a stage above the highest open one, citations) is written with
      SQL by `DockerBackend.setMaxStage` and `DockerBackend.addCitation`
- [x] Adapt `project-paper.ts` and `review.ts` to `ProjectPaperRequest` (project ID + paper ID) and drop uses of
      `Project.Paper.id`; remove the e2e cleanup through the removed `RemovePaperFromProject`
      ([#834](https://github.com/SE-UUlm/snowballr-frontend/issues/834))
- [x] Bump `@se-uulm/snowballr-grpc-client` to `0.3.0` ([#841](https://github.com/SE-UUlm/snowballr-frontend/issues/841))
- [x] Bump `@se-uulm/snowballr-grpc-client` to the version built from the pinned backend's commit (`0.3.0` is the
      release of backend `v0.3.0`; nothing to bump)
- [x] Visual seed: set the decision matrix to one reviewer (`ACCEPTED` ← 1 × accepted, `DECLINED` ← 1 × declined) and
      let `createReview` set the paper decisions instead of the removed `UpdateProjectPaper`
      ([#834](https://github.com/SE-UUlm/snowballr-frontend/issues/834))
- [x] Check the visual baselines for the project turning `ACTIVE_LOCKED` after the first review, and that no fetchers
      are configured, so accepting a paper starts no snowballing (the review and SLR settings now show the lock)
- [x] `AddPaperToProject` is idempotent since grpc client `0.3.0`; only the mock backend still returns
      `ALREADY_EXISTS`. Remove the `already-exists` branch after `addPaperToProject` in `addPaperCandidates`
      (`src/lib/model/paper-candidate.ts`), its unit test and the note in the `addPaperToProject` doc comment
- [x] Update wiki/Testing.md
- [ ] Archive `snowballr-mock-backend` once nothing else depends on it

## Step 3: REST wiring (no domain switched yet)

Needs [backend#742](https://github.com/SE-UUlm/snowballr-backend/issues/742).

- [ ] Before merging the first change of this step, cut the pre-migration frontend release; production stays on it
      until the switch ([SE-UUlm/snowballr#74](https://github.com/SE-UUlm/snowballr/issues/74))
- [ ] Add `@se-uulm/snowballr-api-client` (exact version) and its `minimumReleaseAge` exclusion
- [ ] Generated client in `client.ts`: `basePath` from `PUBLIC_REST_API_BASE_URL`, `credentials`, `fetchApi` from
      `getFetch()`
- [ ] `rest.ts` with `call`, mapping `ProblemDetail` `errorCode` → HTTP status → `ApiErrorKind`; a failed `fetch`
      becomes `unavailable`, an aborted one `cancelled`
- [ ] Unit tests for the error mapping
- [ ] Add the env var to `.env.example`, README.md and wiki/Getting-Started.md
- [ ] Add the REST client to the ESLint import boundary

## Step 4: Types first

Needs [backend#743](https://github.com/SE-UUlm/snowballr-backend/issues/743) and the backend model alignment.

- [ ] Switch `types.ts` to the REST types (`bigint` → `number`, `Timestamp` → `Date`, new enum style)
- [ ] Add a gRPC → REST adapter at the edge of every domain module
- [ ] Update all callers

## Step 5: Switch per domain

For each domain:
`[ ] Authentication · [ ] User · [ ] Project · [ ] Paper · [ ] Review · [ ] Criterion · [ ] ProjectPaper ·`
`[ ] ProjectMember · [ ] Invitation · [ ] ReadingList · [ ] Fetcher · [ ] Export`:

- [ ] Bump the REST client and the e2e backend image
- [ ] Call the REST client instead of gRPC; delete the module's gRPC → REST adapter
- [ ] Unit tests with a fake `fetch`
- [ ] E2E green against the pinned backend

Special cases: `Project` needs [backend#744](https://github.com/SE-UUlm/snowballr-backend/issues/744) for its
settings update. `Export` returns a file, not JSON. The issues for this step are filed when it starts.

## Step 6: Cleanup

- [ ] Delete `grpc.ts`, `fieldmask.ts`, `grpc-devtools.ts` and the gRPC transport in `client.ts`
- [ ] Remove `@se-uulm/snowballr-grpc-client`, `@protobuf-ts/*` and `protobuf-fieldmask`
- [ ] Delete the gRPC-Web translator from the e2e helpers
- [ ] Fold `PUBLIC_REST_API_BASE_URL` back into `PUBLIC_API_BASE_URL`
- [ ] Update the wiki, README.md and `AGENTS.md`

---

> Per-domain definition of done: the domain module calls REST only, its unit tests use a fake `fetch`, its
> gRPC → REST adapter is deleted, and e2e is green against the pinned backend.
