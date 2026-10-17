import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createDecisionWorkspaceBrowserFixture } from '../../../support/decision-workspace-browser-fixture'
import { callRoute } from '../../../support/http'
import type {
  DecisionCaseFieldsDto,
  DecisionCaseViewDto,
} from '@/application/enterprise/dtos/decisions'
import type { DecisionRecord } from '@/domain/enterprise/decision-case'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'

let f: Awaited<ReturnType<typeof createDecisionWorkspaceBrowserFixture>>
let originalView: DecisionCaseViewDto
let originalEvaluation: Awaited<ReturnType<EnterpriseDecisions['readWorkflowEvaluation']>>
beforeAll(async () => {
  f = await createDecisionWorkspaceBrowserFixture(true)
  const params = { organizationId: f.bootstrap.scope.organizationId, caseId: f.bootstrap.caseId }
  const read = await callRoute(
    f.caseRoutes.caseRead,
    f.f.request(`${base()}?dataMode=demo`),
    params,
  )
  expect(read.status).toBe(200)
  originalView = read.body as DecisionCaseViewDto
  originalEvaluation = await f.decisions.readWorkflowEvaluation(f.context, f.bootstrap, f.clock)
})
afterAll(async () => {
  await f?.close()
})
const base = () =>
  `/api/organizations/${f.bootstrap.scope.organizationId}/enterprise/decision-cases/${f.bootstrap.caseId}`
const params = () => ({
  organizationId: f.bootstrap.scope.organizationId,
  caseId: f.bootstrap.caseId,
})
/** 독립 SQL oracle입니다. 처리 명령과 원장 생성에는 쓰지 않습니다. */
const downstreamCounts = async () =>
  (
    await f.f.database.client.query<{
      authorizations: number
      authorizationHeads: number
      budgetBaselines: number
      allocations: number
      budgetLinks: number
      contracts: number
      contractRevisions: number
      contractConsumptions: number
      contractConsumptionRevisions: number
      cashEvents: number
      paymentClassifications: number
    }>(`SELECT
 (SELECT count(*)::int FROM enterprise_portfolio_authorizations) authorizations,
 (SELECT count(*)::int FROM enterprise_portfolio_authorization_heads) "authorizationHeads",
 (SELECT count(*)::int FROM budget_baselines) "budgetBaselines",
 (SELECT count(*)::int FROM enterprise_budget_allocations) allocations,
 (SELECT count(*)::int FROM enterprise_budget_links) "budgetLinks",
 (SELECT count(*)::int FROM enterprise_commercial_contracts) contracts,
 (SELECT count(*)::int FROM enterprise_commercial_contract_revisions) "contractRevisions",
 (SELECT count(*)::int FROM enterprise_contract_consumptions) "contractConsumptions",
 (SELECT count(*)::int FROM enterprise_contract_consumption_revisions) "contractConsumptionRevisions",
 (SELECT count(*)::int FROM enterprise_commercial_cash_events) "cashEvents",
 (SELECT count(*)::int FROM enterprise_payment_classifications) "paymentClassifications"`)
  ).rows[0]!
const storedRows = async () =>
  (
    await f.f.database.client.query<{
      category: string
      id: string
      payload_hash: string
      payload: string
    }>(`
 SELECT 'case' category,id::text,payload_hash,payload::text FROM enterprise_decision_case_revisions
 UNION ALL SELECT 'alternative',id::text,payload_hash,payload::text FROM enterprise_decision_alternative_revisions
 UNION ALL SELECT 'evaluation',id::text,fingerprint || ':' || input_manifest_hash || ':' || result_hash,payload::text FROM enterprise_decision_evaluations
 UNION ALL SELECT 'decision',id::text,encode(sha256(convert_to(payload::text,'UTF8')),'hex'),payload::text FROM enterprise_decision_records
 ORDER BY category,id`)
  ).rows

it('DBE-30: 정상 검토 선택 저장만으로 투자 승인·예산·계약·지급 사건을 만들지 않습니다', async () => {
  const empty = {
    authorizations: 0,
    authorizationHeads: 0,
    budgetBaselines: 0,
    allocations: 0,
    budgetLinks: 0,
    contracts: 0,
    contractRevisions: 0,
    contractConsumptions: 0,
    contractConsumptionRevisions: 0,
    cashEvents: 0,
    paymentClassifications: 0,
  }
  expect(await downstreamCounts()).toEqual(empty)
  const before = await storedRows(),
    key = randomUUID(),
    body = {
      dataMode: 'demo',
      expectedCaseRevisionId: originalView.revision.id,
      evaluationRunId: originalEvaluation.id,
      expectedCurrentDecisionRecordId: null,
      selectionType: 'select',
      selectedAlternativeRevisionId: originalView.alternatives[1]!.id,
      reason: '검토 선택만 기록하고 별도 투자·지급 명령은 실행하지 않습니다.',
      conditions: ['실행과 편익은 아직 미확인입니다.'],
    }
  const saved = await callRoute(
    f.caseRoutes.decisionRecord,
    f.f.request(`${base()}/decisions`, 'POST', body, key),
    params(),
  )
  expect(saved.status, JSON.stringify(saved.body)).toBe(201)
  const record = saved.body as DecisionRecord
  expect(record.selectionType).toBe('select')
  expect(record.selectedAlternativeRevisionId).toBe(body.selectedAlternativeRevisionId)
  const after = await storedRows()
  expect(after.filter((row) => row.category === 'decision')).toHaveLength(1)
  expect(after.filter((row) => row.category !== 'decision')).toEqual(before)
  expect(await downstreamCounts()).toEqual(empty)
  const replay = await callRoute(
    f.caseRoutes.decisionRecord,
    f.f.request(`${base()}/decisions`, 'POST', body, key),
    params(),
  )
  expect(replay.body).toEqual(saved.body)
  expect(await storedRows()).toEqual(after)
  expect(await downstreamCounts()).toEqual(empty)
})

