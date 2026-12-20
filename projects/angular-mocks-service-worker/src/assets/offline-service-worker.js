const CACHE_PREFIX = `angular-offline-mocks-${encodeURIComponent(self.registration.scope)}-`
const CACHE_NAME = `${CACHE_PREFIX}v3`
const SCRIPT_URL = new URL(self.location.href)
const CONFIG_URL = SCRIPT_URL.searchParams.get('config') || '/mocks/service-worker.config.json'
const API_PATH = SCRIPT_URL.searchParams.get('apiPath') || '/api'
const CONFIG_SOURCE = SCRIPT_URL.searchParams.get('configSource') || 'url'
const USER_MESSAGE_PREFIX = 'ngMock: '
let configPromise

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    if (CONFIG_SOURCE !== 'provider') {
      const configResponse = await fetch(CONFIG_URL, { cache: 'no-store' })
      await readConfig(configResponse.clone())
      const cache = await caches.open(CACHE_NAME)

      await cache.put(CONFIG_URL, configResponse)
    }

    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys()
    await Promise.all(cacheNames
      .filter((cacheName) => cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME)
      .map((cacheName) => caches.delete(cacheName)))
    await self.clients.claim()
  })())
})

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'offline-mocks:configure') {
    return
  }

  event.waitUntil((async () => {
    const replyPort = event.ports[0]
    try {
      await configureFromClient(event.data.config)
      replyPort?.postMessage({ success: true })
    } catch (error) {
      replyPort?.postMessage({
        success: false,
        error: prefixMessage(error instanceof Error ? error.message : String(error))
      })
    }
  })())
})

self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url)
  if (requestUrl.origin !== self.location.origin) {
    return
  }

  event.respondWith((async () => {
    const config = await getConfig()
    const route = config.routes.find((candidate) =>
      candidate.method.toUpperCase() === event.request.method.toUpperCase() &&
      candidate.url === requestUrl.pathname
    )

    if (!route && isApiRequest(requestUrl.pathname)) {
      return new Response(JSON.stringify({
        error: `${USER_MESSAGE_PREFIX}No offline mock configured for ${requestUrl.pathname}`
      }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      })
    }

    if (!route) {
      return fetch(event.request)
    }

    if (typeof route.mock !== 'string') {
      const body = [204, 205, 304].includes(route.status ?? 200)
        ? null
        : JSON.stringify(route.mock)
      if (body === undefined) {
        throw createUserError(`Unable to serialize mock for ${route.method} ${route.url}.`)
      }

      return new Response(body, {
        status: route.status ?? 200,
        headers: { 'Content-Type': 'application/json' }
      })
    }

    const response = await fetch(route.mock, { cache: 'no-store' })
    if (!response.ok) {
      throw createUserError(`Unable to load mock ${route.mock}: ${response.status}`)
    }

    return createRouteResponse(response, route.status)
  })())
})

function createRouteResponse(response, status = 200) {
  const body = [204, 205, 304].includes(status) ? null : response.body
  return new Response(body, {
    status,
    statusText: response.statusText,
    headers: response.headers
  })
}

function isApiRequest(pathname) {
  return pathname === API_PATH || pathname.startsWith(`${API_PATH}/`)
}

async function configureFromClient(value) {
  const config = validateConfig(value)
  const cache = await caches.open(CACHE_NAME)

  await cache.put(CONFIG_URL, new Response(JSON.stringify(config), {
    headers: { 'Content-Type': 'application/json' }
  }))
}

async function getConfig() {
  if (!configPromise) {
    configPromise = (async () => {
      const cache = await caches.open(CACHE_NAME)

      if (CONFIG_SOURCE === 'provider') {
        const cachedResponse = await cache.match(CONFIG_URL)
        if (!cachedResponse) {
          throw createUserError('No offline mock config was provided to the service worker.')
        }

        return readConfig(cachedResponse)
      }

      try {
        const response = await fetch(CONFIG_URL, { cache: 'no-store' })
        const config = await readConfig(response.clone())
        await cache.put(CONFIG_URL, response)
        return config
      } catch (error) {
        const cachedResponse = await cache.match(CONFIG_URL)
        if (!cachedResponse) {
          throw error
        }

        return readConfig(cachedResponse)
      }
    })()
  }

  const currentConfigPromise = configPromise
  try {
    return await currentConfigPromise
  } finally {
    if (configPromise === currentConfigPromise) {
      configPromise = undefined
    }
  }
}

async function readConfig(response) {
  if (!response.ok) {
    throw createUserError(`Unable to load offline mock config: ${response.status}`)
  }

  return validateConfig(await response.json())
}

function validateConfig(config) {
  if (!config || !Array.isArray(config.routes)) {
    throw createUserError('Offline mock config must contain a routes array.')
  }

  for (const route of config.routes) {
    if (
      typeof route.method !== 'string' ||
      typeof route.url !== 'string' ||
      !route.url.startsWith('/') ||
      (typeof route.mock === 'string'
        ? !route.mock.startsWith('/mocks/')
        : typeof route.mock !== 'object' || route.mock === null) ||
      (route.status !== undefined && (
        !Number.isInteger(route.status) ||
        route.status < 200 ||
        route.status > 599
      ))
    ) {
      throw createUserError('Each offline mock route must define a method, an absolute URL path, and either a mock path under /mocks/ or an object mock, with an optional HTTP status between 200 and 599.')
    }
  }

  return config
}

function createUserError(message) {
  return new Error(`${USER_MESSAGE_PREFIX}${message}`)
}

function prefixMessage(message) {
  return message.startsWith(USER_MESSAGE_PREFIX) ? message : `${USER_MESSAGE_PREFIX}${message}`
}
