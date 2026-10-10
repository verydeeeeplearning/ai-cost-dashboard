import { afterAll, beforeAll, expect, it } from 'vitest'
import { createDecisionModelWorkflowFixture } from '../../../support/decision-model-workflow-fixture'
import {
  MoelPublishedLaborReference,
  MOEL_LABOR_ITEM_ID,
  MOEL_LABOR_REVISION_ID,
  MOEL_LABOR_NORMALIZED_HASH,
} from '@/infrastructure/enterprise/moel-published-labor-reference'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { calculateLaborCostReference } from '@/domain/enterprise/labor-cost-reference'
import { evaluateOperatingSensitivity } from '@/domain/enterprise/sensitivity'
import { Money } from '@/domain/value-objects/money'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import { createDecisionAnalysisJobRoutes } from '@/infrastructure/http/routes/enterprise-decision-analysis-jobs-api'
import { callRoute } from '../../../support/http'
import { randomUUID } from 'node:crypto'

let fixture: Awaited<ReturnType<typeof createDecisionModelWorkflowFixture>>
let laborModel: DecisionAnalysisModel
let followup: Awaited<ReturnType<typeof fixture.workflow.execute>>
beforeAll(async () => {
  fixture = await createDecisionModelWorkflowFixture()
}, 60000)
afterAll(async () => {
  await fixture?.f.close()
})

it('기존 운영단가와 E0를 보존하고 공개 임금을 채택한 새 모델·원장·후속 평가를 저장한다', async () => {
  const { f, workflow, input, writer } = fixture
  const first = await workflow.execute(f.context, input, f.clock)
  const original = f.planning.sensitivityModel
  const binding = original.selection.alternatives.find(
    (a) =>
      a.operatingRevisionId && a.alternativeRevisionId !== original.policy.baselineAlternativeId,
  )!
  const op = await f.unitOfWork.readSnapshot((tx) =>
    tx.operations!.getRevision(input.scope, binding.operatingRevisionId!),
  )
  if (!op || op.kind !== 'operating_model') throw new Error('운영 개정 없음')
  const reference = await new MoelPublishedLaborReference({
    bindings: { findSourceRevision: async () => null },
  }).readInput({
    kind: 'labor_statistics',
    revisionId: MOEL_LABOR_REVISION_ID,
    itemId: MOEL_LABOR_ITEM_ID,
  })
  if (!reference) throw new Error('공개 임금 없음')
  const roleId = op.model.steps.find((step) => step.executionMode !== 'automated')!.roleId!
  const modelSelection = {
    ...original.selection,
    evaluationRunId: first.id,
    laborSelections: [
      {
        alternativeRevisionId: binding.alternativeRevisionId,
        roleId,
        population: reference.reference.population,
        timeBasis: 'worked' as const,
        reason: '합성 업무의 단일 대표 역할에 전국 전체 직무 평균을 명시적으로 적용합니다.',
        reference: {
          revisionId: MOEL_LABOR_REVISION_ID,
          itemId: MOEL_LABOR_ITEM_ID,
          normalizedHash: MOEL_LABOR_NORMALIZED_HASH,
        },
      },
    ],
  }
  const routes = createDecisionAnalysisJobRoutes(f.deps)
  const { scope, caseId, ...selected } = modelSelection
  const key = randomUUID()
  const path = `/api/organizations/${scope.organizationId}/enterprise/decision-cases/${caseId}/analysis-models`
  const params = { organizationId: scope.organizationId, caseId }
  const fixed = await callRoute(
    routes.analysisModelFix,
    f.f.request(path, 'POST', { ...selected, dataMode: scope.dataMode }, key),
    params,
  )
  expect(fixed.status).toBe(201)
  const beforeReplay = await fixture.counts()
  const replay = await callRoute(
    routes.analysisModelFix,
    f.f.request(path, 'POST', { ...selected, dataMode: scope.dataMode }, key),
    params,
  )
  expect(replay.body).toEqual(fixed.body)
  expect(await fixture.counts()).toEqual(beforeReplay)
  const storedModel = await f.hydrator.readFixed(f.context, {
    ...f.bootstrap,
    evaluationRunId: first.id,
  })
  if (!storedModel) throw new Error('고정 임금 모델 없음')
  laborModel = storedModel
  expect(laborModel.version).toBe(2)
  const selection = {
    ...input,
    evaluationRunId: first.id,
    modelSourceManifestHash: laborModel.sourceManifestHash,
  }
  const projected = await writer.preview(f.context, selection)
  followup = await workflow.execute(
    f.context,
    {
      ...selection,
      expectedProjectionHash: projected.projectionHash,
      logicalCommandId: 'public-labor-first',
    },
    f.clock,
  )
  const alternative = laborModel.model.segments[0]!.alternatives.find(
    (a) => a.id === binding.alternativeRevisionId,
  )!
  const operating = alternative.operating!
  const computed = evaluateOperatingSensitivity(
    laborModel,
    [{ ...operating, additionalCost: Money.zero('KRW') }],
    [{ ...laborModel.model.template, id: 'public-labor-base' }],
    operating.id,
  ).scenarios[0]!.alternatives[0]!
  const expected = calculateLaborCostReference({
    roleId,
    period: laborModel.policy.period,
    minutes: computed.operating.alternativeMinutes.toString(),
    timeBasis: 'worked',
    population: reference.reference.population,
    reference: reference.reference,
    syntheticDependency: true,
    selectionPolicy: {
      id: 'fixture-explicit-role',
      contentHash: MOEL_LABOR_NORMALIZED_HASH,
      sourceRef: reference.reference.sourceRef,
      reason: '단일 대표 역할',
    },
    burdenPolicy: null,
    timeConversion: null,
  }).cost.base
  const result = projected.alternatives.find(
    (a) => a.alternativeRevisionId === binding.alternativeRevisionId,
  )!
  const row = result.rows.find((r) => r.sourceDecisionModel.rowKind === 'personnel')!
  expect(row.originalAmount.status).toBe('unknown')
  if (expected.status !== 'unknown' || row.originalAmount.status !== 'unknown')
    throw new Error('부담 미확인 누락')
  expect(row.originalAmount.knownPartial).toEqual(expected.knownPartial)
  const candidate = followup.document.result.alternativeResults.find(
    (a) => a.alternativeRevisionId === binding.alternativeRevisionId,
  )!
  expect(candidate.totalCost.status).toBe('unknown')
  expect(candidate.completeness.missingFields).toContain('employerBurden')
  expect(followup.document.result.fullTcaRanking).toBeNull()
  expect(
    await f.hydrator.readFixed(f.context, { ...f.bootstrap, evaluationRunId: first.id }),
  ).toEqual(laborModel)
  expect(await f.hydrator.readFixed(f.context, f.bootstrap)).toEqual(original)
  expect(
    await f.unitOfWork.readSnapshot((tx) => tx.operations!.getRevision(input.scope, op.id)),
  ).toEqual(op)
}, 60000)

