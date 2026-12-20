import { ApplicationInitStatus, PLATFORM_ID } from '@angular/core'
import { TestBed } from '@angular/core/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { provideOfflineMocks, type OfflineMocksConfig } from './provide-offline-mocks'

const originalServiceWorkerDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker')

describe('provideOfflineMocks', () => {
  afterEach(() => {
    TestBed.resetTestingModule()
    if (originalServiceWorkerDescriptor) {
      Object.defineProperty(navigator, 'serviceWorker', originalServiceWorkerDescriptor)
    } else {
      Reflect.deleteProperty(navigator, 'serviceWorker')
    }
    vi.restoreAllMocks()
  })

  it('registers the worker with its scope and synchronizes the inline config', async () => {
    const config = {
      routes: [{ method: 'GET', url: '/api/users', mock: { id: 1 } }],
    } satisfies OfflineMocksConfig
    let responsePort: { onmessage: ((event: MessageEvent) => void) | null } | undefined
    const worker = {
      scriptURL: `${location.origin}/offline-service-worker.js`,
      state: 'activated',
      postMessage: vi.fn(() => {
        queueMicrotask(() => responsePort?.onmessage?.({ data: { success: true } } as MessageEvent))
      }),
    } as unknown as ServiceWorker
    const registration = {
      scope: `${location.origin}/app/`,
      active: worker,
      waiting: null,
      installing: null,
    } as unknown as ServiceWorkerRegistration
    const register = vi.fn().mockResolvedValue(registration)
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistrations: vi.fn().mockResolvedValue([]),
        register,
      },
    })
    vi.stubGlobal(
      'MessageChannel',
      class {
        port1 = { onmessage: null as ((event: MessageEvent) => void) | null, close: vi.fn() }
        port2 = {} as MessagePort

        constructor() {
          responsePort = this.port1
        }
      },
    )

    await initialize({
      enabled: true,
      apiPath: '/bff/api/',
      workerUrl: '/custom-worker.js',
      configUrl: '/custom-config.json',
      scope: '/app/',
      config,
    })

    expect(register).toHaveBeenCalledOnce()
    const [scriptUrl, options] = register.mock.calls[0] as [URL, RegistrationOptions]
    expect(scriptUrl.pathname).toBe('/custom-worker.js')
    expect(scriptUrl.searchParams.get('apiPath')).toBe('/bff/api')
    expect(scriptUrl.searchParams.get('config')).toBe('/custom-config.json')
    expect(scriptUrl.searchParams.get('configSource')).toBe('provider')
    expect(options).toEqual({ scope: '/app/' })
    expect(worker.postMessage).toHaveBeenCalledWith(
      { type: 'offline-mocks:configure', config },
      [expect.anything()],
    )
    expect(responsePort).toBeDefined()
  })

  it('unregisters only the matching worker when disabled', async () => {
    const registration = {
      scope: `${location.origin}/`,
      active: { scriptURL: `${location.origin}/offline-service-worker.js` },
      waiting: null,
      installing: null,
      unregister: vi.fn().mockResolvedValue(true),
    } as unknown as ServiceWorkerRegistration
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistrations: vi.fn().mockResolvedValue([registration]) },
    })

    await initialize({ enabled: false })

    await vi.waitFor(() => expect(registration.unregister).toHaveBeenCalledOnce())
  })

  it('rejects invalid API paths', () => {
    expect(() => provideOfflineMocks({ enabled: true, apiPath: '/' })).toThrow(
      'apiPath must be an absolute URL path other than /.',
    )
    expect(() => provideOfflineMocks({ enabled: true, apiPath: '/api?version=1' })).toThrow(
      'apiPath must be an absolute URL path without a query or fragment.',
    )
  })
})

async function initialize(options: Parameters<typeof provideOfflineMocks>[0]): Promise<void> {
  TestBed.configureTestingModule({
    providers: [{ provide: PLATFORM_ID, useValue: 'browser' }, provideOfflineMocks(options)],
  })
  const status = TestBed.inject(ApplicationInitStatus)
  await status.donePromise
}
