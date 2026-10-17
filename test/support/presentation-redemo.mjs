import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const ids = process.argv.slice(2)
assert.equal(ids.length, 2)
const proof = {
  sessions: [],
  scope: [],
  note: '새 자료판 생성 코드는 같은 build07입니다. 후속 화면 수정을 포함한 전체 source09 재시연으로 주장하지 않습니다.',
}
for (const id of ids) {
  assert.match(id, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
  const d = JSON.parse(
    await readFile(resolve('.data/enterprise-test-runs', id, 'presentation-runtime.json'), 'utf8'),
  )
  const get = async (path) => {
    const r = await fetch(new URL(path, d.origin), {
      headers: { Origin: d.origin, Authorization: 'Bearer synthetic-session' },
      signal: AbortSignal.timeout(120000),
      redirect: 'error',
    })
    assert.equal(r.status, 200)
    return r.json()
  }
  const before = await get('/__presentation/status?deep=1')
  const query = new URLSearchParams({
    organizationId: d.bootstrap.organizationId,
    dataMode: 'demo',
    presentationSession: d.sessionId,
    dataset: d.datasetVersion,
  })
  const detail = await get('/api/enterprise/presentation?' + query + '&case=CS-B01')
  const path = new URL(detail.editing.requests.find((r) => r.key === 'model').path, d.origin)
  path.searchParams.delete('revisionId')
  const current = await get(path.pathname + path.search),
    original = detail.sections.find((s) => s.key === 'model').value
  const after = await get('/__presentation/status?deep=1')
  assert.deepEqual(before.deepCounts, after.deepCounts)
  proof.sessions.push({
    runId: id,
    sessionId: d.sessionId,
    organizationId: d.bootstrap.organizationId,
    origin: d.origin,
    serviceId: detail.editing.serviceId,
    modelId: current.identity.id,
    currentRevision: current.revision.id,
    currentFraction: current.revision.assisted.acceptedFraction,
    originalRevision: original.revision.id,
    originalFraction: original.revision.assisted.acceptedFraction,
    deepBefore: before.deepCounts,
    deepAfter: after.deepCounts,
  })
}
const [a, b] = proof.sessions
assert.notEqual(a.organizationId, b.organizationId)
assert.notEqual(a.sessionId, b.sessionId)
assert.notEqual(a.serviceId, b.serviceId)
assert.notEqual(a.modelId, b.modelId)
assert.equal(a.currentFraction, '0.648')
assert.equal(b.currentFraction, '0.7')
assert.equal(a.originalFraction, '0.7')
assert.equal(b.originalFraction, '0.7')
for (const [own, other] of [
  [a, b],
  [b, a],
]) {
  const q = new URLSearchParams({
    organizationId: own.organizationId,
    dataMode: 'demo',
    presentationSession: other.sessionId,
    dataset: 'enterprise-presentation/2026-10-v1',
    case: 'CS-B01',
  })
  const r = await fetch(own.origin + '/api/enterprise/presentation?' + q, {
    headers: { Origin: own.origin, Authorization: 'Bearer synthetic-session' },
    redirect: 'error',
  })
  assert.equal(r.status, 404)
  proof.scope.push({ origin: own.origin, foreignSession: other.sessionId, status: r.status })
}
const output = resolve(
  'docs/operations/customer-presentation-scenarios/verification-20261016',
  'redemo-' + randomUUID() + '.json',
)
await writeFile(output, JSON.stringify(proof, null, 2) + '\n', { flag: 'wx' })
console.log(
  'REDEMO',
  JSON.stringify({
    output,
    sessions: proof.sessions.map(({ deepBefore, deepAfter, ...r }) => r),
    scope: proof.scope,
  }),
)
