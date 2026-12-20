import { isPlatformBrowser } from '@angular/common'
import {
  EnvironmentProviders,
  inject,
  PLATFORM_ID,
  provideAppInitializer,
} from '@angular/core'

export interface OfflineMocksOptions {
  enabled: boolean
  config?: OfflineMocksConfig
  apiPath?: string
  workerUrl?: string
  configUrl?: string
  scope?: string
}

export interface OfflineMocksConfig {
  routes: readonly OfflineMockRoute[]
}

export type OfflineMockMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE' | 'OPTIONS' | 'PATCH'

export interface OfflineMockRoute {
  method: OfflineMockMethod
  url: string
  mock: string | object
  status?: number
}

const DEFAULT_API_PATH = '/api'
const DEFAULT_WORKER_URL = '/offline-service-worker.js'
const DEFAULT_CONFIG_URL = '/mocks/service-worker.config.json'
const USER_MESSAGE_PREFIX = 'ngMock: '

export function provideOfflineMocks(options: OfflineMocksOptions): EnvironmentProviders {
  const apiPath = normalizeApiPath(options.apiPath ?? DEFAULT_API_PATH)
  const workerUrl = options.workerUrl ?? DEFAULT_WORKER_URL
  const configUrl = options.configUrl ?? DEFAULT_CONFIG_URL
  const scope = options.scope ?? '/'

  return provideAppInitializer(() => {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) {
      return
    }

    if (!('serviceWorker' in navigator)) {
      if (options.enabled) {
        console.error(createUserError('Offline mocks require browser support for service workers.'))
      }

      return
    }

    const setup = configureServiceWorker(
      options.enabled,
      apiPath,
      workerUrl,
      configUrl,
      scope,
      options.config,
    )
    if (options.config) {
      return setup.catch((error: unknown) => {
        const userError = prefixError(error)
        console.error(`${USER_MESSAGE_PREFIX}Unable to configure the offline mock service worker.`, userError)
        throw userError
      })
    }

    void setup.catch((error: unknown) => {
      console.error(`${USER_MESSAGE_PREFIX}Unable to configure the offline mock service worker.`, prefixError(error))
    })
    return undefined
  })
}

function normalizeApiPath(apiPath: string): string {
  if (
    !apiPath.startsWith('/') ||
    apiPath.startsWith('//') ||
    apiPath.includes('?') ||
    apiPath.includes('#') ||
    apiPath.includes('\\')
  ) {
    throw createUserError('apiPath must be an absolute URL path without a query or fragment.')
  }

  const parsedPath = new URL(apiPath, 'https://offline-mocks.invalid')
  const normalizedPath = parsedPath.pathname.replace(/\/+$/, '')

  if (parsedPath.origin !== 'https://offline-mocks.invalid' || !normalizedPath) {
    throw createUserError('apiPath must be an absolute URL path other than /.')
  }

  return normalizedPath
}

async function configureServiceWorker(
  enabled: boolean,
  apiPath: string,
  workerUrl: string,
  configUrl: string,
  scope: string,
  config?: OfflineMocksConfig,
): Promise<void> {
  const workerPath = new URL(workerUrl, location.origin).pathname
  const scopeUrl = new URL(scope, document.baseURI).href
  const registrations = await navigator.serviceWorker.getRegistrations()
  const registration = registrations.find((candidate) =>
    candidate.scope === scopeUrl &&
    [candidate.active, candidate.waiting, candidate.installing]
      .filter((worker) => worker !== null)
      .some((worker) => new URL(worker.scriptURL).pathname === workerPath),
  )

  if (!enabled) {
    await registration?.unregister()
    return
  }

  const scriptUrl = new URL(workerUrl, location.origin)
  scriptUrl.searchParams.set('config', configUrl)
  scriptUrl.searchParams.set('apiPath', apiPath)
  scriptUrl.searchParams.set('configSource', config ? 'provider' : 'url')
  const updatedRegistration = await navigator.serviceWorker.register(scriptUrl, { scope })

  if (config) {
    const worker = await waitForActiveWorker(updatedRegistration)
    await sendConfigToWorker(worker, config)
  }
}

function waitForActiveWorker(registration: ServiceWorkerRegistration): Promise<ServiceWorker> {
  const worker = registration.installing ?? registration.waiting ?? registration.active
  if (!worker) {
    return Promise.reject(createUserError('The offline mock service worker did not start.'))
  }

  if (worker.state === 'activated') {
    return Promise.resolve(worker)
  }

  return new Promise((resolve, reject) => {
    const onStateChange = () => {
      if (worker.state === 'activated') {
        worker.removeEventListener('statechange', onStateChange)
        resolve(worker)
      } else if (worker.state === 'redundant') {
        worker.removeEventListener('statechange', onStateChange)
        reject(createUserError('The offline mock service worker failed to activate.'))
      }
    }

    worker.addEventListener('statechange', onStateChange)
    onStateChange()
  })
}

function sendConfigToWorker(worker: ServiceWorker, config: OfflineMocksConfig): Promise<void> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel()
    const timeout = setTimeout(() => {
      finish(createUserError('Timed out while sending the offline mock config to the service worker.'))
    }, 15000)

    const finish = (error?: Error) => {
      clearTimeout(timeout)
      channel.port1.close()
      if (error) {
        reject(error)
      } else {
        resolve()
      }
    }

    channel.port1.onmessage = (event: MessageEvent<{ success: boolean; error?: string }>) => {
      if (event.data.success) {
        finish()
      } else {
        finish(createUserError(event.data.error ?? 'The service worker rejected the offline mock config.'))
      }
    }
    channel.port1.onmessageerror = () => {
      finish(createUserError('Unable to read the offline mock config response from the service worker.'))
    }

    try {
      worker.postMessage({ type: 'offline-mocks:configure', config }, [channel.port2])
    } catch (error) {
      finish(prefixError(error))
    }
  })
}

function createUserError(message: string): Error {
  return new Error(
    message.startsWith(USER_MESSAGE_PREFIX) ? message : `${USER_MESSAGE_PREFIX}${message}`,
  )
}

function prefixError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error)
  return message.startsWith(USER_MESSAGE_PREFIX) ? new Error(message) : createUserError(message)
}
