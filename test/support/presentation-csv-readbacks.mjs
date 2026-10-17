import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { randomUUID, createHash } from 'node:crypto'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { assertEnterpriseTestStorageBudget } from './enterprise-test-storage-budget.mjs'
const runId = process.argv[2]
assert.match(runId ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const descriptor = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', runId, 'presentation-runtime.json'), 'utf8'),
)
const output = resolve(
  'docs/operations/customer-presentation-scenarios/verification-20261016',
  'csv-readbacks-' + randomUUID(),
)
await assertEnterpriseTestStorageBudget(undefined, 256 * 1024 ** 2)
await mkdir(output, { recursive: false })
const query = new URLSearchParams({
  organizationId: descriptor.bootstrap.organizationId,
  dataMode: 'demo',
  presentationSession: descriptor.sessionId,
  dataset: descriptor.datasetVersion,
})
const get = async (path) => {
  const r = await fetch(new URL(path, descriptor.origin), {
    headers: { Origin: descriptor.origin, Authorization: 'Bearer synthetic-session' },
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
  })
  const bytes = Buffer.from(await r.arrayBuffer())
  assert.ok(bytes.length <= 2 * 1024 ** 2)
  assert.equal(r.status, 200, bytes.toString('utf8').slice(0, 100))
  return { bytes, status: r.status, contentType: r.headers.get('content-type') }
}
const before = JSON.parse((await get('/__presentation/status?deep=1')).bytes.toString('utf8')),
  files = []
for (const family of 'ABCDEFGHIJ')
  for (let n = 1; n <= 6; n++) {
    const key = `CS-${family}${String(n).padStart(2, '0')}`,
      url = '/api/enterprise/presentation?' + query + '&case=' + key
    const json = await get(url),
      csv = await get(url + '&format=csv')
    assert.equal(JSON.parse(json.bytes.toString('utf8')).item.key, key)
    assert.ok(csv.contentType.startsWith('text/csv'))
    assert.equal(csv.bytes.subarray(0, 3).toString('hex'), 'efbbbf')
    for (const [ext, response] of [
      ['json', json],
      ['csv', csv],
    ]) {
      const path = resolve(output, key + '.' + ext)
      await writeFile(path, response.bytes, { flag: 'wx' })
      files.push({
        key,
        ext,
        path,
        bytes: response.bytes.length,
        sha256: createHash('sha256').update(response.bytes).digest('hex'),
      })
    }
    console.log('CSV', key, csv.bytes.length)
  }
const after = JSON.parse((await get('/__presentation/status?deep=1')).bytes.toString('utf8'))
const noWrites = JSON.stringify(before.deepCounts) === JSON.stringify(after.deepCounts)
const changedTables = Object.entries(before.deepCounts)
  .filter(([name, count]) => after.deepCounts[name] !== count)
  .map(([name, count]) => ({ name, before: count, after: after.deepCounts[name] }))
const businessRowsUnchanged = changedTables.every((row) => row.name === 'audit_events')
await writeFile(
  resolve(output, 'manifest.json'),
  JSON.stringify(
    {
      runId,
      origin: descriptor.origin,
      sessionId: descriptor.sessionId,
      files,
      before,
      after,
      noWrites,
      businessRowsUnchanged,
      changedTables,
      note: 'CSV는 정상 native POST 내보내기를 호출해 감사 기록을 남깁니다. GET 전체 무쓰기 기준의 통과로 사용하지 않습니다.',
      createdAt: new Date().toISOString(),
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
console.log(
  'CSV_READBACKS',
  JSON.stringify({ output, cases: 60, noWrites, businessRowsUnchanged, changedTables }),
)
assert.equal(businessRowsUnchanged, true)
