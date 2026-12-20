import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

const workerScript = readFileSync(
  'projects/angular-mocks-service-worker/src/assets/offline-service-worker.js',
  'utf8',
)

type WorkerListener = (event: {
  request?: Request
  respondWith?: (response: Promise<Response>) => void
  waitUntil?: (promise: Promise<unknown>) => void
  data?: unknown
  ports?: MessagePort[]
}) => void

describe('offline service worker', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns 404 for an unknown API route and passes unrelated requests through', async () => {
    const fallback = new Response('network response')
    const fetchMock = vi.fn().mockResolvedValueOnce(configResponse({ routes: [] })).mockResolvedValue(fallback)
    const worker = createWorker(fetchMock)

    const apiResponse = await dispatchFetch(worker.listeners, new Request('https://app.test/api/missing'))
    const otherResponse = await dispatchFetch(worker.listeners, new Request('https://app.test/page'))

    expect(apiResponse.status).toBe(404)
    expect(await apiResponse.json()).toEqual({
      error: 'ngMock: No offline mock configured for /api/missing',
    })
    expect(otherResponse).toBe(fallback)
    expect(fetchMock).toHaveBeenCalledWith(expect.any(Request))
  })

  it('surfaces fixture load failures with an actionable error', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(configResponse({
        routes: [{ method: 'GET', url: '/api/user', mock: '/mocks/user.json' }],
      }))
      .mockResolvedValueOnce(new Response('missing', { status: 500 }))
    const worker = createWorker(fetchMock)

    await expect(dispatchFetch(
      worker.listeners,
      new Request('https://app.test/api/user'),
    )).rejects.toThrow('ngMock: Unable to load mock /mocks/user.json: 500')
  })

  it.each([204, 205, 304])('returns a bodyless inline response for status %s', async (status) => {
    const worker = createWorker(vi.fn().mockResolvedValueOnce(configResponse({
      routes: [{ method: 'GET', url: '/api/empty', mock: {}, status }],
    })))

    const response = await dispatchFetch(
      worker.listeners,
      new Request('https://app.test/api/empty'),
    )

    expect(response.status).toBe(status)
    expect(await response.text()).toBe('')
  })

  it.each([204, 205, 304])('returns a bodyless fixture response for status %s', async (status) => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(configResponse({
        routes: [{ method: 'GET', url: '/api/empty', mock: '/mocks/empty.json', status }],
      }))
      .mockResolvedValueOnce(new Response('fixture body'))
    const worker = createWorker(fetchMock)

    const response = await dispatchFetch(
      worker.listeners,
      new Request('https://app.test/api/empty'),
    )

    expect(response.status).toBe(status)
    expect(await response.text()).toBe('')
  })

  it('accepts config sent by the application and uses it for subsequent requests', async () => {
    const fetchMock = vi.fn()
    const worker = createWorker(fetchMock, 'provider')
    let configuration: Promise<unknown> | undefined
    const replyPort = { postMessage: vi.fn() }
    worker.listeners['message']({
      data: {
        type: 'offline-mocks:configure',
        config: { routes: [{ method: 'GET', url: '/api/ready', mock: { ready: true } }] },
      },
      ports: [replyPort as unknown as MessagePort],
      waitUntil: (promise) => { configuration = promise },
    })
    await configuration

    const response = await dispatchFetch(
      worker.listeners,
      new Request('https://app.test/api/ready'),
    )

    expect(replyPort.postMessage).toHaveBeenCalledWith({ success: true })
    expect(await response.json()).toEqual({ ready: true })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

function createWorker(
  fetchMock: typeof fetch,
  configSource = 'url',
): { listeners: Record<string, WorkerListener> } {
  const listeners: Record<string, WorkerListener> = {}
  const cachedResponses = new Map<string, Response>()
  const cache = {
    match: vi.fn(async (key: string) => cachedResponses.get(key)?.clone()),
    put: vi.fn(async (key: string, response: Response) => {
      cachedResponses.set(key, response.clone())
    }),
  }
  const cacheNames = new Map<string, typeof cache>()
  const scope = 'https://app.test/'
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('caches', {
    open: vi.fn(async (name: string) => {
      if (!cacheNames.has(name)) cacheNames.set(name, cache)
      return cache
    }),
    keys: vi.fn(async () => [...cacheNames.keys()]),
    delete: vi.fn(async () => true),
  })
  vi.stubGlobal('self', {
    registration: { scope },
    location: {
      href: `https://app.test/offline-service-worker.js?config=%2Fmocks%2Fconfig.json&apiPath=%2Fapi&configSource=${configSource}`,
      origin: 'https://app.test',
    },
    clients: { claim: vi.fn() },
    addEventListener: (type: string, listener: WorkerListener) => { listeners[type] = listener },
    skipWaiting: vi.fn(),
  })

  new Function(workerScript)()
  return { listeners }
}

async function dispatchFetch(
  listeners: Record<string, WorkerListener>,
  request: Request,
): Promise<Response> {
  let response: Promise<Response> | undefined
  listeners['fetch']({
    request,
    respondWith: (value) => { response = value },
  })
  if (!response) throw new Error('The worker did not handle the request.')
  return response
}

function configResponse(config: unknown): Response {
  return new Response(JSON.stringify(config), {
    headers: { 'Content-Type': 'application/json' },
  })
}
