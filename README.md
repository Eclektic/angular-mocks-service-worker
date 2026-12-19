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
})
```

3. Create `public/mocks/service-worker.config.json` and place JSON fixtures under `public/mocks`:

```json
{
  "routes": [
    {
      "method": "GET",
      "url": "/api/example",
      "mock": "/mocks/example.json"
    }
  ]
}
```

The worker matches the HTTP method and URL path; query parameters are ignored. Configured routes return their fixture. Other `/api` requests return `404` instead of the Angular SPA fallback. Requests to other paths continue to the network.

Service workers require a secure context (HTTPS, or localhost) and can only intercept requests to the app's own origin. The first page load installs the worker; reload once if it has not taken control yet.

The provider accepts optional `workerUrl`, `configUrl` and `scope` settings. By default, the worker is `/offline-service-worker.js`, the config is `/mocks/service-worker.config.json`, and the scope is `/`.

The included Angular CLI dev-server proxy config only applies when using the default `ng serve` Vite-based builder and deliberately returns `404` for `/api` paths. If the application has a backend, replace or adapt that proxy config to forward API requests to it; this default is intended for mock-only development.

## Build and publish

```sh
npm install
npm run build
cd dist/angular-mocks-service-worker
npm publish
```

The package publishes to GitHub Packages as `@eclektic/angular-mocks-service-worker`.
