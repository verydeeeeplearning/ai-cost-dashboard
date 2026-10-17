import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const runId = process.argv[2]
assert.match(runId ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const root = resolve('docs/operations/customer-presentation-scenarios/verification-20261016')
const read = async (name) => JSON.parse(await readFile(resolve(root, name), 'utf8'))
const descriptor = JSON.parse(
  await readFile(resolve('.data/enterprise-test-runs', runId, 'presentation-runtime.json'), 'utf8'),
)
assert.equal(descriptor.runId, runId)
const origin = new URL(descriptor.origin)
assert.equal(origin.protocol, 'http:')
assert.equal(origin.hostname, 'localhost')
assert.equal(origin.username, '')
assert.equal(origin.password, '')
const rows = []
const get = async (path) => {
  const response = await fetch(new URL(path, origin), {
    headers: { Origin: origin.origin, Authorization: 'Bearer synthetic-session' },
    signal: AbortSignal.timeout(120000),
  })
  const text = await response.text()
  assert.equal(response.status, 200, path)
  rows.push({
    path,
    status: response.status,
    sha256: createHash('sha256').update(text).digest('hex'),
    requestId: response.headers.get('x-request-id'),
  })
  console.log('EDIT_READ', response.status, path.split('?')[0])
  return JSON.parse(text)
}
const before = await get('/__presentation/status?deep=1')
const org = descriptor.bootstrap.organizationId,
  base = `/api/organizations/${org}/enterprise`
const h = (await read('CJ08-quality-confirmed.json')).value.revision
const i = (await read('CJ09-product-I01.json')).saved.value.revision
const c = (await read('CJ03-frozen.json')).value
const g = (await read('CJ07-corrected-comparison.json')).value
const hd = await get(`${base}/measurement-datasets/${h.id}?dataMode=demo`)
assert.equal(hd.outcome.value, '970')
assert.equal(hd.revision.entityId, h.entityId)
const id = await get(
  `${base}/observations/commercial_plan/${i.entityId}?revisionId=${i.id}&dataMode=demo`,
)
assert.equal(id.revision.fields.price, '250')
assert.equal(id.revision.fields.supportCost, '50000')
const cd = await get(`${base}/tca-evaluations/${c.id}?dataMode=demo`)
assert.equal(cd.document.result.total.value.amount, '500000')
const gd = await get(
  `${base}/decision-cases/${g.caseId}/followup-comparisons/${g.id}?dataMode=demo`,
)
assert.equal(gd.document.result.cost.actual, '1100000')
assert.equal(gd.document.result.cost.delta, '100000')
const old = JSON.parse(
  await readFile(
    resolve(root, 'readbacks-7ada1c0b-c28e-4ca9-90f0-7243e2d8701a/CS-G01.json'),
    'utf8',
  ),
).sections[0].value.document
const original = await get(
  `${base}/decision-cases/${old.caseId}/followup-comparisons/${old.id}?dataMode=demo`,
)
assert.equal(original.document.result.cost.actual, '1200000')
assert.equal(original.document.payloadHash, old.payloadHash)
const after = await get('/__presentation/status?deep=1')
assert.deepEqual(after.deepCounts, before.deepCounts)
const output = resolve(root, 'persisted-edits-' + randomUUID() + '.json')
await writeFile(
  output,
  JSON.stringify(
    {
      runId,
      before,
      after,
      rows,
      noWrites: true,
      preservedAfterProcessExit: true,
      expected: {
        quality: '970',
        price: '250',
        support: '50000',
        totalCost: '500000',
        actualCost: '1100000',
        costDelta: '100000',
        oldActualCost: '1200000',
      },
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
console.log('PERSISTED_EDITS_VERIFIED', output)
