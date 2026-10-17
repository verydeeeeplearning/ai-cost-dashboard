import { randomUUID } from 'node:crypto'
import { afterEach, expect, it } from 'vitest'
import {
  createSupplyChainPersistenceFixture,
  completeSupplyChainPersistenceJob,
  freezeSupplyChainPersistenceJob,
} from '../../../support/supply-chain-persistence-fixture'
import { callRoute } from '../../../support/http'
import { USER_ID } from '../../../support/platform-db'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { recordEnterpriseObservationAudit } from '@/infrastructure/enterprise/observation-audit-recorder'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { DrizzleEnterpriseObservationUnitOfWork } from '@/infrastructure/db/enterprise-observation-unit-of-work'
import { createDecisionReviewRoutes } from '@/infrastructure/http/routes/enterprise-decision-review-api'
import { createDecisionReviewViewRoute } from '@/infrastructure/http/routes/enterprise-decision-review-view-api'
import { createDecisionWorkItemRoutes } from '@/infrastructure/http/routes/enterprise-decision-work-items-api'
import type { DecisionReviewRequestView } from '@/application/enterprise/dtos/decision-review-request'
let f: Awaited<ReturnType<typeof createSupplyChainPersistenceFixture>> | undefined
afterEach(async () => {
  await f?.close()
  f = undefined
})
it('새 고정 평가에서 검토 제출·검토 완료·재전송·CAS와 파생 업무를 실제 저장하고 승인·예산과 구분한다', async () => {
  f = await createSupplyChainPersistenceFixture()
  const completed = await completeSupplyChainPersistenceJob(f)
  const { frozen } = await freezeSupplyChainPersistenceJob(f, completed)
  const unitOfWork = new DrizzleEnterpriseObservationUnitOfWork(f.fixture.f.database.db, {
    hasher: f.deps.hasher,
    ids: f.deps.ids,
    capabilities: f.deps.capabilities,
    decisions: new EnterpriseDecisions(f.deps),
  })
  const deps = {
    ...f.deps,
    unitOfWork,
    requestNow: f.fixture.deps.requestNow,
    measurementParser: new EnterpriseMeasurementParser(),
    revenueParser: new EnterpriseRevenueParser(),
    recordObservationAudit: recordEnterpriseObservationAudit,
    idempotency: { ...f.deps.idempotency!, unitOfWork },
  }
  const routes = createDecisionReviewRoutes(deps),
    base = `${f.base}/review-requests`
  const body = {
    dataMode: 'demo',
    contractVersion: 'token-supply-chain/1',
    evaluationRunId: frozen.id,
    evaluationFingerprint: frozen.document.fingerprint,
    ownerRole: 'admin',
    assigneeUserId: USER_ID,
    initialState: 'submitted',
    reason: '합성 고정안의 조건 보완 검토',
    supersedes: null,
  }
  const countEffects = async () =>
    (
      await f!.fixture.f.database.client.query<{
        decisions: number
        authorizations: number
        links: number
        applied: number
      }>(
        "select (select count(*)::int from enterprise_decision_records) decisions,(select count(*)::int from enterprise_portfolio_authorizations) authorizations,(select count(*)::int from enterprise_budget_links) links,(select count(*)::int from observation_entities where record_kind='execution_observation') applied",
      )
    ).rows[0]!
  const effectsBefore = await countEffects()
  const key = randomUUID()
  const created = await callRoute(
    routes.create,
    f.fixture.f.request(base, 'POST', body, key),
    f.params,
  )
  expect(created.status, JSON.stringify(created.body)).toBe(201)
  const view = created.body as DecisionReviewRequestView
  expect(view.item).toMatchObject({
    evaluationContractVersion: 'token-supply-chain/1',
    evaluationRunId: frozen.id,
    evaluationFingerprint: frozen.document.fingerprint,
    state: 'submitted',
    reviewedMeans: 'review_only',
  })
  expect(view.item.workItemId).not.toBeNull()
  expect(
    (await callRoute(routes.create, f.fixture.f.request(base, 'POST', body, key), f.params)).body,
  ).toEqual(created.body)
  const work = createDecisionWorkItemRoutes(deps)
  const workResponse = await callRoute(
    work.read,
    f.fixture.f.request(
      `/api/organizations/${f.scope.organizationId}/enterprise/work-items/${view.item.workItemId}?dataMode=demo`,
    ),
    { organizationId: f.scope.organizationId, workItemId: view.item.workItemId! },
  )
  expect(workResponse.status, JSON.stringify(workResponse.body)).toBe(200)
  expect(workResponse.body).toHaveProperty('item.targetRevisionId', frozen.id)
  const params = { ...f.params, requestId: view.item.requestId },
    transitionPath = `${base}/${view.item.requestId}/transitions`
  const command = {
    dataMode: 'demo',
    contractVersion: 'token-supply-chain/1',
    expectedRevisionId: view.item.revisionId,
    expectedGeneration: view.item.generation,
    state: 'reviewed',
    reason: '원값과 미확인 조건을 검토함',
    supersededRequestExpectedHead: null,
  }
  const reviewed = await callRoute(
    routes.transition,
    f.fixture.f.request(transitionPath, 'POST', command, randomUUID()),
    params,
  )
  expect(reviewed.status, JSON.stringify(reviewed.body)).toBe(200)
  expect(reviewed.body).toHaveProperty('item.reviewedMeans', 'review_only')
  expect(
    (
      await callRoute(
        routes.transition,
        f.fixture.f.request(transitionPath, 'POST', command, randomUUID()),
        params,
      )
    ).status,
  ).toBe(409)
  const query = new URLSearchParams({
    dataMode: 'demo',
    contractVersion: 'token-supply-chain/1',
    evaluationRunId: frozen.id,
    fingerprint: frozen.document.fingerprint,
  })
  const read = await callRoute(
    createDecisionReviewViewRoute(deps),
    f.fixture.f.request(
      `/api/organizations/${f.scope.organizationId}/enterprise/views/decision-cases/${f.caseId}/review?${query}`,
    ),
    f.params,
  )
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  expect(read.body).toHaveProperty(
    'evaluation.document.format',
    'ai-cost-dashboard/token-supply-chain-evaluation',
  )
  expect(read.body).toHaveProperty('g06.sourceLedgerReason', 'TCA_SOURCE_UNCONFIRMED')
  expect(read.body).toHaveProperty('actions.approveInvestment.allowed', false)
  expect(read.body).toHaveProperty('currentDecision', null)
  const old = await f.deps.unitOfWork.readSnapshot((tx) =>
    tx.evaluations.getWorkflowById(f!.scope, f!.old.id),
  )
  expect(JSON.stringify(old)).toBe(f.oldBytes)
  expect(await countEffects()).toEqual(effectsBefore)
})
