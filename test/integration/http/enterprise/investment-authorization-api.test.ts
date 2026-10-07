import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { investmentDigest } from '@/infrastructure/persistence/enterprise-investment-schema'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createBudgetApiRoutes } from '@/infrastructure/http/routes/budget-api'
import { Decimal } from '@/domain/value-objects/decimal'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import {
  measurementDefinition,
  measurementRequirement,
} from '../../../support/enterprise-measurements'
import { fixture as ledgerFixture } from '../../../unit/domain/tca/ledger-fixture'
import { callRoute } from '../../../support/http'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

const base = `/api/organizations/${ORG_ID}/enterprise`
describe('고정 합성 정의·요건·경계에서 선택·승인·예산을 연결하는 HTTP', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>,
    routes: ReturnType<typeof createEnterpriseInvestmentRoutes>
  beforeEach(async () => {
    f = await createInvestmentFixture('USD', 'demo')
    routes = createEnterpriseInvestmentRoutes({
      ...f.dependencies,
      idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
      requestNow: () => new Date(f.time),
    })
  })
  afterEach(async () => f.database.close())

  async function ready() {
    const definitionInput = {
      ...measurementDefinition,
      ...f.scope,
      id: randomUUID(),
      entityId: randomUUID(),
      serviceId: f.service.service.id,
      period: f.period,
      reworkDeadline: f.period.end,
      createdAt: f.time,
      createdBy: USER_ID,
    }
    const definition = {
      ...definitionInput,
      payloadHash: enterpriseMeasurementRevisionHash(definitionInput),
    }
    const requirementInput = {
      ...measurementRequirement,
      ...f.scope,
      id: randomUUID(),
      entityId: randomUUID(),
      serviceId: f.service.service.id,
      definitionRevisionId: definition.id,
      period: f.period,
      populationId: definition.populationId,
      createdAt: f.time,
      createdBy: USER_ID,
    }
    const requirement = {
      ...requirementInput,
      payloadHash: enterpriseMeasurementRevisionHash(requirementInput),
    }
    const boundaryInput = {
      ...ledgerFixture().boundary,
      ...f.scope,
      id: randomUUID(),
      entityId: randomUUID(),
      createdAt: f.time,
      createdBy: USER_ID,
      reportingCurrency: 'USD',
      period: f.period,
      target: {
        type: 'service' as const,
        serviceId: f.service.service.id,
        serviceRevisionId: f.service.revision.id,
      },
      categoryScope: ledgerFixture().boundary.categoryScope.map((row) => ({
        ...row,
        status:
          row.categoryId === 'model_api' ? ('included' as const) : ('not_applicable' as const),
        reason: row.categoryId === 'model_api' ? null : '합성 단일 API 가정의 명시적 제외',
      })),
      expectedInputs: [{ key: 'synthetic-api', categoryId: 'model_api' as const, required: true }],
    }
    const boundary = { ...boundaryInput, payloadHash: computeTcaRevisionHash(boundaryInput) }
    await f.dependencies.unitOfWork.writeSnapshot(async (tx) => {
      await tx.measurements.insertOutcomeDefinition(definition)
      await tx.measurements.insertRequirement(requirement)
      await tx.costLedgers.insertBoundaryRevision(boundary)
    })
    const target = {
      type: 'service' as const,
      serviceId: f.service.service.id,
      serviceRevisionId: f.service.revision.id,
    }
    const decisions = new EnterpriseDecisions(f.dependencies)
    const caseView = await decisions.create(f.context, {
      scope: f.scope,
      logicalCommandId: randomUUID(),
      fields: {
        name: '합성 완전 경계 안건',
        purpose: '실현 성과로 확대하지 않는 승인 시험',
        decisionType: 'operating_model',
        ownerRole: '운영',
        targets: [target],
        period: f.period,
        currency: 'USD',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: definition.id,
        requirementRevisionId: requirement.id,
        costBoundaryRevisionId: boundary.id,
        deadline: null,
        reviewPolicyRevisionId: null,
        constraints: [],
        baselineKey: 'baseline',
        candidates: ['baseline', 'api'].map((key, index) => ({
          key,
          name: key,
          changeType: 'api' as const,
          period: f.period,
          costCoverage: 'full_tca' as const,
          missingCostFields: [],
          qualityRatio: '1',
          outcome: {
            status: 'calculated' as const,
            quantity: {
              value: '100',
              unit: 'item',
              period: f.period,
              populationId: definition.populationId,
            },
            definitionRevisionId: definition.id,
            cohortComplete: true,
            measurementKind: 'joint_quality_slo' as const,
          },
          components: [
            {
              target,
              execution: null,
              period: f.period,
              humanMinutes: '40',
              costLines: [
                {
                  economicEventKey: `synthetic-api-${index}`,
                  sourceLineKey: 'synthetic-api',
                  recognitionBasis: 'period_cost' as const,
                  period: f.period,
                  inclusion: 'included' as const,
                  exclusionReason: null,
                  includedInEconomicEventKey: null,
                  cost: {
                    status: 'calculated' as const,
                    value: { amount: index === 0 ? '2000' : '1000', currency: 'USD' },
                  },
                },
              ],
            },
          ],
          assumptions: [
            { field: 'all', statement: '명시적 합성 가정이며 실제 고객이나 관측 성과가 아닙니다.' },
          ],
          evidence: [
            {
              scope: 'public' as const,
              dataType: 'synthetic_fixture' as const,
              revisionId: 'synthetic-complete-boundary-v1',
              applicabilityRevisionId: 'demo-only-v1',
            },
          ],
        })),
      },
    })
    const command = {
      scope: f.scope,
      caseId: caseView.decisionCase.id,
      expectedCaseRevisionId: caseView.revision.id,
    }
    const dp = await decisions.preview(f.context, command)
    const de = await decisions.freeze(f.context, {
      ...command,
      previewFingerprint: dp.previewFingerprint,
      logicalCommandId: randomUUID(),
    })
    expect(de.document.result.syntheticDependency).toBe(true)
    const choice = {
      ...f.choice,
      caseRevisionId: caseView.revision.id,
      alternativeRevisionId: caseView.alternatives[1]!.id,
      evaluationRunId: de.id,
      evaluationFingerprint: de.document.fingerprint,
    }
    const created = await callRoute(
      routes.portfolioCreate,
      f.request(`${base}/portfolios`, 'POST', {
        dataMode: 'demo',
        fields: investmentToJson({
          name: '합성 정상 조합',
          purpose: '선택과 승인 분리',
          period: f.period,
          currency: 'USD',
          baselineRevisionId: null,
          choices: [choice],
          selectedChoiceIds: [choice.id],
          resourcePoolRevisionIds: [],
          constraints: [],
        }),
      }),
      { organizationId: ORG_ID },
    )
    expect(created.status).toBe(201)
    const view = created.body as { identity: { id: string }; revision: { id: string } }
    const params = { organizationId: ORG_ID, portfolioId: view.identity.id }
    const post = (
      handler: Parameters<typeof callRoute>[0],
      path: string,
      body: object,
      key?: string,
    ) =>
      callRoute(
        handler,
        f.request(
          `${base}/portfolios/${view.identity.id}/${path}`,
          'POST',
          { dataMode: 'demo', ...body },
          key,
        ),
        params,
      )
    const preview = await post(routes.portfolioPreview, 'previews', {
      revisionId: view.revision.id,
    })
    expect(preview).toMatchObject({
      status: 200,
      body: {
        result: {
          status: 'feasible',
          costScope: 'full_tca',
          syntheticDependency: true,
          costs: {
            period_cost: { status: 'calculated', value: { amount: '1000', currency: 'USD' } },
          },
          claimEligibility: { realizedRoi: false, technicalSloValidated: false },
        },
      },
    })
    const frozen = await post(routes.portfolioFreeze, 'evaluations', {
      revisionId: view.revision.id,
      expectedGeneration: 1,
      previewFingerprint: (preview.body as { fingerprint: string }).fingerprint,
    })
    expect(frozen.status).toBe(201)
    const e = frozen.body as { id: string; document: { fingerprint: string } }
    const fixed = { evaluationRunId: e.id, fingerprint: e.document.fingerprint }
    return { post, fixed, params, view }
  }

  it('보류·검증 요청은 승인하지 않고 현재 선택만 명시적 한도로 승인한다', async () => {
    const { post, fixed } = await ready()
    const decide = (disposition: string, prior: string | null) =>
      post(routes.portfolioDecide, 'decisions', {
        ...fixed,
        disposition,
        reason: '명시적 합성 판단',
        followUpConditions: ['합성 가정 확인'],
        expectedCurrentDecisionId: prior,
      })
    const selected = await decide('selected', null)
    expect(selected.status).toBe(201)
    const firstId = (selected.body as { id: string }).id
    const deferred = await decide('deferred', firstId)
    expect(deferred).toMatchObject({
      status: 201,
      body: { disposition: 'deferred', selectedChoiceIds: [] },
    })
    const auth = (decisionRecordId: string) =>
      post(routes.portfolioAuthorize, 'authorizations', {
        ...fixed,
        decisionRecordId,
        expectedCurrentAuthorizationId: null,
        limit: { amount: '1000000000', currency: 'USD' },
        budgetBasis: 'period_cost',
        reason: '합성 계획 한도',
        conditions: ['실현 ROI가 아님'],
      })
    expect(await auth(firstId)).toMatchObject({ status: 409, body: { code: 'STALE_REVISION' } })
    const deferredId = (deferred.body as { id: string }).id
    expect(await auth(deferredId)).toMatchObject({ status: 422 })
    const validation = await decide('validation_requested', deferredId)
    expect(validation).toMatchObject({
      status: 201,
      body: { disposition: 'validation_requested', selectedChoiceIds: [] },
    })
    const validatedId = (validation.body as { id: string }).id
    expect(await auth(validatedId)).toMatchObject({ status: 422 })
    expect(
      (await f.database.client.query('select id from enterprise_portfolio_authorizations')).rows,
    ).toHaveLength(0)
    const latest = await decide('selected', validatedId)
    expect(latest.status).toBe(201)
    expect(await auth((latest.body as { id: string }).id)).toMatchObject({
      status: 201,
      body: { limit: { amount: '1000000000', currency: 'USD' }, supersedesAuthorizationId: null },
    })
    expect(
      (await f.database.client.query('select id from enterprise_budget_links')).rows,
    ).toHaveLength(0)
    expect(
      (
        await f.dependencies.unitOfWork.writeSnapshot((tx) =>
          tx.portfolios.getDecision(f.scope, firstId),
        )
      )?.disposition,
    ).toBe('selected')
  }, 60_000)

  it('4억 예약의 분할·정확한 기존 기준선 연결은 중복 한도를 쓰지 않으며 해제 후에만 승인을 교체한다', async () => {
    const { post, fixed } = await ready()
    const selected = await post(routes.portfolioDecide, 'decisions', {
      ...fixed,
      reason: '합성 선택',
      expectedCurrentDecisionId: null,
    })
    expect(selected.status).toBe(201)
    const authBody = {
      ...fixed,
      decisionRecordId: (selected.body as { id: string }).id,
      expectedCurrentAuthorizationId: null,
      limit: { amount: '1000000000', currency: 'USD' },
      budgetBasis: 'period_cost',
      reason: '합성 한도',
      conditions: [],
    }
    const approved = await post(routes.portfolioAuthorize, 'authorizations', authBody)
    expect(approved.status).toBe(201)
    const authId = (approved.body as { id: string }).id
    const project = await f.project(),
      scenario = await f.scenario(project.id)
    const baselineResponse = await callRoute(
      createBudgetApiRoutes(f.deps).F2,
      f.request(`/api/projects/${project.id}/budget-baselines`, 'POST', {
        runId: scenario.run.id,
        reason: '기존 기준선 승인',
        expectedCurrentBaselineId: null,
      }),
      { projectId: project.id },
    )
    expect(baselineResponse.status).toBe(201)
    const baseline = (
      baselineResponse.body as {
        baseline: { id: string; snapshot: { periods: { periodId: string; amount: string }[] } }
      }
    ).baseline
    const before = (
      await f.database.client.query('select id,status,snapshot from budget_baselines')
    ).rows
    const snapshot = (
      await f.database.client.query<{ snapshot: unknown }>(
        'select snapshot from budget_baselines where id=$1',
        [baseline.id],
      )
    ).rows[0]!.snapshot
    const mapping = await callRoute(
      routes.baselineMappingCreate,
      f.request(`${base}/baseline-mappings`, 'POST', {
        dataMode: 'demo',
        fields: {
          baselineId: baseline.id,
          projectId: project.id,
          sourceSnapshotHash: investmentDigest(snapshot),
          selectedPeriodIds: [baseline.snapshot.periods[0]!.periodId],
          period: f.period,
          budgetBasis: 'period_cost',
          interpretation: '합성 연간 검토기간 매핑. 기존 기준선을 다시 승인하지 않습니다.',
          evidence: [
            {
              scope: 'public',
              dataType: 'user_assumption',
              revisionId: 'synthetic-period-v1',
              applicabilityRevisionId: 'demo-only-v1',
            },
          ],
        },
      }),
      { organizationId: ORG_ID },
    )
    expect(mapping.status).toBe(201)
    const mappingId = (mapping.body as { revision: { id: string } }).revision.id
    const allocationId = randomUUID(),
      reserveKey = randomUUID()
    const reserveBody = {
      command: 'reserve',
      expectedAuthorizationId: authId,
      allocationId,
      expectedCurrentLinkId: null,
      amount: { amount: '400000000', currency: 'USD' },
    }
    const reserved = await post(routes.portfolioBudget, 'budget-links', reserveBody, reserveKey)
    expect(reserved).toMatchObject({
      status: 201,
      body: {
        summary: {
          limitUsed: { amount: '400000000' },
          remaining: { amount: '600000000' },
          cashPaid: { amount: '0' },
        },
        baselineReapproved: false,
      },
    })
    expect(
      (await post(routes.portfolioBudget, 'budget-links', reserveBody, reserveKey)).body,
    ).toEqual(reserved.body)
    const reservedId = (reserved.body as { link: { id: string } }).link.id
    const firstPart = randomUUID(),
      secondPart = randomUUID(),
      amount = Decimal.parse(baseline.snapshot.periods[0]!.amount)
    expect(amount.compare(Decimal.parse('400000000'))).toBeLessThan(0)
    const split = await post(routes.portfolioBudgetSplit, 'budget-splits', {
      expectedAuthorizationId: authId,
      allocationId,
      expectedCurrentLinkId: reservedId,
      parts: [
        { allocationId: firstPart, amount: { amount: amount.toString(), currency: 'USD' } },
        {
          allocationId: secondPart,
          amount: { amount: Decimal.parse('400000000').minus(amount).toString(), currency: 'USD' },
        },
      ],
    })
    expect(split.status).toBe(201)
    const parts = (split.body as { next: { id: string; allocationId: string }[] }).next
    const first = parts.find((part) => part.allocationId === firstPart)!,
      second = parts.find((part) => part.allocationId === secondPart)!
    const linkBody = {
      command: 'link',
      expectedAuthorizationId: authId,
      allocationId: firstPart,
      expectedCurrentLinkId: first.id,
      baselineId: baseline.id,
      projectId: project.id,
      periodMappingRevisionId: mappingId,
    }
    const linked = await post(routes.portfolioBudget, 'budget-links', linkBody)
    expect(linked).toMatchObject({
      status: 201,
      body: {
        link: { allocationId: firstPart, status: 'linked' },
        summary: { limitUsed: { amount: '400000000' }, remaining: { amount: '600000000' } },
        baselineReapproved: false,
      },
    })
    expect(
      (await f.database.client.query('select id,status,snapshot from budget_baselines')).rows,
    ).toEqual(before)
    expect(await post(routes.portfolioBudget, 'budget-links', linkBody)).toMatchObject({
      status: 409,
    })
    const replacementBody = {
      ...authBody,
      expectedCurrentAuthorizationId: authId,
      limit: { amount: '100000000', currency: 'USD' },
    }
    expect(await post(routes.portfolioAuthorize, 'authorizations', replacementBody)).toMatchObject({
      status: 422,
    })
    expect(
      (await f.database.client.query('select id from enterprise_portfolio_authorizations')).rows,
    ).toHaveLength(1)
    const firstLinkedId = (linked.body as { link: { id: string } }).link.id
    for (const part of [{ id: firstLinkedId, allocationId: firstPart }, second]) {
      const released = await post(routes.portfolioBudget, 'budget-links', {
        command: 'release',
        expectedAuthorizationId: authId,
        allocationId: part.allocationId,
        expectedCurrentLinkId: part.id,
      })
      expect(released, JSON.stringify(released.body)).toMatchObject({ status: 201 })
    }
    const replacement = await post(routes.portfolioAuthorize, 'authorizations', replacementBody)
    expect(replacement).toMatchObject({ status: 201, body: { supersedesAuthorizationId: authId } })
    const replacementId = (replacement.body as { id: string }).id
    const freshReserve = {
      command: 'reserve',
      expectedAuthorizationId: replacementId,
      allocationId: randomUUID(),
      expectedCurrentLinkId: null,
      amount: { amount: '100000000', currency: 'USD' },
    }
    const freshKey = randomUUID()
    expect(
      await post(routes.portfolioBudget, 'budget-links', freshReserve, freshKey),
    ).toMatchObject({
      status: 201,
      body: { summary: { limitUsed: { amount: '100000000' }, remaining: { amount: '0' } } },
    })
    expect(
      await post(routes.portfolioBudget, 'budget-links', {
        ...freshReserve,
        allocationId: randomUUID(),
        amount: { amount: '1', currency: 'USD' },
      }),
    ).toMatchObject({ status: 422 })
    const old = await f.dependencies.unitOfWork.readSnapshot((tx) =>
      tx.portfolios.getAuthorization(f.scope, authId),
    )
    expect(old?.limit.amount.toString()).toBe('1000000000')
    await f.role('editor')
    expect(
      await post(routes.portfolioBudget, 'budget-links', freshReserve, freshKey),
    ).toMatchObject({ status: 403 })
    expect(
      (await f.database.client.query('select id,status,snapshot from budget_baselines')).rows,
    ).toEqual(before)
  }, 60_000)
})
