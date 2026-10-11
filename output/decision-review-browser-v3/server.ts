import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createDecisionReviewCashFixture } from '../../test/support/decision-review-cash'
import { createDecisionReviewViewRoute } from '../../src/infrastructure/http/routes/enterprise-decision-review-view-api'
import { USER_ID } from '../../test/support/platform-db'

const origin = 'http://127.0.0.1:3197'
const assets = resolve('docs/operations/enterprise-decision-workflow/implementation-20261010/native/decision-review-browser-v3')
const fixture = await createDecisionReviewCashFixture()
const route = createDecisionReviewViewRoute(fixture.deps)
const bootstrap = { scope: fixture.bootstrap.scope, caseId: fixture.reviewCase.decisionCase.id, evaluationRunId: fixture.reviewEvaluation.id, fingerprint: fixture.reviewEvaluation.document.fingerprint }
const params = { organizationId: bootstrap.scope.organizationId, caseId: bootstrap.caseId }
const apiPath = `/api/organizations/${params.organizationId}/enterprise/views/decision-cases/${params.caseId}/review`
const requests: unknown[] = []
const counts = async () => (await fixture.f.database.client.query('select (select count(*)::int from enterprise_workflow_revisions) workflow,(select count(*)::int from audit_events) audits,(select count(*)::int from observation_revisions) observations')).rows[0]
const before = await counts()
let stopping = false
const server = createServer(async (req, res) => {
  const json = (body: unknown, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)) }
  try {
    if (!['127.0.0.1:3197', 'localhost:3197'].includes(req.headers.host ?? '')) return json({ code: 'HOST_REJECTED' }, 403)
    if (req.method === 'POST' && req.headers.origin !== origin) return json({ code: 'ORIGIN_REJECTED' }, 403)
    const url = new URL(req.url ?? '/', origin)
    if (url.pathname === '/__fixture/bootstrap') return json(bootstrap)
    if (url.pathname === '/__fixture/stop' && req.method === 'POST') { json({ stopped: true }); void stop(); return }
    if (url.pathname === '/__fixture/revoke' && req.method === 'POST') {
      await fixture.f.database.client.query("update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2", [bootstrap.scope.organizationId, USER_ID])
      requests.push({ fixture: 'membership_revoked' }); return json({ revoked: true })
    }
    if (url.pathname === apiPath && req.method === 'GET') {
      const headers = new Headers()
      for (const [key, value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(key, value)
      const response = await route(new Request(url, { headers }), { params: Promise.resolve(params) })
      const body = await response.text()
      requests.push({ path: url.pathname, query: url.search, status: response.status, response: JSON.parse(body) })
      res.writeHead(response.status, Object.fromEntries(response.headers)); res.end(body); return
    }
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (!['index.html', 'entry.js', 'entry.css', 'font.woff2'].includes(file)) return json({ code: 'NOT_FOUND' }, 404)
    res.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'font/woff2' })
    res.end(await readFile(resolve(assets, file)))
  } catch (error) { console.error(error instanceof Error ? error.name : 'fixture_error'); json({ code: 'FIXTURE_ERROR' }, 500) }
})
async function stop() {
  if (stopping) return
  stopping = true
  await new Promise<void>((done) => server.close(() => done()))
  const after = await counts()
  await writeFile(resolve(assets, 'server-final.json'), JSON.stringify({ before, after, requests, pid: process.pid }, null, 2))
  await fixture.close()
  assert.deepEqual(after, before, '조회가 자료를 변경했습니다.')
  console.log('STOPPED'); process.exit(0)
}
await new Promise<void>((done, reject) => { server.once('error', reject); server.listen(3197, '127.0.0.1', done) })
await writeFile(resolve(assets, 'server-proof.json'), JSON.stringify({ ...bootstrap, before, pid: process.pid, origin }, null, 2))
console.log(`READY ${origin} PID ${process.pid}`)
process.on('SIGINT', () => void stop())
process.on('SIGTERM', () => void stop())
