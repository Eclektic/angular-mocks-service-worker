# @eclektic/angular-mocks-service-worker

Route same-origin API requests to JSON fixtures during local Angular development.

## Install

```sh
npm install @eclektic/angular-mocks-service-worker
```

## Setup

Copy the service worker and the optional Angular CLI proxy config from the package using your app's `angular.json`:

```json
{
  "projects": {
    "your-app": {
      "architect": {
        "build": {
          "options": {
            "assets": [
              {
                "glob": "offline-service-worker.js",
                "input": "node_modules/@eclektic/angular-mocks-service-worker/assets",
                "output": "."
              }
            ]
          }
        },
        "serve": {
          "options": {
            "proxyConfig": "node_modules/@eclektic/angular-mocks-service-worker/assets/proxy.conf.cjs"
          }
        }
      }
    }
  }
}
```

Keep your existing `assets` entries. The proxy config is for the default Angular CLI Vite-based `ng serve` builder.

Create a typed route config, for example `src/app/mocks/service-worker.config.ts`:

```ts
import type {
  OfflineMockRoute,
  OfflineMocksConfig,
} from '@eclektic/angular-mocks-service-worker'

const userRoutes = [
  {
    method: 'GET',
    url: '/api/users',
    mock: { id: 1, name: 'Ada Lovelace' },
    status: 201,
  },
] satisfies readonly OfflineMockRoute[]

export const offlineMocksConfig = {
  routes: [...userRoutes],
} satisfies OfflineMocksConfig
```

Register the provider in your application configuration and enable it only during development:

```ts
import { offlineMocksConfig } from './mocks/service-worker.config'

provideOfflineMocks({
  enabled: !environment.production,
  apiPath: '/api',
  config: offlineMocksConfig,
})
```

`OfflineMocksConfig` and `OfflineMockRoute` provide typing and editor completion. Feature-specific route arrays can be composed with spreads. Set `mock` to an object to define a typed inline response; the worker serializes it as JSON. Or set it to a path under `/mocks/` to load a JSON fixture file. The provider sends the config to the worker; no JSON generation step is needed. Routes match the HTTP method and URL path; query parameters are ignored. A configured route returns its mock with the optional `status` (defaults to `200`). Fixture files are fetched fresh for each request, so edits are reflected immediately during development. Unconfigured requests under `apiPath` return `404`; requests to other paths continue to the network.

Existing applications can continue serving `public/mocks/service-worker.config.json`: omit the provider's `config` option and use `configUrl` if the JSON is at a non-default path.

## Configuration

`apiPath` is the same-origin API path prefix and defaults to `/api`. Set it to the path your app uses, for example `/bff` or `/bff/api`, and use the same prefix in fixture route URLs. If using the included dev-server proxy config, set `OFFLINE_MOCKS_API_PATH` to the same value before starting `ng serve`.

The proxy returns `404` for unmatched API requests by default. To forward requests to a backend, set `OFFLINE_MOCKS_API_URL` to its absolute HTTP(S) origin. It forwards the configured path unchanged.

The provider also accepts `workerUrl`, `configUrl` and `scope`. They default to `/offline-service-worker.js`, `/mocks/service-worker.config.json` and `/`, respectively.

Service workers require a secure context (HTTPS or localhost) and can only intercept requests to the app's own origin. The first page load installs the worker; reload once if it has not taken control yet.
