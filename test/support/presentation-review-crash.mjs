import 'next/dist/server/node-environment.js'
import { createRequire } from 'node:module'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'

const require = createRequire(import.meta.url)
const {
  createPresentationRuntimeDatabase,
  reopenPresentationRuntimeDatabase,
} = require('../../src/infrastructure/db/presentation-runtime-database.ts')
const {
  EnterpriseDiskFixtureBudget,
  enterpriseTestStorageBytes,
} = require('./enterprise-test-storage.ts')
const { createPresentationFixture } = require('./enterprise-presentation.ts')
const { recoverPresentationLock } = require('./presentation-recover.ts')
const { recoverPresentationReview } = require('./presentation-review-recovery.ts')
const {
  seedPresentationMonthlyObservations,
} = require('../../src/infrastructure/enterprise/presentation-monthly-seed.ts')
const runId = process.env.ENTERPRISE_TEST_STORAGE_RUN_ID
assert.match(runId ?? '', /^[a-f0-9-]{36}$/)
const root = resolve('.data/enterprise-test-runs', runId)
const metadataFile = resolve(root, 'review-crash.json')
const resume = process.argv[2] === '--resume'
const options = {
  runId,
  budget: new EnterpriseDiskFixtureBudget(runId),
  storageBytes: enterpriseTestStorageBytes,
  datasetVersion: 'enterprise-presentation/2026-10-v1',
  createClient: (directory) => new PGlite(directory),
}
let metadata
if (resume) {
  metadata = JSON.parse(await readFile(metadataFile, 'utf8'))
  assert.equal(metadata.runId, runId)
  try {
    await readFile(metadata.directory + '.runtime.lock')
    await recoverPresentationLock(runId, metadata.directory, options.datasetVersion)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}
const database = resume
  ? await reopenPresentationRuntimeDatabase({ ...options, directory: metadata.directory })
  : await createPresentationRuntimeDatabase(options)
const now = () => new Date('2026-10-16T00:00:00.000Z')
const f = await createPresentationFixture({
  database,
  requestNow: now,
  ...(resume
    ? { initializeIdentity: false, sessionId: metadata.sessionId, services: metadata.services }
    : {}),
})
const counts = async () =>
  (
    await database.client.query(
      'select (select count(*)::int from audit_events) audits,(select count(*)::int from enterprise_decision_records) records,(select count(*)::int from enterprise_evidence_rights_revisions) rights',
    )
  ).rows[0]
if (!resume) {
  await writeFile(
    metadataFile,
    JSON.stringify({
      runId,
      directory: database.directory,
      sessionId: f.input.sessionId,
      services: f.input.services,
    }),
    { flag: 'wx' },
  )
  const key = require.resolve('../../src/infrastructure/http/routes/enterprise-evidence-api.ts')
  const native = require(key)
  require.cache[key].exports = {
    ...native,
    createEnterpriseEvidenceRoutes: (...args) => {
      const routes = native.createEnterpriseEvidenceRoutes(...args)
      return {
        ...routes,
        evidenceReviewRights: async (request, context) => {
          const body = await request.clone().json()
          const response = await routes.evidenceReviewRights(request, context)
          if (response.ok && body.review?.permissions?.read === 'denied') {
            await writeFile(
              resolve(root, 'review-crash-witness.json'),
              JSON.stringify({
                runId,
                pid: process.pid,
                status: response.status,
                sourceRevisionId: new URL(request.url).pathname.split('/').at(-2),
                counts: await counts(),
                at: now().toISOString(),
              }),
              { flag: 'wx' },
            )
            // 정상 API의 commit 이후, seed helper에 응답을 돌려주기 전에 실제 프로세스를 종료합니다.
            process.exit(86)
          }
          return response
        },
      }
    },
  }
}
const {
  seedPresentationReviewCases,
} = require('../../src/infrastructure/enterprise/presentation-review-seed.ts')
const deps = { ...f.deps, requestNow: now },
  obs = { ...f.observationDeps, requestNow: now },
  evidence = { ...f.evidenceDeps, requestNow: now, clock: { now: () => now().toISOString() } },
  tca = { ...f.tcaDeps, requestNow: now },
  platform = { ...f.platformDeps, requestNow: now }
try {
  const monthly = await seedPresentationMonthlyObservations(deps, obs, evidence, tca, {
    ...f.input,
    selections: [{ serviceKey: 'U07', month: '2026-09' }],
  })
  const input = { ...f.input, monthly }
  if (!resume) {
    await seedPresentationReviewCases(deps, obs, evidence, tca, platform, input)
    throw Error('권리 회수 직후의 프로세스 종료를 관찰하지 못했습니다.')
  }
  const before = await counts()
  let failedWithoutRecovery = false,
    baselineRetryError = null
  try {
    await seedPresentationReviewCases(deps, obs, evidence, tca, platform, input)
  } catch (error) {
    failedWithoutRecovery = true
    baselineRetryError = { code: error.code, message: error.message }
    console.log('BASELINE_RETRY', JSON.stringify(baselineRetryError))
  }
  assert.deepEqual(await counts(), before)
  const previous = await recoverPresentationReview(f)
  assert.equal(previous?.[0]?.catalogKey, 'CS-J06')
  const restored = await seedPresentationReviewCases(deps, obs, evidence, tca, platform, {
    ...input,
    previous,
  })
  assert.equal(restored.length, 6)
  assert.deepEqual(await counts(), before)
  const j = restored.find((r) => r.catalogKey === 'CS-J06')
  assert.ok(j.restricted)
  const {
    createEnterpriseDecisionRoutes,
  } = require('../../src/infrastructure/http/routes/enterprise-decisions-api.ts')
  const { callRoute } = require('./http.ts')
  const route = createEnterpriseDecisionRoutes(deps).caseRead
  const read = (caseId) =>
    callRoute(
      route,
      f.request(
        `/api/organizations/${f.input.organizationId}/enterprise/decision-cases/${caseId}?dataMode=demo`,
      ),
      { organizationId: f.input.organizationId, caseId },
    )
  const original = await read(j.restricted.caseId)
  assert.equal(original.status, 403)
  assert.equal((await read(j.caseId)).status, 200)
  await writeFile(
    resolve(root, 'review-crash-recovered.json'),
    JSON.stringify(
      {
        runId,
        originalReadStatus: original.status,
        failedWithoutRecovery,
        baselineRetryError,
        before,
        after: await counts(),
        restored: j,
        cases: restored.length,
      },
      null,
      2,
    ),
    { flag: 'wx' },
  )
} finally {
  await database.close()
}
