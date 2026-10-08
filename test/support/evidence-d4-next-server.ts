import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migratePglite } from '@/infrastructure/db/migrate'
import type { TestDatabase } from './db'
import type { MutationSpec } from './enterprise-evidence-mutation-full-oracle'

export const d4NextRoot = resolve('.data/evidence-d4-reverify/next')
export const d4NextOrigin = 'http://localhost:3181'
export const d4NextBearer = 'Bearer synthetic-d4-next-actor'
const bridgeKey = Symbol.for('enterprise.evidence.d4.next.synthetic.route')
const sha = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
let template: Promise<Blob> | undefined

/** 실제 migration을 보존하고 이 시험 전용 disk만 사용한다. */
export async function createD4NextDatabase(): Promise<TestDatabase> {
  template ??= (async () => {
    const directory = resolve(d4NextRoot, 'database-template', randomUUID())
    await mkdir(directory, { recursive: true })
    const client = new PGlite(directory)
    await client.waitReady
    await migratePglite(drizzle({ client }))
    const archive = await client.dumpDataDir()
    await client.close()
    return archive
  })()
  const directory = resolve(d4NextRoot, 'database-cases', randomUUID())
  await mkdir(directory, { recursive: true })
  const client = new PGlite(directory, { loadDataDir: await template })
  await client.waitReady
  return { client, db: drizzle({ client }), close: () => client.close() }
}

type Dispatch = (request: Request) => Promise<Response>
type BridgeGlobal = typeof globalThis & { [bridgeKey]?: Dispatch }
export interface D4NextJournalEntry {
  sequence: number
  method: string
  pathname: string
  key: string | null
  status: number
  requestHash: string
  responseHash: string
  startedAt: string
  completedAt: string
  inFlightAtStart: number
  adapterBarrier: string | null
  responseHeaders: Record<string, string>
}

