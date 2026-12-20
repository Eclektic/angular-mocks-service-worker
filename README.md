# @eclektic/angular-mocks-service-worker

Angular provider and static service worker for routing same-origin API requests to JSON mocks during local development.

## Install

The package is published to the public npm registry. No registry configuration or authentication is needed to install it:

```sh
npm install @eclektic/angular-mocks-service-worker
```

## Configure an Angular application

1. Copy the worker and proxy assets from the package using the app's `angular.json`:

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

Keep the application's existing `assets` entries when adding the worker entry.

2. Create a typed route config, for example `src/app/mocks/service-worker.config.ts`:

```ts
import type {
  OfflineMockRoute,
  OfflineMocksConfig,
} from '@eclektic/angular-mocks-service-worker'

const userRoutes = [
  {
    method: 'GET',
    url: '/bff/api/users',
    mock: { id: 1, name: 'Ada Lovelace' },
    status: 201,
  },
] satisfies readonly OfflineMockRoute[]

export const offlineMocksConfig = {
  routes: [...userRoutes],
} satisfies OfflineMocksConfig
```

3. Add the provider to the application configuration and enable it only in development:

```ts
import { offlineMocksConfig } from './mocks/service-worker.config'

provideOfflineMocks({
  enabled: !environment.production,
  apiPath: '/bff/api',
  config: offlineMocksConfig,
})
```

`OfflineMocksConfig` and `OfflineMockRoute` provide typing and editor completion. Feature-specific route arrays can be composed with spreads. Set `mock` to an object to define a typed inline response; the worker serializes it as JSON. Or set it to a path under `/mocks/` to load a JSON fixture file. The provider sends the config to the worker; no JSON generation step is needed. Routes match the HTTP method and URL path; query parameters are ignored. A configured route returns its mock with the optional `status` (defaults to `200`). Fixture files are fetched fresh for each request, so edits are reflected immediately during development. Unconfigured requests under `apiPath` return `404`; requests to other paths continue to the network.

Existing applications can continue serving `public/mocks/service-worker.config.json`: omit the provider's `config` option and use `configUrl` if the JSON is at a non-default path.

`apiPath` is the same-origin path prefix intercepted by the service worker. It defaults to `/api`; use the same value in the dev-server proxy configuration.

Service workers require a secure context (HTTPS, or localhost) and can only intercept requests to the app's own origin. The first page load installs the worker; reload once if it has not taken control yet.

The provider accepts optional `workerUrl`, `configUrl` and `scope` settings. By default, the worker is `/offline-service-worker.js`, the config is `/mocks/service-worker.config.json`, and the scope is `/`. Each scope uses a separate cache, so registrations with different scopes do not overwrite each other's configuration or cached config response.

The included Angular CLI dev-server proxy config only applies when using the default `ng serve` Vite-based builder. Its API path defaults to `/api` and deliberately returns `404` when no backend target is configured. Set `OFFLINE_MOCKS_API_PATH` to the same path configured as `apiPath` if it differs from `/api`. To forward requests to a backend instead, set `OFFLINE_MOCKS_API_URL` to the backend's absolute HTTP(S) origin before starting the dev server; the proxy forwards the configured path unchanged:

```powershell
$env:OFFLINE_MOCKS_API_PATH = '/bff/api'
$env:OFFLINE_MOCKS_API_URL = 'https://api.example.com'
npm start
```

`OFFLINE_MOCKS_API_PATH` must be a root-relative path other than `/`, without a query or fragment (for example, `/bff` or `/bff/api`). `OFFLINE_MOCKS_API_URL` must be an origin without a path (for example, `https://api.example.com` or `http://localhost:3000`). The URL setting belongs to the dev-server proxy, not `provideOfflineMocks`: service workers can only intercept same-origin requests, so keep application API calls under the configured same-origin path for them to be mockable.