it('공개 임금 처리권이 회수되면 저장 모델 읽기는 유지하고 재계산은 차단한다', async () => {
  const { f } = fixture
  const source = f.planning.publicSources.find((p) => p.revisionId === MOEL_LABOR_REVISION_ID)!
  const plan = preparePublishedPublicEconomicSources().find(
    (p) => p.revisionId === MOEL_LABOR_REVISION_ID,
  )!
  await new ReviewEnterpriseSourceRights({
    uow: { run: f.unitOfWork.run.bind(f.unitOfWork) },
    clock: f.clock,
    ids: f.deps.ids,
    hasher: f.deps.hasher,
  }).execute(
    f.context.actor,
    { scope: 'public' },
    source.source.source.id,
    { ...plan.rights, permissions: { ...plan.rights.permissions, process: 'denied' } },
    { revisionId: source.rights.id, generation: 1 },
  )
  const target = { ...f.bootstrap, evaluationRunId: laborModel.selection.evaluationRunId }
  expect((await f.hydrator.readFixed(f.context, target))?.payloadHash).toBe(laborModel.payloadHash)
  await expect(f.hydrator.readFixed(f.context, target, 'process')).rejects.toMatchObject({
    code: 'FORBIDDEN',
  })
  expect(
    (
      await f.decisions.readWorkflowEvaluation(
        f.context,
        { ...target, evaluationRunId: followup.id },
        f.clock,
      )
    ).id,
  ).toBe(followup.id)
}, 60000)