it('DBE-28: 정상 미리보기 뒤 대안을 명시 개정하면 이전 고정 명령을 거절하고 과거 bytes를 보존합니다', async () => {
  const input = {
    dataMode: 'demo',
    expectedCaseRevisionId: originalView.revision.id,
    tcaEvaluations: originalEvaluation.document.result.inputManifest.tcaInputs.map((ref) => ({
      alternativeRevisionId: ref.alternativeRevisionId,
      runId: ref.runId,
      fingerprint: ref.fingerprint,
    })),
  }
  const preview = await callRoute(
    f.caseRoutes.decisionWorkflowPreview,
    f.f.request(`${base()}/evaluations/workflow-preview`, 'POST', input),
    params(),
  )
  expect(preview.status, JSON.stringify(preview.body)).toBe(200)
  const before = await storedRows()
  const revision = originalView.revision
  const fields: DecisionCaseFieldsDto = {
    name: revision.name,
    purpose: revision.purpose,
    decisionType: revision.decisionType,
    ownerRole: revision.ownerRole,
    targets: revision.targets.map(({ organizationId: _org, dataMode: _mode, ...target }) => target),
    period: revision.period,
    currency: revision.currency,
    costBasis: revision.costBasis,
    outcomeDefinitionRevisionId: revision.outcomeDefinitionRevisionId,
    requirementRevisionId: revision.requirementRevisionId,
    costBoundaryRevisionId: revision.costBoundaryRevisionId,
    reviewPolicyRevisionId: revision.reviewPolicyRevisionId,
    deadline: revision.deadline,
    constraints: revision.constraints,
    baselineKey: `candidate-${originalView.alternatives.findIndex((a) => a.id === revision.baselineAlternativeRevisionId)}`,
    candidates: originalView.alternatives.map((a, index) => ({
      key: `candidate-${index}`,
      alternativeId: a.entityId,
      name: index === 1 ? `${a.name} · 명시 개정` : a.name,
      changeType: a.changeType,
      period: a.period,
      costCoverage: a.costCoverage,
      missingCostFields: a.missingCostFields,
      qualityRatio: a.qualityRatio,
      outcome:
        a.outcome.status === 'calculated'
          ? {
              status: a.outcome.status,
              quantity: a.outcome.quantity,
              definitionRevisionId: a.outcome.definitionRevisionId,
              cohortComplete: a.outcome.cohortComplete,
              measurementKind: a.outcome.measurementKind,
            }
          : a.outcome,
      components: a.components.map((component) => ({
        target: component.target
          ? (({ organizationId: _org, dataMode: _mode, ...target }) => target)(component.target)
          : null,
        execution: component.execution,
        period: component.period,
        humanMinutes: component.humanMinutes,
        costLines: component.costLines.map((line) => ({
          economicEventKey: line.economicEventId,
          sourceLineKey: line.sourceLineKey,
          recognitionBasis: line.recognitionBasis,
          period: line.period,
          inclusion: line.inclusion,
          exclusionReason: line.exclusionReason,
          includedInEconomicEventKey: line.includedInEconomicEventId,
          cost: line.cost,
        })),
      })),
      assumptions: a.assumptions.filter(
        (v) =>
          !(v.field === 'manual_inputs' && v.statement === '사용자가 입력한 비용·공수 가정입니다.'),
      ),
      evidence: a.evidence,
    })),
  }
  const revised = await callRoute(
    f.caseRoutes.caseRevise,
    f.f.request(`${base()}/revisions`, 'POST', {
      dataMode: 'demo',
      expectedRevisionId: revision.id,
      expectedGeneration: originalView.decisionCase.generation,
      ...fields,
    }),
    params(),
  )
  expect(revised.status, JSON.stringify(revised.body)).toBe(201)
  const newView = revised.body as DecisionCaseViewDto
  expect(newView.alternatives[1]!.entityId).toBe(originalView.alternatives[1]!.entityId)
  expect(newView.alternatives[1]!.id).not.toBe(originalView.alternatives[1]!.id)
  expect(newView.alternatives[1]!.payloadHash).not.toBe(originalView.alternatives[1]!.payloadHash)
  expect(newView.alternatives[1]!.name).toBe(fields.candidates[1]!.name)
  const afterRevision = await storedRows()
  for (const row of before)
    expect(
      afterRevision.find((next) => next.category === row.category && next.id === row.id),
    ).toEqual(row)
  const freeze = await callRoute(
    f.caseRoutes.decisionWorkflowFreeze,
    f.f.request(`${base()}/evaluations/workflow`, 'POST', {
      ...input,
      previewFingerprint: (preview.body as { previewFingerprint: string }).previewFingerprint,
    }),
    params(),
  )
  expect(freeze.status, JSON.stringify(freeze.body)).toBe(409)
  expect(await storedRows()).toEqual(afterRevision)
  const oldRead = await callRoute(
    f.caseRoutes.decisionWorkflowEvaluationRead,
    f.f.request(`${base()}/evaluations/workflow/${originalEvaluation.id}?dataMode=demo`),
    { ...params(), evaluationRunId: originalEvaluation.id },
  )
  expect(oldRead.status).toBe(200)
  expect(oldRead.body).toEqual(originalEvaluation)
})
