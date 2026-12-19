const apiUrl = process.env.OFFLINE_MOCKS_API_URL
const apiPath = process.env.OFFLINE_MOCKS_API_PATH ?? '/api'

function getApiTarget(value) {
  if (!value) {
    return undefined
  }

  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('OFFLINE_MOCKS_API_URL must be an absolute HTTP or HTTPS origin.')
  }

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('OFFLINE_MOCKS_API_URL must be an absolute HTTP or HTTPS origin without a path.')
  }

  return url.origin
}

function getApiPath(value) {
  if (
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('?') ||
    value.includes('#') ||
    value.includes('\\')
  ) {
    throw new Error('OFFLINE_MOCKS_API_PATH must be an absolute URL path without a query or fragment.')
  }

  const parsedPath = new URL(value, 'https://offline-mocks.invalid')
  const normalizedPath = parsedPath.pathname.replace(/\/+$/, '')

  if (parsedPath.origin !== 'https://offline-mocks.invalid' || !normalizedPath) {
    throw new Error('OFFLINE_MOCKS_API_PATH must be an absolute URL path other than /.')
  }

  return normalizedPath
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const target = getApiTarget(apiUrl)
const apiPathPattern = `^${escapeRegExp(getApiPath(apiPath))}(?:/|$)`

module.exports = {
  [apiPathPattern]: target
    ? {
        target,
        changeOrigin: true,
      }
    : {
        bypass: () => false,
      },
}
