/*
The images of the backend stack the e2e and visual tests run against. Plain JavaScript, so that
`scripts/run-playwright.js` can pull them before Playwright starts.

The backend image and `@se-uulm/snowballr-grpc-client` in `package.json` must always be bumped together:
both are published from the same backend release, so the client matches the API the image serves.
 */
export const BACKEND_IMAGE = "ghcr.io/se-uulm/snowballr-backend:v0.3.0";
export const POSTGRES_IMAGE = "postgres:16.13-alpine3.23";