/** 소유 custom server는 모든 요청을 실제 Next App Router로 전달한다. */
export async function createD4NextServer() {
  const project = resolve(d4NextRoot, 'app')
  const routeDirectory = resolve(project, 'app', '[...fixture]')
  await mkdir(routeDirectory, { recursive: true })
  await writeFile(
    resolve(project, 'package.json'),
    JSON.stringify({ name: 'synthetic-evidence-d4-next', private: true }),
  )
  await writeFile(
    resolve(project, 'app', 'layout.js'),
    'export default function Layout({children}) { return <html><body>{children}</body></html> }\n',
  )
  await writeFile(
    resolve(project, 'app', 'page.js'),
    'export default function Page() { return <main>Synthetic evidence TCP fixture</main> }\n',
  )
  await writeFile(
    resolve(routeDirectory, 'route.js'),
    [
      "export const runtime = 'nodejs'",
      "export const dynamic = 'force-dynamic'",
      'async function dispatch(request) {',
      "  const bridge = globalThis[Symbol.for('enterprise.evidence.d4.next.synthetic.route')]",
      "  if (!bridge) return Response.json({code:'SYNTHETIC_BRIDGE_UNAVAILABLE'}, {status:503})",
      '  return bridge(request)',
      '}',
      'export const GET = dispatch',
      'export const POST = dispatch',
      '',
    ].join('\n'),
  )
  await writeFile(resolve(project, 'next.config.mjs'), "export default { distDir: '.next' }\n")
  const require = createRequire(import.meta.url)
  const next = require('next') as typeof import('next').default
  const nextVersion = (require('next/package.json') as { version: string }).version
  const guidePaths = [
    'node_modules/next/dist/docs/01-app/02-guides/custom-server.md',
    'node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md',
  ]
  const guideProof = await Promise.all(
    guidePaths.map(async (path) => {
      const contents = await readFile(path)
      return { path, bytes: contents.byteLength, sha256: sha(contents) }
    }),
  )
  let selected: MutationSpec | undefined
  let overlap:
    { label: string; arrivals: number; promise: Promise<void>; release: () => void } | undefined
  let inFlight = 0
  let peakInFlight = 0
  const journal: D4NextJournalEntry[] = []
  const runtime = globalThis as BridgeGlobal
  if (runtime[bridgeKey]) throw new Error('이미 실행 중인 소유 Next fixture가 있다')
  runtime[bridgeKey] = async (request) => {
    const startedAt = new Date().toISOString()
    const sequence = journal.length + inFlight + 1
    const pathname = new URL(request.url).pathname
    if (request.headers.get('authorization') !== d4NextBearer)
      return Response.json({ code: 'UNAUTHENTICATED' }, { status: 401 })
    if (pathname === '/__fixture/ready')
      return Response.json({
        framework: 'Next App Router',
        nextVersion,
        port: 3181,
        requestOrigin: new URL(request.url).origin,
        requestHost: request.headers.get('host'),
      })
    const spec = selected
    if (request.method !== 'POST' || !spec || pathname !== spec.path)
      return Response.json({ code: 'SYNTHETIC_ROUTE_NOT_SELECTED' }, { status: 404 })
    inFlight++
    peakInFlight = Math.max(peakInFlight, inFlight)
    const inFlightAtStart = inFlight
    const barrier = overlap
    try {
      if (barrier) {
        barrier.arrivals++
        if (barrier.arrivals === 2) {
          overlap = undefined
          barrier.release()
        }
        await barrier.promise
      }
      const text = await request.clone().text()
      const response = await spec.handler(request, { params: Promise.resolve(spec.params) })
      const bytes = new Uint8Array(await response.clone().arrayBuffer())
      journal.push({
        sequence,
        method: request.method,
        pathname,
        key: request.headers.get('idempotency-key'),
        status: response.status,
        requestHash: sha(text),
        responseHash: sha(bytes),
        startedAt,
        completedAt: new Date().toISOString(),
        inFlightAtStart,
        adapterBarrier: barrier?.label ?? null,
        responseHeaders: Object.fromEntries(response.headers),
      })
      return response
    } finally {
      inFlight--
    }
  }
  const server = createServer()
  server.keepAliveTimeout = 60_000
  server.headersTimeout = 65_000
  const application = next({
    dev: true,
    dir: project,
    hostname: '127.0.0.1',
    port: 3181,
    webpack: true,
    turbopack: false,
    httpServer: server,
  })
  try {
    await application.prepare()
    const handle = application.getRequestHandler()
    server.on('request', (request, response) => {
      void handle(request, response).catch((error: unknown) => {
        console.error(error)
        if (!response.headersSent) response.statusCode = 500
        response.end('SYNTHETIC_NEXT_FAILURE')
      })
    })
    await new Promise<void>((yes, no) => {
      server.once('error', no)
      server.listen(3181, '127.0.0.1', () => {
        server.off('error', no)
        yes()
      })
    })
    const receipt = {
      processId: process.pid,
      startedAt: new Date().toISOString(),
      hostname: '127.0.0.1',
      clientOrigin: d4NextOrigin,
      port: 3181,
      project,
      nextVersion,
      adapter: 'Next custom server → compiled App Router catch-all → real typed factory',
      database: 'actual migrated PGlite, dedicated synthetic disk',
      actor: 'synthetic fixture bearer only; production Clerk/AppRouter composition UNRUN',
      guideProof,
    }
    await writeFile(resolve(d4NextRoot, 'server-receipt.json'), JSON.stringify(receipt, null, 2))
    return {
      receipt,
      select: (spec: MutationSpec) => {
        selected = spec
      },
      journal,
      armOverlap(label: string) {
        if (overlap || inFlight) throw new Error('기존 TCP 요청이 끝나야 barrier를 설정한다')
        let release!: () => void
        let reject!: (error: Error) => void
        const promise = new Promise<void>((yes, no) => {
          release = yes
          reject = no
        })
        const timer = setTimeout(() => {
          overlap = undefined
          reject(new Error('두 번째 실제 TCP 요청이 barrier에 도착하지 않았다'))
        }, 10_000)
        overlap = {
          label,
          arrivals: 0,
          promise,
          release: () => {
            clearTimeout(timer)
            release()
          },
        }
      },
      async compiledRouteProof() {
        const manifestPath = resolve(project, '.next/dev/server/app-paths-manifest.json')
        const manifestBytes = await readFile(manifestPath)
        const manifest = JSON.parse(manifestBytes.toString('utf8')) as Record<string, string>
        const entry = manifest['/[...fixture]/route']
        if (!entry) throw new Error('실제 Next route manifest가 없다')
        const compiledPath = resolve(project, '.next/dev/server', entry)
        const compiled = await readFile(compiledPath)
        return {
          manifest,
          manifestSha256: sha(manifestBytes),
          compiledPath,
          compiledBytes: compiled.byteLength,
          compiledSha256: sha(compiled),
        }
      },
      peakInFlight: () => peakInFlight,
      async close() {
        selected = undefined
        overlap?.release()
        overlap = undefined
        delete runtime[bridgeKey]
        await writeFile(resolve(d4NextRoot, 'tcp-journal.json'), JSON.stringify(journal, null, 2))
        server.closeAllConnections()
        await new Promise<void>((yes, no) => {
          server.close((error) => (error ? no(error) : yes()))
        })
        await application.close()
        await writeFile(
          resolve(d4NextRoot, 'server-closed.json'),
          JSON.stringify({
            processId: process.pid,
            port: 3181,
            closedAt: new Date().toISOString(),
          }),
        )
      },
    }
  } catch (error) {
    delete runtime[bridgeKey]
    server.closeAllConnections()
    server.close()
    await application.close()
    throw error
  }
}
