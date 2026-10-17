import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const [runId, buildId] = process.argv.slice(2)
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
assert.match(runId ?? '', uuid)
assert.match(buildId ?? '', uuid)
const root = resolve('.'),
  run = resolve('.data/enterprise-test-runs', runId),
  descriptor = JSON.parse(await readFile(resolve(run, 'presentation-runtime.json'), 'utf8')),
  owner = JSON.parse(
    await readFile(resolve('.data/enterprise-test-runs', buildId, 'build-owner.json'), 'utf8'),
  ),
  output = resolve(
    'docs/operations/customer-presentation-scenarios/verification-20261016',
    'readbacks-remediation-' + randomUUID(),
  )
assert.equal(owner.root, root)
assert.equal(descriptor.runId, runId)
assert.equal(new URL(descriptor.origin).hostname, 'localhost')
assert.ok(owner.runtime.sessions.some((s) => s.runId === runId))
await mkdir(output, { recursive: false })
const query = new URLSearchParams({
    organizationId: descriptor.bootstrap.organizationId,
    dataMode: 'demo',
    presentationSession: descriptor.sessionId,
    dataset: descriptor.datasetVersion,
  }),
  hub = '/api/enterprise/presentation?' + query,
  headers = { Origin: descriptor.origin, Authorization: 'Bearer synthetic-session' },
  rows = [],
  exports = []
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
async function request(path, exportCommand = false) {
  const start = performance.now(),
    response = await fetch(new URL(path, descriptor.origin), {
      method: exportCommand ? 'POST' : 'GET',
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(120000),
    }),
    bytes = Buffer.from(await response.arrayBuffer())
  assert.ok(bytes.length <= 2 * 1024 ** 2)
  return {
    status: response.status,
    bytes,
    allow: response.headers.get('allow'),
    contentType: response.headers.get('content-type'),
    ms: performance.now() - start,
  }
}
async function status() {
  const r = await request('/__presentation/status?deep=1')
  assert.equal(r.status, 200)
  return JSON.parse(r.bytes.toString('utf8'))
}
const before = await status()
assert.ok(Object.keys(before.deepCounts).length >= 198)
const list = await request(hub)
assert.equal(list.status, 200)
assert.equal(JSON.parse(list.bytes).total, 60)
for (const family of 'ABCDEFGHIJ')
  for (let n = 1; n <= 6; n++) {
    const key = `CS-${family}${String(n).padStart(2, '0')}`,
      path = hub + '&case=' + key,
      json = await request(path),
      rejected = await request(path + '&format=csv')
    assert.equal(json.status, 200, key + ':' + json.bytes.toString('utf8').slice(0, 150))
    assert.equal(JSON.parse(json.bytes).item.key, key)
    assert.equal(rejected.status, 405)
    assert.equal(rejected.allow, 'POST')
    await writeFile(resolve(output, key + '.json'), json.bytes, { flag: 'wx' })
    rows.push({ key, jsonStatus: json.status, rejectedCsvGet: rejected.status, ms: json.ms })
    console.log('READ_GET', key, Math.round(json.ms))
  }
const afterReads = await status()
assert.deepEqual(afterReads.deepCounts, before.deepCounts)
await writeFile(
  resolve(output, 'reads.json'),
  JSON.stringify({ runId, buildId, before, after: afterReads, rows, noWrites: true }, null, 2),
  { flag: 'wx' },
)
for (const row of rows) {
  const path = hub + '&case=' + row.key + '&format=csv&action=export-csv',
    csv = await request(path, true)
  assert.equal(csv.status, 200, row.key + ':' + csv.bytes.toString('utf8').slice(0, 150))
  assert.ok(csv.contentType.startsWith('text/csv'))
  assert.equal(csv.bytes.subarray(0, 3).toString('hex'), 'efbbbf')
  await writeFile(resolve(output, row.key + '.csv'), csv.bytes, { flag: 'wx' })
  exports.push({ key: row.key, method: 'POST', path, status: csv.status, sha256: hash(csv.bytes) })
  console.log('EXPORT_POST', row.key, csv.bytes.length)
}
const afterExports = await status(),
  changedTables = Object.keys(before.deepCounts)
    .filter((name) => before.deepCounts[name] !== afterExports.deepCounts[name])
    .map((name) => ({
      name,
      before: before.deepCounts[name],
      after: afterExports.deepCounts[name],
    }))
assert.ok(changedTables.every((r) => r.name === 'audit_events'))
assert.ok(
  changedTables.some((r) => r.name === 'audit_events' && Number(r.after) > Number(r.before)),
)
// 기존 native export는 idempotencyExempt입니다. 사용자가 출력을 다시 요청하면 다시 감사합니다.
for (const key of ['CS-A02', 'CS-G03', 'CS-J04']) {
  const previous = exports.find((r) => r.key === key),
    replay = await request(previous.path, true)
  assert.equal(replay.status, 200)
  assert.equal(hash(replay.bytes), previous.sha256)
}
const afterReplay = await status()
for (const name of Object.keys(afterExports.deepCounts))
  if (name !== 'audit_events')
    assert.equal(afterReplay.deepCounts[name], afterExports.deepCounts[name])
assert.ok(
  Number(afterReplay.deepCounts.audit_events) > Number(afterExports.deepCounts.audit_events),
)
await writeFile(
  resolve(output, 'manifest.json'),
  JSON.stringify(
    {
      runId,
      buildId,
      sourceTreeHash: owner.sourceTreeHash,
      environment:
        'localhost production; fixture identity; owned disk DB; native report rights and audit',
      rows,
      exports,
      before,
      afterReads,
      afterExports,
      afterReplay,
      changedTables,
      getNoWrites: true,
      businessRowsUnchanged: true,
      repeatedPost: 'native export의 기존 계약대로 출력마다 감사하며 업무 행은 불변입니다.',
      createdAt: new Date().toISOString(),
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
console.log('REMEDIATION_QA', JSON.stringify({ output, cases: rows.length, changedTables }))
