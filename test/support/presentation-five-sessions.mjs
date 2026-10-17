import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const buildId = process.argv[2]
assert.match(buildId ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const base = resolve('docs/operations/customer-presentation-scenarios/verification-20261016')
const executionId = randomUUID()
const owner = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', buildId, 'build-owner.json'), 'utf8'),
)
assert.equal(owner.runtime.sessions.length, 5)
const sessions = await Promise.all(
  owner.runtime.sessions.map(async (planned) => {
    const descriptor = JSON.parse(
      await readFile(
        resolve('.data/enterprise-test-runs', planned.runId, 'presentation-runtime.json'),
        'utf8',
      ),
    )
    assert.equal(descriptor.bootstrap.organizationId, planned.organizationId)
    assert.equal(new URL(descriptor.origin).port, planned.port)
    return { ...planned, descriptor, origin: descriptor.origin, samples: [], foreign: [] }
  }),
)
assert.equal(new Set(sessions.map((s) => s.descriptor.sessionId)).size, 5)
assert.equal(new Set(sessions.map((s) => s.organizationId)).size, 5)
async function request(s, path, body, key) {
  const start = performance.now()
  const response = await fetch(new URL(path, s.origin), {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
    headers: {
      Origin: s.origin,
      Authorization: 'Bearer synthetic-session',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(key ? { 'Idempotency-Key': key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const bodyText = await response.text()
  const value = bodyText ? JSON.parse(bodyText) : null
  return { status: response.status, value, ms: performance.now() - start }
}
const hub = (s) =>
  '/api/enterprise/presentation?' +
  new URLSearchParams({
    organizationId: s.organizationId,
    dataMode: 'demo',
    presentationSession: s.descriptor.sessionId,
    dataset: s.descriptor.datasetVersion,
  })
for (const s of sessions) {
  s.before = (await request(s, '/__presentation/status?deep=1')).value
  const list = await request(s, hub(s))
  assert.equal(list.status, 200)
  assert.equal(list.value.total, 60)
  assert.equal(new Set(list.value.items.map((x) => x.key)).size, 60)
  s.items = list.value.items
}
const ids = sessions.map((s) => s.descriptor.bootstrap.serviceId)
assert.equal(new Set(ids).size, 5)
for (const [i, s] of sessions.entries()) {
  const own = await request(
    s,
    `/api/organizations/${s.organizationId}/enterprise/services/${ids[i]}?dataMode=demo`,
  )
  assert.equal(own.status, 200)
  assert.equal(own.value.service.organizationId, s.organizationId)
  assert.equal(own.value.service.id, ids[i])
  s.own = { status: own.status, service: own.value.service }
}
await writeFile(
  resolve(base, `five-sessions-${executionId}-before.json`),
  JSON.stringify(
    { buildId, sourceTreeHash: owner.sourceTreeHash, complete: false, sessions },
    null,
    2,
  ),
  { flag: 'wx' },
)
// 실제 프로세스 5개에 동시에 요청하고 30회분 응답을 모두 보존합니다.
for (let round = 0; round < 30; round++) {
  await Promise.all(
    sessions.map(async (s) => {
      const key = `CS-${'ABCDEFGHIJ'[round % 10]}${String((round % 6) + 1).padStart(2, '0')}`
      const list = await request(s, hub(s))
      assert.equal(list.status, 200)
      assert.equal(list.value.total, 60)
      const detail = await request(s, hub(s) + '&case=' + key)
      assert.equal(detail.status, 200)
      assert.equal(detail.value.item.key, key)
      assert.equal(
        new URL(detail.value.item.href, s.origin).searchParams.get('organizationId'),
        s.organizationId,
      )
      s.samples.push({ round, key, listMs: list.ms, detailMs: detail.ms })
    }),
  )
  if ((round + 1) % 5 === 0) {
    await writeFile(
      resolve(base, `five-sessions-${executionId}-round-${round + 1}.json`),
      JSON.stringify(
        {
          buildId,
          sourceTreeHash: owner.sourceTreeHash,
          complete: false,
          sessions: sessions.map((s) => ({
            runId: s.runId,
            organizationId: s.organizationId,
            before: s.before,
            samples: s.samples,
          })),
        },
        null,
        2,
      ) + '\n',
      { flag: 'wx' },
    )
    console.log('FIVE_SESSIONS_PROGRESS', round + 1)
  }
}
for (let i = 0; i < 5; i++) {
  const s = sessions[i],
    other = sessions[(i + 1) % 5]
  const cases = [
    hub(s).replace(s.organizationId, other.organizationId),
    hub(s).replace(s.descriptor.sessionId, other.descriptor.sessionId),
    hub(s).replace('dataMode=demo', 'dataMode=customer'),
    hub(s) + '&case=CS-Z99',
    `/api/organizations/${other.organizationId}/enterprise/services/${ids[(i + 1) % 5]}?dataMode=demo`,
  ]
  for (const path of cases) {
    const r = await request(s, path)
    assert.ok([403, 404].includes(r.status))
    s.foreign.push({ path, status: r.status })
  }
  s.after = (await request(s, '/__presentation/status?deep=1')).value
  assert.deepEqual(s.before.deepCounts, s.after.deepCounts)
}
const percentile = (values, p) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]
const summary = sessions.map((s) => ({
  runId: s.runId,
  organizationId: s.organizationId,
  sessionId: s.descriptor.sessionId,
  own: s.own,
  origin: s.origin,
  samples: s.samples,
  foreign: s.foreign,
  noWrites: true,
  before: s.before,
  after: s.after,
  memoryBefore: s.before.memory,
  memoryAfter: s.after.memory,
  tableCount: Object.keys(s.before.deepCounts).length,
  listP95: percentile(
    s.samples.map((x) => x.listMs),
    0.95,
  ),
  detailP95: percentile(
    s.samples.map((x) => x.detailMs),
    0.95,
  ),
}))
const result = {
  complete: true,
  buildId,
  sourceTreeHash: owner.sourceTreeHash,
  environment:
    'five localhost production processes; distinct owned disk databases and organizations; local auth fixture',
  sessions: summary,
  errors: 0,
  targets: { listMs: 2000, detailMs: 2000 },
  withinTarget: summary.every((s) => s.listP95 <= 2000 && s.detailP95 <= 2000),
  createdAt: new Date().toISOString(),
}
const output = resolve(base, 'five-sessions-' + executionId + '.json')
await writeFile(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
console.log(
  'FIVE_SESSIONS',
  JSON.stringify({
    output,
    summary: summary.map(({ samples, foreign, ...s }) => s),
    withinTarget: result.withinTarget,
  }),
)
