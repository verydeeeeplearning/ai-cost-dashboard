import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const base = resolve('docs/operations/customer-presentation-scenarios/verification-20261016'),
  roundId = process.argv[2]
assert.match(roundId ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const path = resolve(base, 'five-sessions-' + roundId + '-round-30.json'),
  bytes = await readFile(path),
  timings = JSON.parse(bytes)
const owner = JSON.parse(
  await readFile(
    resolve('.data/enterprise-test-runs', timings.buildId, 'build-owner.json'),
    'utf8',
  ),
)
assert.equal(owner.sourceTreeHash, timings.sourceTreeHash)
const sessions = await Promise.all(
  owner.runtime.sessions.map(async (planned) => {
    const descriptor = JSON.parse(
      await readFile(
        resolve('.data/enterprise-test-runs', planned.runId, 'presentation-runtime.json'),
        'utf8',
      ),
    )
    const measured = timings.sessions.find((s) => s.runId === planned.runId)
    assert.equal(measured.organizationId, planned.organizationId)
    assert.equal(measured.samples.length, 30)
    assert.equal(descriptor.bootstrap.organizationId, planned.organizationId)
    return {
      ...planned,
      descriptor,
      origin: descriptor.origin,
      samples: measured.samples,
      checks: [],
    }
  }),
)
assert.equal(sessions.length, 5)
for (const field of ['organizationId', 'runId'])
  assert.equal(new Set(sessions.map((s) => s[field])).size, 5)
assert.equal(new Set(sessions.map((s) => s.descriptor.sessionId)).size, 5)
assert.equal(new Set(sessions.map((s) => s.descriptor.bootstrap.serviceId)).size, 5)
async function get(s, path) {
  const r = await fetch(new URL(path, s.origin), {
    headers: { Origin: s.origin, Authorization: 'Bearer synthetic-session' },
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
  })
  const text = await r.text()
  return { status: r.status, value: text ? JSON.parse(text) : null }
}
const hub = (s) =>
  '/api/enterprise/presentation?' +
  new URLSearchParams({
    organizationId: s.organizationId,
    dataMode: 'demo',
    presentationSession: s.descriptor.sessionId,
    dataset: s.descriptor.datasetVersion,
  })
for (let i = 0; i < 5; i++) {
  const s = sessions[i],
    other = sessions[(i + 1) % 5]
  s.before = (await get(s, '/__presentation/status?deep=1')).value
  const ownPath = `/api/organizations/${s.organizationId}/enterprise/services/${s.descriptor.bootstrap.serviceId}?dataMode=demo`,
    own = await get(s, ownPath)
  assert.equal(own.status, 200)
  assert.equal(own.value.service.organizationId, s.organizationId)
  assert.equal(own.value.service.id, s.descriptor.bootstrap.serviceId)
  s.checks.push({ path: ownPath, status: own.status, expected: 'own service' })
  for (const path of [
    hub(s).replace(s.organizationId, other.organizationId),
    hub(s).replace(s.descriptor.sessionId, other.descriptor.sessionId),
    hub(s).replace('dataMode=demo', 'dataMode=customer'),
    hub(s) + '&case=CS-Z99',
    `/api/organizations/${other.organizationId}/enterprise/services/${other.descriptor.bootstrap.serviceId}?dataMode=demo`,
  ]) {
    const r = await get(s, path)
    assert.ok([403, 404].includes(r.status), JSON.stringify({ path, status: r.status }))
    s.checks.push({ path, status: r.status, expected: 'denied' })
  }
  s.after = (await get(s, '/__presentation/status?deep=1')).value
  assert.deepEqual(s.before.deepCounts, s.after.deepCounts)
  const stats = {}
  for (const field of ['listMs', 'detailMs']) {
    const a = s.samples.map((x) => x[field]).sort((a, b) => a - b)
    stats[field] = {
      count: 30,
      p50: a[14],
      p95: a[28],
      max: a[29],
      target: 2000,
      passed: a[28] <= 2000,
    }
  }
  s.stats = stats
}
const result = {
  buildId: timings.buildId,
  sourceTreeHash: timings.sourceTreeHash,
  timingSource: { path, sha256: createHash('sha256').update(bytes).digest('hex') },
  environment:
    '5 distinct organizations, sessions, owned disk databases, localhost production processes, fixture authentication',
  functionalRequests: 300,
  scopeChecks: 30,
  scopeChecksNoWrites: true,
  tableCount: Object.keys(sessions[0].before.deepCounts).length,
  benchmarkWriteCounts:
    'not retained before the harness error; original GET write invariance and scope phase have separate evidence',
  sessions: sessions.map(({ descriptor, ...s }) => ({ ...s, sessionId: descriptor.sessionId })),
  withinTargets: sessions.every((s) => Object.values(s.stats).every((x) => x.passed)),
  createdAt: new Date().toISOString(),
}
const output = resolve(base, 'five-sessions-finished-' + randomUUID() + '.json')
await writeFile(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
console.log(
  'FIVE_SESSIONS_FINISHED',
  JSON.stringify({
    output,
    scopeChecks: result.scopeChecks,
    scopeChecksNoWrites: true,
    withinTargets: result.withinTargets,
    stats: sessions.map((s) => ({ runId: s.runId, stats: s.stats })),
  }),
)
