import { randomUUID } from 'node:crypto'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { evaluatePortfolioReview } from '@/application/enterprise/use-cases/evaluate-portfolio'
import type { PortfolioRevision } from '@/domain/enterprise/portfolio'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { computeInvestmentRevisionHash } from '@/infrastructure/persistence/enterprise-investment-schema'
import { createProjectHttpFixture } from './project-http'
import { ORG_ID, USER_ID } from './platform-db'

export async function createInvestmentFixture(
  currency = 'KRW',
  dataMode: 'demo' | 'customer' = 'customer',
  onQuery?: (query: string) => void,
) {
  const fixture = await createProjectHttpFixture(onQuery),
    unitOfWork = new DrizzleEnterpriseUnitOfWork(fixture.database.db)
  const scope = { organizationId: ORG_ID, dataMode },
    period = { start: '2026-10-01T00:00:00Z', end: '2027-10-01T00:00:00Z', timeZone: 'UTC' },
    time = '2026-10-07T00:00:00Z'
  const context = {
    actor: await fixture.deps.currentActor.current(),
    requestId: 'investment-db',
    now: new Date(time),
  }
  const dependencies = {
    ...fixture.deps,
    unitOfWork,
    idempotency: { ...fixture.deps.idempotency, unitOfWork },
    capabilities: enterpriseCapabilities({
      services: true,
      decisions: true,
      decision_evaluations: true,
      resources: true,
      commercial_contracts: true,
      portfolios: true,
    }),
  }
  const service = await new BusinessServices(dependencies).create(context, {
    scope,
    fields: {
      name: '투자 업무',
      purpose: '고정 조합 검토',
      ownerRole: '운영',
      consumerScope: '고객',
      organizationalUnitId: null,
      effectivePeriod: period,
    },
  })
  const target = {
    type: 'service' as const,
    serviceId: service.service.id,
    serviceRevisionId: service.revision.id,
  }
  const decisions = new EnterpriseDecisions(dependencies)
  const caseView = await decisions.create(context, {
    scope,
    logicalCommandId: randomUUID(),
    fields: {
      name: '투자 안건',
      purpose: '고정 비용 검토',
      decisionType: 'operating_model',
      ownerRole: '운영',
      targets: [target],
      period,
      currency,
      costBasis: 'period_cost',
      outcomeDefinitionRevisionId: null,
      requirementRevisionId: null,
      costBoundaryRevisionId: null,
      deadline: null,
      reviewPolicyRevisionId: null,
      constraints: [],
      baselineKey: 'baseline',
      candidates: ['baseline', 'api'].map((key) => ({
        key,
        name: key,
        changeType: 'api',
        period,
        costCoverage: 'unknown',
        missingCostFields: ['boundary'],
        qualityRatio: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
        components: [{ target, execution: null, period, humanMinutes: '40', costLines: [] }],
        assumptions: [],
        evidence: [],
      })),
    },
  })
  const command = {
    scope,
    caseId: caseView.decisionCase.id,
    expectedCaseRevisionId: caseView.revision.id,
  }
  const preview = await decisions.preview(context, command),
    evaluation = await decisions.freeze(context, {
      ...command,
      previewFingerprint: preview.previewFingerprint,
      logicalCommandId: randomUUID(),
    })
  const identity = {
    ...scope,
    id: randomUUID(),
    currentRevisionId: null,
    generation: 0,
    createdAt: time,
    updatedAt: time,
    createdBy: USER_ID,
    archivedAt: null,
  }
  const choice = {
    id: randomUUID(),
    caseRevisionId: caseView.revision.id,
    alternativeRevisionId: caseView.alternatives[1]!.id,
    evaluationRunId: evaluation.id,
    evaluationFingerprint: evaluation.document.fingerprint,
    startsAt: period.start,
    readyAt: period.start,
    scale: '1',
    laborRoleId: 'operator',
    required: false,
    dependsOnChoiceIds: [],
    exclusiveGroupId: null,
    resourceUsageRevisionIds: [],
  }
  const value: PortfolioRevision = {
    ...scope,
    id: randomUUID(),
    entityId: identity.id,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: time,
    createdBy: USER_ID,
    name: '고정 투자 조합',
    purpose: '사용자가 고른 조합',
    period,
    currency,
    baselineRevisionId: null,
    choices: [choice],
    selectedChoiceIds: [choice.id],
    resourcePoolRevisionIds: [],
    constraints: [],
  }
  const portfolio = { ...value, payloadHash: computeInvestmentRevisionHash(value) }
  const alternatives = await unitOfWork.readSnapshot((tx) =>
    tx.cases.listAlternativeRevisions(scope, caseView.revision.id),
  )
  const document = await evaluatePortfolioReview(
    {
      portfolio,
      alternatives,
      resources: [],
      usages: [],
      decisionDocuments: [{ evaluationRunId: evaluation.id, document: evaluation.document }],
    },
    fixture.deps.hasher,
  )
  return {
    ...fixture,
    scope,
    period,
    time,
    context,
    dependencies,
    identity,
    portfolio,
    document,
    service,
    choice,
  }
}
