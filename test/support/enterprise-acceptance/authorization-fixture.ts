import { randomUUID } from 'node:crypto'
import { expect } from 'vitest'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { createInvestmentFixture } from '../enterprise-investments'
import { measurementDefinition, measurementRequirement } from '../enterprise-measurements'
import { fixture as ledgerFixture } from '../../unit/domain/tca/ledger-fixture'
import { callRoute } from '../http'
import { ORG_ID, USER_ID } from '../platform-db'

const base = `/api/organizations/${ORG_ID}/enterprise`
export async function createAcceptanceAuthorizationFixture() {
  const f = await createInvestmentFixture('USD', 'demo')
  const routes = createEnterpriseInvestmentRoutes({
    ...f.dependencies,
    idempotency: { ...f.deps.idempotency, unitOfWork: f.dependencies.unitOfWork },
    requestNow: () => new Date(f.time),
  })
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
      status: row.categoryId === 'model_api' ? ('included' as const) : ('not_applicable' as const),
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
  const responseBody: unknown = frozen.body
  const responseCode =
    typeof responseBody === 'object' &&
    responseBody !== null &&
    'code' in responseBody &&
    typeof responseBody.code === 'string' &&
    /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(responseBody.code)
      ? responseBody.code
      : null
  expect(frozen.status, JSON.stringify({ responseCode })).toBe(201)
  const e = frozen.body as { id: string; document: { fingerprint: string } }
  const fixed = { evaluationRunId: e.id, fingerprint: e.document.fingerprint }
  return {
    f,
    routes,
    post,
    fixed,
    params,
    view,
    caseView,
    definition,
    requirement,
    boundary,
    evaluation: e,
  }
}
