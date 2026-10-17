import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import type { CurrentPortfolioEvaluationDocument } from '@/application/enterprise/dtos/portfolio-evaluation'
import type { StoredPortfolioEvaluation } from '@/application/enterprise/ports/portfolio-repository'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { callRoute } from '../../../support/http'
import {
  createSupplyChainPersistenceFixture,
  completeSupplyChainPersistenceJob,
  freezeSupplyChainPersistenceJob,
} from '../../../support/supply-chain-persistence-fixture'

let f: Awaited<ReturnType<typeof createSupplyChainPersistenceFixture>>
let frozen: StoredPortfolioEvaluation
beforeAll(async () => {
  f = await createSupplyChainPersistenceFixture()
  const completed = await completeSupplyChainPersistenceJob(f)
  const source = await freezeSupplyChainPersistenceJob(f, completed)
  const deps = { ...f.deps, capabilities: { ...f.deps.capabilities, portfolios: true } }
  const routes = createEnterpriseInvestmentRoutes(deps)
  const alternative = f.view.alternatives.find((value) => value.changeType === 'api')
  if (!alternative) throw new Error('같은 등록 API 대안이 필요합니다.')
  const choiceId = randomUUID()
  const period = source.frozen.document.result.context.period
  const base = `/api/organizations/${f.scope.organizationId}/enterprise/portfolios`
  const created = await callRoute(
    routes.portfolioCreate,
    f.fixture.f.request(base, 'POST', {
      dataMode: f.scope.dataMode,
      fields: investmentToJson({
        name: '등록 공급망 고정 검토',
        purpose: '제공 원가를 전체 TCA로 올리지 않습니다.',
        period,
        currency: source.frozen.document.result.context.currency,
        baselineRevisionId: null,
        choices: [
          {
            id: choiceId,
            caseRevisionId: f.view.revision.id,
            alternativeRevisionId: alternative.id,
            evaluationRunId: source.frozen.id,
            evaluationFingerprint: source.frozen.document.fingerprint,
            startsAt: period.start,
            readyAt: period.start,
            scale: '1',
            laborRoleId: 'operator',
            required: false,
            dependsOnChoiceIds: [],
            exclusiveGroupId: null,
            resourceUsageRevisionIds: [],
          },
        ],
        selectedChoiceIds: [choiceId],
        resourcePoolRevisionIds: [],
        constraints: [],
      }),
    }),
    { organizationId: f.scope.organizationId },
  )
  expect(created.status).toBe(201)
  const view = created.body as { identity: { id: string }; revision: { id: string } }
  const params = { organizationId: f.scope.organizationId, portfolioId: view.identity.id }
  const preview = await callRoute(
    routes.portfolioPreview,
    f.fixture.f.request(`${base}/${view.identity.id}/previews`, 'POST', {
      dataMode: f.scope.dataMode,
      revisionId: view.revision.id,
    }),
    params,
  )
  expect(preview.status).toBe(200)
  const document = preview.body as CurrentPortfolioEvaluationDocument
  expect(document.result).toMatchObject({
    costScope: 'unknown',
    costs: {
      period_cost: { status: 'unknown' },
      cash: { status: 'unknown' },
    },
  })
  expect(document.result.inputManifest.workflowCostOverlays).toHaveLength(1)
  expect(document.result.inputManifest.workflowCostOverlays[0]).toMatchObject({
    evaluationRunId: source.frozen.id,
    costScope: 'unknown',
    tcaInputs: [],
    cost: {
      status: 'unknown',
      reasonCode: 'TCA_SOURCE_UNCONFIRMED',
      missingFields: ['workflowTcaSources'],
    },
  })
  const response = await callRoute(
    routes.portfolioFreeze,
    f.fixture.f.request(`${base}/${view.identity.id}/evaluations`, 'POST', {
      dataMode: f.scope.dataMode,
      revisionId: view.revision.id,
      expectedGeneration: 1,
      previewFingerprint: document.fingerprint,
    }),
    params,
  )
  expect(response.status).toBe(201)
  frozen = response.body as StoredPortfolioEvaluation
}, 120_000)
afterAll(async () => {
  await f?.close()
})

it('실제 공급망 고정→portfolio preview/freeze는 unknown TCA를 그대로 SQL에 보존합니다', async () => {
  const row = (
    await f.fixture.f.database.client.query<{ payload: unknown }>(
      'select payload from enterprise_portfolio_evaluations where id=$1',
      [frozen.id],
    )
  ).rows[0]!
  expect(canonicalJson(row.payload)).toBe(canonicalJson(frozen.document))
  expect(frozen.document.result.costScope).toBe('unknown')
  expect(frozen.document.result.claimEligibility).toMatchObject({
    realizedRoi: false,
    technicalSloValidated: false,
  })
})

it('overlay 금액·TCA pin·고정 지문·빈 child 목록을 재서명해도 직접 SQL에서 거부합니다', async () => {
  if (frozen.document.version !== 2) throw new Error('현재 portfolio v2가 필요합니다.')
  const original = frozen.document
  for (const mutation of ['amount', 'tcaPins', 'fingerprint', 'children'] as const) {
    const document = structuredClone(original)
    const overlay = document.result.inputManifest.workflowCostOverlays[0]!
    if (mutation === 'amount')
      Reflect.set(overlay, 'cost', {
        status: 'calculated',
        value: { amount: '1', currency: document.result.inputManifest.currency },
      })
    if (mutation === 'tcaPins') Reflect.set(overlay, 'tcaInputs', [{ runId: randomUUID() }])
    if (mutation === 'fingerprint') Reflect.set(overlay, 'evaluationFingerprint', '0'.repeat(64))
    if (mutation === 'children')
      Reflect.set(document.result.inputManifest, 'workflowCostOverlays', [])
    const inputManifestHash = await f.deps.hasher.sha256Hex(
      canonicalJson(document.result.inputManifest),
    )
    const resultHash = await f.deps.hasher.sha256Hex(canonicalJson(document.result))
    const fingerprint = await f.deps.hasher.sha256Hex(
      canonicalJson({
        engineVersion: document.engineVersion,
        engineArtifactHash: document.engineArtifactHash,
        inputManifestHash,
        resultHash,
      }),
    )
    const forged = { ...document, inputManifestHash, resultHash, fingerprint }
    await expect(
      f.fixture.f.database.client.query(
        'insert into enterprise_portfolio_evaluations (id,organization_id,data_mode,portfolio_revision_id,fingerprint,input_manifest_hash,result_hash,format,version,engine_version,created_at,created_by,payload) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)',
        [
          randomUUID(),
          f.scope.organizationId,
          f.scope.dataMode,
          frozen.portfolioRevisionId,
          fingerprint,
          inputManifestHash,
          resultHash,
          forged.format,
          forged.version,
          forged.engineVersion,
          frozen.createdAt,
          frozen.createdBy,
          JSON.stringify(forged),
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' })
  }
})
