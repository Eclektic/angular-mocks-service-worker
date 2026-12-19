# @eclektic/angular-mocks-service-worker

Angular provider and static service worker for routing same-origin API requests to JSON mocks during local development.

## Install

The package is published to GitHub Packages. Configure npm to use that registry for the `@eclektic` scope and authenticate with a token that has `read:packages`:

```ini
@eclektic:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

Then install the package:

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

2. Add the provider to the application configuration. Enable it only in development:

```ts
provideOfflineMocks({
  enabled: !environment.production,
  apiPath: '/bff/api',
})
```

`apiPath` is the same-origin path prefix intercepted by the service worker. It defaults to `/api`; use the same value in the dev-server proxy configuration.

3. Create `public/mocks/service-worker.config.json` and place JSON fixtures under `public/mocks`:

```json
{
  "routes": [
    {
      "method": "GET",
      "url": "/bff/api/example",
      "mock": "/mocks/example.json"
    }
  ]
}
```

The worker matches the HTTP method and URL path; query parameters are ignored. Configured routes return their fixture. Other requests under `apiPath` return `404` instead of the Angular SPA fallback. Requests to other paths continue to the network.

Service workers require a secure context (HTTPS, or localhost) and can only intercept requests to the app's own origin. The first page load installs the worker; reload once if it has not taken control yet.

The provider accepts optional `workerUrl`, `configUrl` and `scope` settings. By default, the worker is `/offline-service-worker.js`, the config is `/mocks/service-worker.config.json`, and the scope is `/`.

The included Angular CLI dev-server proxy config only applies when using the default `ng serve` Vite-based builder. By default, it deliberately returns `404` for `/api` paths. Set `OFFLINE_MOCKS_API_PATH` to the same path configured as `apiPath` if it differs from `/api`. To forward requests to a backend instead, set `OFFLINE_MOCKS_API_URL` to the backend's absolute HTTP(S) origin before starting the dev server; the proxy forwards the configured path unchanged:

```powershell
$env:OFFLINE_MOCKS_API_PATH = '/bff/api'
$env:OFFLINE_MOCKS_API_URL = 'https://api.example.com'
npm start
```

`OFFLINE_MOCKS_API_PATH` must be a root-relative path other than `/`, without a query or fragment (for example, `/bff` or `/bff/api`). `OFFLINE_MOCKS_API_URL` must be an origin without a path (for example, `https://api.example.com` or `http://localhost:3000`). The URL setting belongs to the dev-server proxy, not `provideOfflineMocks`: service workers can only intercept same-origin requests, so keep application API calls under the configured same-origin path for them to be mockable.

## Build and publish

```sh
npm install
npm run build
cd dist/angular-mocks-service-worker
npm publish
```

The package publishes to GitHub Packages as `@eclektic/angular-mocks-service-worker`.
