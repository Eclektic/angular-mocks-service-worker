import { isPlatformBrowser } from '@angular/common'
import {
  EnvironmentProviders,
  inject,
  PLATFORM_ID,
  provideAppInitializer,
} from '@angular/core'

export interface OfflineMocksOptions {
  enabled: boolean
  apiPath?: string
  workerUrl?: string
  configUrl?: string
  scope?: string
}

const DEFAULT_API_PATH = '/api'
const DEFAULT_WORKER_URL = '/offline-service-worker.js'
const DEFAULT_CONFIG_URL = '/mocks/service-worker.config.json'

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
        console.error(new Error('Offline mocks require browser support for service workers.'))
      }

      return
    }

    void configureServiceWorker(options.enabled, apiPath, workerUrl, configUrl, scope).catch(
      (error: unknown) => {
        console.error('Unable to configure the offline mock service worker.', error)
      },
    )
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
    throw new Error('apiPath must be an absolute URL path without a query or fragment.')
  }

  const parsedPath = new URL(apiPath, 'https://offline-mocks.invalid')
  const normalizedPath = parsedPath.pathname.replace(/\/+$/, '')

  if (parsedPath.origin !== 'https://offline-mocks.invalid' || !normalizedPath) {
    throw new Error('apiPath must be an absolute URL path other than /.')
  }

  return normalizedPath
}

async function configureServiceWorker(
  enabled: boolean,
  apiPath: string,
  workerUrl: string,
  configUrl: string,
  scope: string,
): Promise<void> {
  const workerPath = new URL(workerUrl, location.origin).pathname
  const registrations = await navigator.serviceWorker.getRegistrations()
  const registration = registrations.find((candidate) =>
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
  await navigator.serviceWorker.register(scriptUrl, { scope })
}
