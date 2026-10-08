import { randomUUID } from 'node:crypto'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import type { seedUiExportPortfolio } from './enterprise-ui-export-portfolio'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import type { EnterpriseInvestmentApiDependencies } from '@/infrastructure/http/routes/enterprise-investments-api'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { measurementDefinition, measurementRequirement } from './enterprise-measurements'
import { fixture as ledgerFixture } from '../unit/domain/tca/ledger-fixture'
import { crossContext, crossScope, type createUiV6V7Fixture } from './enterprise-ui-v6v7-fixture'
import { USER_ID } from './platform-db'
/** 실제 같은 격리 DB에 완전 비용 합성 사례를 저장한다. 일반 unknown fixture를 승격하지 않는다. */
export async function seedRepairApproval(
  f: Awaited<ReturnType<typeof createUiV6V7Fixture>>,
  deps: EnterpriseInvestmentApiDependencies,
  options: { readonly currency?: 'KRW' | 'USD' } = {},
) {
  const currency = options.currency ?? 'KRW',
    period = f.definition.period,
    time = crossContext.now.toISOString(),
    target = {
      type: 'service' as const,
      serviceId: f.service.entityId,
      serviceRevisionId: f.service.id,
    }
  const d = {
    ...measurementDefinition,
    ...crossScope,
    id: randomUUID(),
    entityId: randomUUID(),
    serviceId: f.service.entityId,
    period,
    reworkDeadline: period.end,
    createdAt: time,
    createdBy: USER_ID,
  }
  const definition = { ...d, payloadHash: enterpriseMeasurementRevisionHash(d) }
  const r = {
    ...measurementRequirement,
    ...crossScope,
    id: randomUUID(),
    entityId: randomUUID(),
    serviceId: f.service.entityId,
    definitionRevisionId: definition.id,
    period,
    populationId: definition.populationId,
    createdAt: time,
    createdBy: USER_ID,
  }
  const requirement = { ...r, payloadHash: enterpriseMeasurementRevisionHash(r) }
  const b = {
    ...ledgerFixture().boundary,
    ...crossScope,
    id: randomUUID(),
    entityId: randomUUID(),
    createdAt: time,
    createdBy: USER_ID,
    reportingCurrency: currency,
    period,
    target,
    categoryScope: ledgerFixture().boundary.categoryScope.map((row) => ({
      ...row,
      status: row.categoryId === 'model_api' ? ('included' as const) : ('not_applicable' as const),
      reason: row.categoryId === 'model_api' ? null : '단일 API 합성 경계의 명시적 적용 불가',
    })),
    expectedInputs: [{ key: 'synthetic-api', categoryId: 'model_api' as const, required: true }],
  }
  const boundary = { ...b, payloadHash: computeTcaRevisionHash(b) }
  await deps.unitOfWork.writeSnapshot(async (tx) => {
    await tx.measurements.insertOutcomeDefinition(definition)
    await tx.measurements.insertRequirement(requirement)
    await tx.costLedgers.insertBoundaryRevision(boundary)
  })
  const decisions = new EnterpriseDecisions(deps)
  const fixedCase = await decisions.create(crossContext, {
    scope: crossScope,
    logicalCommandId: randomUUID(),
    fields: {
      name: '완전 비용 합성 승인 검증',
      purpose: '명시한 합성 범위의 선택·승인·예산 분리',
      decisionType: 'operating_model',
      ownerRole: 'operator',
      targets: [target],
      period,
      currency,
      costBasis: 'period_cost',
      outcomeDefinitionRevisionId: definition.id,
      requirementRevisionId: requirement.id,
      costBoundaryRevisionId: boundary.id,
      deadline: null,
      reviewPolicyRevisionId: null,
      constraints: [],
      baselineKey: 'base',
      candidates: ['base', 'plan'].map((key, i) => ({
        key,
        name: key,
        changeType: 'api' as const,
        period,
        costCoverage: 'full_tca' as const,
        missingCostFields: [],
        qualityRatio: '1',
        outcome: {
          status: 'calculated' as const,
          definitionRevisionId: definition.id,
          quantity: {
            value: '100',
            unit: 'item' as const,
            period,
            populationId: definition.populationId,
          },
          cohortComplete: true,
          measurementKind: 'joint_quality_slo' as const,
        },
        components: [
          {
            target,
            execution: null,
            period,
            humanMinutes: '40',
            costLines: [
              {
                economicEventKey: `synthetic-api-${i}`,
                sourceLineKey: 'synthetic-api',
                recognitionBasis: 'period_cost' as const,
                period,
                inclusion: 'included' as const,
                exclusionReason: null,
                includedInEconomicEventKey: null,
                cost: {
                  status: 'calculated' as const,
                  value: { amount: i === 0 ? '2000' : '1000', currency },
                },
              },
            ],
          },
        ],
        assumptions: [
          {
            field: 'all',
            statement: '명시적인 합성 완전 범위의 가정이며 실현 고객 성과가 아닙니다.',
          },
        ],
        evidence: [
          {
            scope: 'public' as const,
            dataType: 'synthetic_fixture' as const,
            revisionId: 'repair-complete-boundary-v1',
            applicabilityRevisionId: 'demo-only-v1',
          },
        ],
      })),
    },
  })
  const input = {
    scope: crossScope,
    caseId: fixedCase.decisionCase.id,
    expectedCaseRevisionId: fixedCase.revision.id,
  }
  const preview = await decisions.preview(crossContext, input)
  const evaluation = await decisions.freeze(crossContext, {
    ...input,
    previewFingerprint: preview.previewFingerprint,
    logicalCommandId: randomUUID(),
  })
  const choice = {
    id: randomUUID(),
    caseRevisionId: fixedCase.revision.id,
    alternativeRevisionId: fixedCase.alternatives[1]!.id,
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
  const investments = new EnterpriseInvestments(deps)
  const portfolio = await investments.revisePortfolio(crossContext, {
    scope: crossScope,
    fields: {
      name: '수리 정상 승인 합성 조합',
      purpose: '완전 비용 fixed refs',
      period,
      currency,
      baselineRevisionId: null,
      choices: [choice],
      selectedChoiceIds: [choice.id],
      resourcePoolRevisionIds: [],
      constraints: [],
    },
  })
  return {
    portfolio,
    choice,
    definitionId: definition.id,
    requirementId: requirement.id,
    boundaryId: boundary.id,
  }
}

/** 원래 A+C+S를 보존하고 같은 DB에 B의 고정 대안·평가를 추가한다. */
export async function seedRepairPortfolioChoices(
  review: Awaited<ReturnType<typeof seedUiExportPortfolio>>,
  deps: EnterpriseInvestmentApiDependencies,
) {
  const period = review.period,
    service = await new BusinessServices(deps).create(crossContext, {
      scope: crossScope,
      fields: {
        name: 'PF-Q4 B 집중 지원',
        purpose: '합성 대체 조합 비교',
        ownerRole: 'engineer',
        consumerScope: '시연 업무',
        organizationalUnitId: null,
        effectivePeriod: period,
      },
    })
  const target = {
      type: 'service' as const,
      serviceId: service.service.id,
      serviceRevisionId: service.revision.id,
    },
    decisions = new EnterpriseDecisions(deps)
  const fixedCase = await decisions.create(crossContext, {
    scope: crossScope,
    logicalCommandId: randomUUID(),
    fields: {
      name: 'PF-Q4 B',
      purpose: '현금 500만원·80시간 합성 가정',
      decisionType: 'operating_model',
      ownerRole: 'engineer',
      targets: [target],
      period,
      currency: 'KRW',
      costBasis: 'cash',
      outcomeDefinitionRevisionId: null,
      requirementRevisionId: null,
      costBoundaryRevisionId: null,
      deadline: null,
      reviewPolicyRevisionId: null,
      constraints: [],
      baselineKey: 'base',
      candidates: ['base', 'plan'].map((key) => ({
        key,
        name: `B ${key}`,
        changeType: 'human' as const,
        period,
        costCoverage: 'direct_only' as const,
        missingCostFields: [],
        qualityRatio: null,
        outcome: { status: 'unknown' as const, reasonCode: 'DEMO_OUTCOME_UNCONFIRMED' },
        components: [
          {
            target,
            execution: null,
            period,
            humanMinutes: '4800',
            costLines: [
              {
                economicEventKey: `PF-Q4-B-${key}`,
                sourceLineKey: 'PF-Q4-B',
                recognitionBasis: 'cash' as const,
                period,
                inclusion: 'included' as const,
                exclusionReason: null,
                includedInEconomicEventKey: null,
                cost: {
                  status: 'calculated' as const,
                  value: { amount: '5000000', currency: 'KRW' },
                },
              },
            ],
          },
        ],
        assumptions: [
          {
            field: 'cost_and_labor',
            statement: 'PF-Q4 B 합성 가정이며 실제 지출·실현 성과가 아닙니다.',
          },
        ],
        evidence: [
          {
            scope: 'public' as const,
            dataType: 'synthetic_fixture' as const,
            revisionId: 'PF-Q4-B-demo-v1',
            applicabilityRevisionId: 'PF-Q4-demo-only-v1',
          },
        ],
      })),
    },
  })
  const input = {
    scope: crossScope,
    caseId: fixedCase.decisionCase.id,
    expectedCaseRevisionId: fixedCase.revision.id,
  }
  const preview = await decisions.preview(crossContext, input),
    evaluation = await decisions.freeze(crossContext, {
      ...input,
      previewFingerprint: preview.previewFingerprint,
      logicalCommandId: randomUUID(),
    })
  const choice = {
    ...review.choices[0]!,
    id: randomUUID(),
    caseRevisionId: fixedCase.revision.id,
    alternativeRevisionId: fixedCase.alternatives[1]!.id,
    evaluationRunId: evaluation.id,
    evaluationFingerprint: evaluation.document.fingerprint,
    dependsOnChoiceIds: [],
  }
  return {
    ...review.fields,
    name: 'PF-Q4 A/B+C+S 합성 조합',
    choices: [review.choices[0]!, choice, review.choices[1]!, review.choices[2]!],
    constraints: [
      ...review.fields.constraints,
      { id: randomUUID(), kind: 'quality' as const, choiceId: choice.id, minimumRatio: '0.9' },
    ],
  }
}
