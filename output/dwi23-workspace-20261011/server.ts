import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createDecisionWorkspaceBrowserFixture } from '../../test/support/decision-workspace-browser-fixture'

const fixture = await createDecisionWorkspaceBrowserFixture()
const sessionToken = randomUUID(), origin = 'http://localhost:3197'
const assets = resolve('docs/operations/enterprise-decision-workflow/implementation-20261010/native/dwi23-browser')
const counts = async () => Object.fromEntries(await Promise.all(['enterprise_decision_evaluations', 'tca_evaluations', 'audit_events'].map(async table => [table, (await fixture.f.database.client.query(`select count(*)::int n from ${table}`)).rows[0]!.n])))
const server = createServer(async (req, res) => {
  const json = (value: unknown, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)) }
  try {
    if (!['localhost:3197', '127.0.0.1:3197'].includes(req.headers.host ?? '')) return json({ code: 'HOST_FORBIDDEN' }, 403)
    const url = new URL(req.url ?? '/', origin)
    if (url.pathname === '/__fixture/bootstrap') return json({ ...fixture.bootstrap, sessionToken })
    if (url.pathname === '/__fixture/stats') return json(await counts())
    if (!url.pathname.startsWith('/api/')) {
      const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
      if (!['index.html', 'entry.js', 'entry.css', 'font.woff2'].includes(file)) return json({ code: 'NOT_FOUND' }, 404)
      const bytes = await readFile(resolve(assets, file))
      res.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'font/woff2', 'Cache-Control': 'no-store' }); res.end(bytes); return
    }
    if (req.headers.authorization !== `Bearer ${sessionToken}`) return json({ code: 'UNAUTHENTICATED' }, 401)
    const root = `/api/organizations/${fixture.bootstrap.scope.organizationId}/enterprise`
    let route, params: Record<string, string> = { organizationId: fixture.bootstrap.scope.organizationId, caseId: fixture.bootstrap.caseId }
    const base = `${root}/decision-cases/${fixture.bootstrap.caseId}`, view = `${root}/views/decision-cases/${fixture.bootstrap.caseId}`
    if (url.pathname === base && req.method === 'GET') route = fixture.caseRoutes.caseRead
    else if (url.pathname === `${base}/evaluations/workflow/automatic` && req.method === 'POST') route = fixture.autoRoutes.decisionWorkflowAutomaticFreeze
    else if (url.pathname === view && req.method === 'GET') route = fixture.workspaceRoutes.decisionWorkspaceRead
    else if (url.pathname === `${view}/graphs/G03/details` || url.pathname === `${view}/graphs/G04/details`) { route = fixture.workspaceRoutes.decisionGraphDetailRead; params = { ...params, graphId: url.pathname.includes('/G03/') ? 'G03' : 'G04' } }
    if (!route) return json({ code: 'NOT_FOUND' }, 404)
    const chunks = []; for await (const chunk of req) chunks.push(chunk)
    const headers = new Headers(); for (const [key, value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(key, value)
    const body = Buffer.concat(chunks).toString('utf8')
    const response = await route(new Request(url, { method: req.method, headers, ...(body ? { body } : {}) }), { params: Promise.resolve(params) })
    res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(await response.text())
  } catch (error) { console.error(error instanceof Error ? error.name : 'fixture_error'); json({ code: 'FIXTURE_ERROR' }, 500) }
})
await new Promise<void>((done, reject) => { server.once('error', reject); server.listen(3197, '127.0.0.1', done) })
await writeFile(resolve(assets, 'server-proof.json'), JSON.stringify({ pid: process.pid, origin, bootstrap: fixture.bootstrap, before: await counts(), source: 'actual isolated PGlite and HTTP factories; React component harness, not Next runtime' }, null, 2))
console.log(`READY ${origin} PID ${process.pid}`)
const stop = async () => { await new Promise<void>(done => server.close(() => done())); await fixture.close(); console.log('STOPPED'); process.exit(0) }
process.stdin.on('data', () => void stop()); process.on('SIGINT', () => void stop()); process.on('SIGTERM', () => void stop())
