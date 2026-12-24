import { createFileRoute } from '@tanstack/react-router'

const PREFIX = '/api/public/attendance'
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, Accept, Origin',
  'Access-Control-Max-Age': '86400',
} as const

async function proxy({ request }: { request: Request }) {
  const configuredBase = (
    process.env.BASE_URL ||
    process.env.API_URL ||
    'http://117-247-199-38.sslip.io:8081'
  ).replace(/\/+$/, '')
  const base = configuredBase.replace(
    /^http:\/\/117\.247\.199\.38(?=[:/]|$)/,
    'http://117-247-199-38.sslip.io',
  )
  const token =
    process.env.API_AUTH_TOKEN ||
    process.env.API_TOKEN

  if (!token) {
    return new Response(JSON.stringify({ error: 'Attendance API is not configured' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    })
  }

  const incoming = new URL(request.url)
  let path = incoming.pathname.slice(PREFIX.length) || '/'
  
  // Django REST endpoints require a trailing slash before query parameters to avoid 301 redirects
  if (!path.endsWith('/') && !path.includes('.')) {
    path += '/'
  }
  
  const target = `${base}${path}${incoming.search}`

  const init: RequestInit = {
    method: request.method,
    headers: {
      'Authorization': `Token ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    },
    redirect: 'manual',
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = await request.text()
  }

  try {
    let upstream = await fetch(target, init)
    
    // If upstream returns 301/302 redirect, follow it manually while retaining the Authorization header
    if (upstream.status === 301 || upstream.status === 302) {
      const redirectLocation = upstream.headers.get('location')
      if (redirectLocation) {
        const redirectUrl = redirectLocation.startsWith('http')
          ? redirectLocation
          : `${base}${redirectLocation}`
        upstream = await fetch(redirectUrl, {
          ...init,
          redirect: 'follow',
        })
      }
    }

    const body = await upstream.text()
    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/json',
        ...CORS_HEADERS,
      },
    })
  } catch (e) {
    return new Response(
      JSON.stringify({ error: `Attendance API unreachable: ${(e as Error).message}` }),
      { status: 502, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } },
    )
  }
}

export const Route = createFileRoute('/api/public/attendance/$')({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS_HEADERS }),
      GET: proxy,
      POST: proxy,
      PUT: proxy,
      PATCH: proxy,
      DELETE: proxy,
    },
  },
})
