The fastest way to get started is to use the provided Docker setup. To do so, run the following commands:

```bash
git clone git@github.com:SE-UUlm/snowballr-frontend.git
cd snowballr-frontend
docker compose up
```

Be sure to have the environment variables set or create a `.env` file in the root directory of the project (see
[below](#environment-variables)).

## Environment Variables

The app requires a set of environment variables to run. You can set them in a `.env` file in the root directory of the
project. Either create the file manually or copy the provided example:

```bash
cp .env.example .env
```

The environment variables are as follows:

| Variable                   |      Required      |    Default    | Description                                                                                                                       |
| -------------------------- | :----------------: | :-----------: | --------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_API_BASE_URL`      | :white_check_mark: |       -       | The URL of the backend API.                                                                                                       |
| `PUBLIC_IS_DEV_MODE`       |        :x:         |     false     | Whether the app is in development mode. This may enable additional development tooling.                                           |
| `PUBLIC_CREDENTIAL_POLICY` |        :x:         | "same-origin" | When the credentials for the backend should be attached to the request. Possible values are "same-origin", "include", and "omit". |
| `PORT`                     |        :x:         |     4173      | The port where the frontend is served                                                                                             |

## Building from Source

Building from source requires Node.js 22.12 or newer, or any Node.js 24 release. The version used by CI and the
production image is pinned in [`.nvmrc`](https://github.com/SE-UUlm/snowballr-frontend/blob/develop/.nvmrc), so if
you use [nvm](https://github.com/nvm-sh/nvm) you can simply run `nvm use`. Other versions are rejected by pnpm with
an `ERR_PNPM_BAD_RUNTIME_VERSION` error.

Dependencies are managed with [pnpm](https://pnpm.io). Install it once, e.g. with `npm install --global pnpm` (see
the [installation guide](https://pnpm.io/installation) for other ways); pnpm then switches to the version pinned in
the `packageManager` field of `package.json` on its own.

To build the project from source, run the following commands:

```bash
git clone git@github.com:SE-UUlm/snowballr-frontend.git
cd snowballr-frontend
nvm use
pnpm install
```

The generated API client code comes from the installed
[`@se-uulm/snowballr-grpc-client`](https://www.npmjs.com/package/@se-uulm/snowballr-grpc-client) package and is
imported per proto module, e.g. `@se-uulm/snowballr-grpc-client/project`. Only `src/lib/api/` imports it, see
[Backend Access](https://github.com/SE-UUlm/snowballr-frontend/wiki/Contributing#backend-access).

Now you're good to go! Start the development server with:

```bash
pnpm run dev
```

or create the production version:

```bash
pnpm run build
```

You can preview the production build with `pnpm run preview`.
