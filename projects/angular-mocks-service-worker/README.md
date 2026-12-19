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

Register the provider in your application configuration and enable it only during development:

```ts
provideOfflineMocks({
  enabled: !environment.production,
  apiPath: '/api',
})
```

Create `public/mocks/service-worker.config.json` and put fixture files under `public/mocks`:

```json
{
  "routes": [
    {
      "method": "GET",
      "url": "/api/example",
      "mock": "/mocks/example.json",
      "status": 201
    }
  ]
}
```

The worker matches the HTTP method and URL path; query parameters are ignored. Configured routes return their fixture with the configured HTTP `status` (optional, defaults to `200`). Other requests under `apiPath` without a configured mock return `404`; requests to other paths continue to the network.

## Configuration

`apiPath` is the same-origin API path prefix and defaults to `/api`. Set it to the path your app uses, for example `/bff` or `/bff/api`, and use the same prefix in fixture route URLs. If using the included dev-server proxy config, set `OFFLINE_MOCKS_API_PATH` to the same value before starting `ng serve`.

The proxy returns `404` for unmatched API requests by default. To forward requests to a backend, set `OFFLINE_MOCKS_API_URL` to its absolute HTTP(S) origin. It forwards the configured path unchanged.

The provider also accepts `workerUrl`, `configUrl` and `scope`. They default to `/offline-service-worker.js`, `/mocks/service-worker.config.json` and `/`, respectively.

Service workers require a secure context (HTTPS or localhost) and can only intercept requests to the app's own origin. The first page load installs the worker; reload once if it has not taken control yet.
