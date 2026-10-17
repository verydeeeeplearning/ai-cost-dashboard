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
assert.equal(descriptor.runId, runId)
const origin = new URL(descriptor.origin)
assert.equal(origin.protocol, 'http:')
assert.equal(origin.hostname, 'localhost')
assert.ok(origin.port)
assert.equal(origin.pathname, '/')
assert.equal(origin.username, '')
assert.equal(origin.password, '')
await assertEnterpriseTestStorageBudget(undefined, 64 * 1024 ** 2)
const output = resolve(
  'docs/operations/customer-presentation-scenarios/verification-20261016',
  'readbacks-' + randomUUID(),
)
await mkdir(output, { recursive: false })
const get = async (path) => {
  const response = await fetch(new URL(path, origin), {
    headers: { Origin: origin.origin, Authorization: 'Bearer synthetic-session' },
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
  })
  return { response, text: await response.text() }
}
const before = JSON.parse((await get('/__presentation/status?deep=1')).text)
assert.ok(before.deepCounts && Object.keys(before.deepCounts).length > 150)
const q = new URLSearchParams({
  organizationId: descriptor.bootstrap.organizationId,
  dataMode: 'demo',
  presentationSession: descriptor.sessionId,
  dataset: descriptor.datasetVersion,
})
const rows = []
for (const family of 'ABCDEFGHIJ')
  for (let n = 1; n <= 6; n++) {
    const key = `CS-${family}${String(n).padStart(2, '0')}`,
      start = performance.now()
    const { response, text } = await get('/api/enterprise/presentation?' + q + '&case=' + key)
    assert.ok(Buffer.byteLength(text) <= 2 * 1024 ** 2)
    const document = JSON.parse(text),
      path = resolve(output, key + '.json')
    await writeFile(path, text, { flag: 'wx' })
    const pass =
      response.status === 200 && document.item?.key === key && document.sections?.length > 0
    rows.push({
      key,
      status: response.status,
      pass,
      path,
      bytes: Buffer.byteLength(text),
      sha256: createHash('sha256').update(text).digest('hex'),
      ms: performance.now() - start,
    })
    console.log(key, response.status, Math.round(rows.at(-1).ms) + 'ms')
  }
const after = JSON.parse((await get('/__presentation/status?deep=1')).text)
const noWrites = JSON.stringify(before.deepCounts) === JSON.stringify(after.deepCounts)
await writeFile(
  resolve(output, 'manifest.json'),
  JSON.stringify(
    {
      runId,
      sessionId: descriptor.sessionId,
      origin: origin.origin,
      before,
      after,
      noWrites,
      rows,
    },
    null,
    2,
  ),
  { flag: 'wx' },
)
console.log(
  'READBACKS',
  JSON.stringify({
    output,
    cases: rows.length,
    failed: rows.filter((r) => !r.pass).length,
    noWrites,
  }),
)
assert.equal(noWrites, true)
assert.equal(rows.filter((r) => !r.pass).length, 0)
