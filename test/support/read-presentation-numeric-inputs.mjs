import { readFile, writeFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const base = resolve('docs/operations/customer-presentation-scenarios/verification-20261016'),
  input = resolve(
    process.argv[2] ?? resolve(base, 'readbacks-7ada1c0b-c28e-4ca9-90f0-7243e2d8701a'),
  ),
  origin = 'http://localhost:56632',
  prefix = '/api/organizations/00000000-0000-4000-8000-000000000201/enterprise/',
  documents = {},
  requests = []
assert.ok(input.startsWith(base + '/') || input.startsWith(base + '\\'))
assert.ok(/^readbacks-/.test(input.split(/[/\\]/).at(-1)))
async function get(path) {
  if (documents[path]) return documents[path]
  const response = await fetch(new URL(path, origin), {
    headers: { Origin: origin, Authorization: 'Bearer synthetic-session' },
    redirect: 'error',
    signal: AbortSignal.timeout(120000),
  })
  const value = await response.json()
  requests.push({ path, status: response.status })
  assert.equal(response.status, 200, JSON.stringify({ path, value }))
  documents[path] = value
  return value
}
const before = await (await fetch(origin + '/__presentation/status?deep=1')).json()
const reviewRefs = JSON.parse(
  await readFile(
    resolve(
      '.data/enterprise-test-runs/2a37989d-1d87-47c4-bfc6-e010a7e48832/full-seed-journal/reviews.json',
    ),
    'utf8',
  ),
).value
for (const item of reviewRefs)
  if (item.evaluationRunId)
    await get(
      prefix +
        'decision-cases/' +
        item.caseId +
        '/evaluations/' +
        item.evaluationRunId +
        '?dataMode=demo',
    )
for (const name of (await readdir(input)).filter((n) => /^CS-[EFGJ][0-9]{2}\.json$/.test(n))) {
  const d = JSON.parse(await readFile(resolve(input, name), 'utf8'))
  for (const s of d.sections) {
    const v = s.value
    if (!v) continue
    const doc = v.document
    if (s.key === 'reviews' && v.evaluationRunId && v.caseId)
      await get(
        prefix +
          'decision-cases/' +
          v.caseId +
          '/evaluations/' +
          v.evaluationRunId +
          '?dataMode=demo',
      )
    if (doc?.selection) {
      for (const field of ['adjustedPlanLedgerRevisionId', 'actualCostLedgerRevisionId']) {
        const id = doc.selection[field]
        if (!id) continue
        const pin = doc.sourcePins.find((p) => p.kind === 'cost_ledger' && p.id === id)
        assert.ok(pin)
        await get(
          prefix +
            'tca-ledger-revisions/' +
            id +
            '?dataMode=demo&expectedLedgerHash=' +
            pin.payloadHash,
        )
      }
      for (const field of [
        'adjustedOutcomeDatasetRevisionId',
        'actualOutcomeDatasetRevisionId',
        'adjustedLaborDatasetRevisionId',
        'actualLaborDatasetRevisionId',
      ])
        if (doc.selection[field])
          await get(prefix + 'measurement-datasets/' + doc.selection[field] + '?dataMode=demo')
    }
    if (v.revision?.recognitionPolicyRevisionId)
      await get(
        prefix +
          'contract-recognition-policies/' +
          v.revision.recognitionPolicyRevisionId +
          '?dataMode=demo&contractRevisionId=' +
          v.revision.id,
      )
    for (const source of v.inputManifest?.sources ?? [])
      if (source.kind === 'capital')
        await get(
          prefix +
            'capital-plans/' +
            source.revision.entityId +
            '?dataMode=demo&revisionId=' +
            source.revision.revisionId,
        )
  }
}
const after = await (await fetch(origin + '/__presentation/status?deep=1')).json()
assert.deepEqual(after.deepCounts, before.deepCounts, '조회 중 DB 변경')
const target = resolve(base, 'numeric-inputs-' + randomUUID() + '.json')
await writeFile(
  target,
  JSON.stringify(
    {
      origin,
      requests,
      documents,
      before: before.deepCounts,
      after: after.deepCounts,
      readOnly: true,
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
console.log(
  JSON.stringify({
    target,
    reads: requests.length,
    tables: Object.keys(after.deepCounts).length,
    heapUsed: after.memory.heapUsed,
  }),
)
