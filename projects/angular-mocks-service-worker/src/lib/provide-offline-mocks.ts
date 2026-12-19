import { isPlatformBrowser } from '@angular/common'
import {
  EnvironmentProviders,
  inject,
  PLATFORM_ID,
  provideAppInitializer,
} from '@angular/core'

export interface OfflineMocksOptions {
  enabled: boolean
  workerUrl?: string
  configUrl?: string
  scope?: string
}

const DEFAULT_WORKER_URL = '/offline-service-worker.js'
const DEFAULT_CONFIG_URL = '/mocks/service-worker.config.json'

export function provideOfflineMocks(options: OfflineMocksOptions): EnvironmentProviders {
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

    void configureServiceWorker(options.enabled, workerUrl, configUrl, scope).catch((error: unknown) => {
      console.error('Unable to configure the offline mock service worker.', error)
    })
  })
}

async function configureServiceWorker(
  enabled: boolean,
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
  await navigator.serviceWorker.register(scriptUrl, { scope })
}
