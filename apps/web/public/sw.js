const CACHE_NAME = 'coreward-atlas-v2'
const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

function shouldHandleRequest(request) {
  if (request.method !== 'GET') return false

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return false

  if (url.pathname.startsWith('/functions/v1/')) return false
  if (url.pathname.startsWith('/rest/v1/')) return false
  if (url.pathname.startsWith('/auth/v1/')) return false

  return true
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (!shouldHandleRequest(request)) return

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached

      return fetch(request)
        .then((response) => {
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response
          }

          const clone = response.clone()
          void caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
          return response
        })
        .catch(async () => {
          if (request.mode === 'navigate') {
            const fallback = await caches.match('/index.html')
            if (fallback) return fallback
          }
          throw new Error('Network unavailable and no cache fallback.')
        })
    }),
  )
})
