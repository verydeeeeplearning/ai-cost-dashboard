import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const runId = process.argv[2]
assert.match(runId ?? '', /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/)
const run = resolve('.data/enterprise-test-runs', runId),
  descriptor = JSON.parse(await readFile(resolve(run, 'presentation-runtime.json'), 'utf8'))
const origin = descriptor.origin,
  prefix = `/api/organizations/${descriptor.bootstrap.organizationId}/enterprise/`
const samples = [],
  journal = async (name) =>
    JSON.parse(await readFile(resolve(run, 'full-seed-journal', name + '.json'), 'utf8')).value
async function request(path, body, key) {
  const start = performance.now(),
    response = await fetch(new URL(path, origin), {
      method: body ? 'POST' : 'GET',
      headers: {
        Origin: origin,
        Authorization: 'Bearer synthetic-session',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(120000),
    })
  const value = await response.json()
  assert.ok(response.ok, JSON.stringify({ path, status: response.status, value }))
  return { value, ms: performance.now() - start, status: response.status }
}
const hub =
  '/api/enterprise/presentation?' +
  new URLSearchParams({
    organizationId: descriptor.bootstrap.organizationId,
    dataMode: 'demo',
    presentationSession: descriptor.sessionId,
    dataset: descriptor.datasetVersion,
  })
const portfolio = (await journal('portfolio'))[0].portfolio
const previewPath = prefix + 'portfolios/' + portfolio.identity.id + '/previews',
  previewBody = { dataMode: 'demo', revisionId: portfolio.revision.id }
const model = (await journal('operations'))[0].model
const modelPath = prefix + 'operating-models/' + model.identity.id
let current = (await request(modelPath + '?dataMode=demo')).value
const originalName = current.revision.name
function fields(view, name) {
  const r = view.revision,
    { scope: modelScope, ...model } = r.model,
    { scope: assistedScope, ...assisted } = r.assisted
  void [modelScope, assistedScope]
  return {
    name,
    serviceId: r.serviceId,
    serviceRevisionId: r.serviceRevisionId,
    evidenceRefs: r.evidenceRefs,
    model,
    assisted,
    pricing: r.pricing,
    laborDatasetRevisionId: r.laborDatasetRevisionId,
  }
}
const cold = {
  list: await request(hub),
  detail: await request(hub + '&case=CS-A02'),
  preview: await request(previewPath, previewBody),
}
const revisions = []
for (let i = 0; i < 30; i++) {
  const list = await request(hub),
    detail = await request(hub + '&case=CS-A02'),
    preview = await request(previewPath, previewBody)
  assert.equal(list.value.total, 60)
  assert.equal(detail.value.item.key, 'CS-A02')
  const key = randomUUID(),
    body = {
      dataMode: 'demo',
      fields: fields(current, originalName + ' · 응답 확인 ' + (i + 1)),
      expectedRevisionId: current.revision.id,
      expectedGeneration: current.identity.generation,
    }
  const saved = await request(modelPath + '/revisions', body, key)
  assert.equal(saved.value.identity.generation, current.identity.generation + 1)
  assert.notEqual(saved.value.revision.id, current.revision.id)
  current = saved.value
  revisions.push({ key, revisionId: current.revision.id, generation: current.identity.generation })
  samples.push({ i, list: list.ms, detail: detail.ms, preview: preview.ms, save: saved.ms })
}
const restored = await request(
  modelPath + '/revisions',
  {
    dataMode: 'demo',
    fields: fields(current, originalName),
    expectedRevisionId: current.revision.id,
    expectedGeneration: current.identity.generation,
  },
  randomUUID(),
)
assert.equal(
  (await request(modelPath + '?dataMode=demo')).value.revision.id,
  restored.value.revision.id,
)
const stats = {}
for (const kind of ['list', 'detail', 'preview', 'save']) {
  const v = samples.map((x) => x[kind]).sort((a, b) => a - b)
  stats[kind] = {
    count: 30,
    p50: v[14],
    p95: v[28],
    max: v[29],
    target: kind === 'preview' ? 3000 : 2000,
  }
  stats[kind].passed = stats[kind].p95 <= stats[kind].target
}
const output = resolve(
  'docs/operations/customer-presentation-scenarios/verification-20261016',
  'response-times-' + randomUUID() + '.json',
)
await writeFile(
  output,
  JSON.stringify(
    {
      runId,
      origin,
      environment:
        'localhost production; OS no-env launch; native APIs and owned disk DB; actual new model revisions for save; name-only reversible inputs',
      cold: Object.fromEntries(
        Object.entries(cold).map(([k, v]) => [k, { ms: v.ms, status: v.status }]),
      ),
      samples,
      stats,
      revisions,
      restored: restored.value,
      createdAt: new Date().toISOString(),
    },
    null,
    2,
  ) + '\n',
  { flag: 'wx' },
)
console.log('RESPONSE_TIMES', JSON.stringify({ output, stats }))
