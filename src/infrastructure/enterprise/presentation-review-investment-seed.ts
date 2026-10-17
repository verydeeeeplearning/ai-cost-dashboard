import 'server-only'
import { z } from 'zod'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import type { OutcomeDefinitionRevision } from '@/domain/enterprise/outcome-definition'
import type { WorkloadRequirementRevision } from '@/domain/enterprise/workload-requirement'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import type { DecisionCandidateInputDto } from '@/application/enterprise/dtos/decisions'
import { PlatformError } from '@/application/platform/platform-errors'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import { createEnterpriseInvestmentRoutes } from '@/infrastructure/http/routes/enterprise-investments-api'
import { businessServiceSchema } from '@/infrastructure/persistence/business-service-schema'
import {
  portfolioRevisionSchema,
  portfolioAuthorizationSchema,
  budgetCommitmentLinkSchema,
} from '@/infrastructure/persistence/enterprise-investment-schema'
import { portfolioEvaluationDocumentSchema } from '@/infrastructure/persistence/enterprise-portfolio-evaluation-schema'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { seedPresentationDecision } from './presentation-decision-seed'
import type { ProjectApiDependencies } from '@/infrastructure/http/routes/project-api'
import { seedPresentationProjectBudget } from './presentation-project-budget-seed'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { Decimal } from '@/domain/value-objects/decimal'
import { projectBaselineMappingRevisionSchema } from '@/infrastructure/persistence/enterprise-investment-schema'
import {
  seedPresentationTcaEvaluation,
  presentationTcaLedgerViewSchema,
  type PresentationTcaSeedDependencies,
} from './presentation-tca-seed'

/** 직접비 조합과 구분되는, 모든 비용 범주를 명시한 승인 사례입니다. */
export async function seedPresentationReviewInvestment(
  deps: PresentationTcaSeedDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  projectDeps: ProjectApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly service: PresentationSeedReceipt['services'][number]
    readonly definition: OutcomeDefinitionRevision
    readonly requirement: WorkloadRequirementRevision
  },
) {
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const organizationId = input.organizationId.toLowerCase()
  const period = input.definition.period
  const projectBudget = await seedPresentationProjectBudget(
    projectDeps,
    deps.createDefaultScenario,
    input,
  )
  const budgetAmount = projectBudget.baseline.snapshot.periods[0]!.amount
  if (Decimal.parse(budgetAmount).compare(Decimal.parse('7500')) < 0)
    throw new PlatformError('VALIDATION_FAILED', '승인 예산이 검토한 전체 계획 비용보다 작습니다.')
  const target = {
    type: 'service' as const,
    serviceId: input.service.entityId,
    serviceRevisionId: input.service.revisionId,
  }
  const amounts = {
    model_api: '3000',
    ai_seats: '100',
    compute: '200',
    facility_energy: '100',
    data_search: '300',
    platform: '200',
    personnel: '2000',
    security_controls: '500',
    model_development: '500',
    change_management: '300',
    maintenance_support: '300',
  }
  const source = await seedPresentationAssumptionEvidence(evidenceDeps, {
    ...input,
    key: 'CS-J03:all-costs',
    title: '사내 검색 도입의 비용 범위와 한도',
    unit: 'USD',
    population: input.definition.populationId,
    boundary: JSON.stringify({
      period,
      alternative: amounts,
      baseline: { ...amounts, model_api: '3500', personnel: '2500' },
      outcome: { demand: '600000', baseline: '570000', alternative: '576000' },
      humanMinutes: { baseline: '12000', alternative: '10000' },
      limit: budgetAmount,
      budgetBaselineId: projectBudget.baseline.id,
      budgetInterpretation:
        '첫 연도 승인 한도 전체를 분기 업무의 재원으로 예약합니다. 예상 지출은 별도 11개 범주 계획이며 예약액과 같다는 뜻이 아닙니다.',
      recognition: '명시한 분기 비용의 예정 현금 가정. 실제 지급·실현 ROI·회계 승인 아님',
    }),
    target: {
      type: 'business_service',
      entityId: input.service.entityId,
      revisionId: input.service.revisionId,
    },
  })
  const base = `/api/organizations/${organizationId}/enterprise`
  const tcaRoutes = createEnterpriseTcaLedgerRoutes(deps)
  const ledgers = []
  const variants = [{ ...amounts, model_api: '3500', personnel: '2500' }, amounts]
  for (const [index, values] of variants.entries()) {
    const boundary = {
      target,
      period,
      reportingCurrency: 'USD',
      recognitionBasis: 'nominal_cash',
      taxonomyVersion: 'tca-taxonomy/1',
      taxPolicy: 'exclude',
      fxPolicyRevisionId: null,
      allocationPolicyRevisionId: null,
      categoryScope: TCA_CATEGORIES.map((categoryId) => ({
        categoryId,
        status: 'included',
        reason: null,
        ownerRole: '도입 검토 담당',
      })),
      expectedInputs: TCA_CATEGORIES.map((categoryId) => ({
        key: categoryId,
        categoryId,
        required: true,
      })),
    }
    const legacy = {
      model_api: 'compute',
      ai_seats: 'software',
      compute: 'compute',
      facility_energy: 'facility',
      data_search: 'compute',
      platform: 'software',
      personnel: 'personnel',
      security_controls: 'software',
      model_development: 'personnel',
      change_management: 'personnel',
      maintenance_support: 'maintenance',
    }
    const lines = TCA_CATEGORIES.map((categoryId) => ({
      sourceLineKey: categoryId,
      categoryId,
      legacyComponent: legacy[categoryId],
      tags: ['presentation-full-cost/CS-J03'],
      chargeType: 'charge',
      originalAmount: {
        status: 'calculated',
        value: { amount: values[categoryId], currency: 'USD' },
      },
      fx: null,
      quantity: null,
      rate: null,
      rateUnitQuantity: null,
      servicePeriod: period,
      cashDate: period.start,
      recognitionPolicy: 'as_reported',
      recurrence: 'one_time',
      inclusion: 'separate',
      includedInLineKey: null,
      scope: { kind: 'unallocated' },
      ownerRole: '도입 검토 담당',
      taxRecoverable: null,
      evidence: [source.ref],
      assumptions: [
        '모든 비용 범주에 명시한 예정 현금 가정이며 미확인 비용을 0으로 채우지 않습니다.',
      ],
    }))
    const ledger = presentationTcaLedgerViewSchema.parse(
      await commands.send(
        tcaRoutes.tcaLedgerCreate,
        `${base}/tca-ledgers`,
        { organizationId },
        { dataMode: 'demo', boundary, lines },
        'review-full-cost',
        String(index),
      ),
    )
    const evaluation = await seedPresentationTcaEvaluation(deps, {
      ...input,
      key: `CS-J03:${index}`,
      ledger,
    })
    ledgers.push({ ledger, evaluation })
  }
  const candidates: DecisionCandidateInputDto[] = variants.map((values, index) => ({
    key: index === 0 ? 'baseline' : 'alternative',
    name: index === 0 ? '현재 운영 유지' : '검색 기반 개선',
    changeType: index === 0 ? 'defer' : 'hybrid',
    period,
    costCoverage: 'full_tca',
    missingCostFields: [],
    qualityRatio: index === 0 ? '0.95' : '0.96',
    outcome: {
      status: 'calculated',
      quantity: {
        value: index === 0 ? '570000' : '576000',
        unit: input.definition.unit,
        period,
        populationId: input.definition.populationId,
      },
      definitionRevisionId: input.definition.id,
      cohortComplete: true,
      measurementKind: 'joint_quality_slo',
    },
    components: [
      {
        target,
        execution: null,
        period,
        humanMinutes: index === 0 ? '12000' : '10000',
        costLines: TCA_CATEGORIES.map((category) => ({
          economicEventKey: `j03-${index}-${category}`,
          sourceLineKey: category,
          recognitionBasis: 'cash',
          period,
          inclusion: 'included',
          exclusionReason: null,
          includedInEconomicEventKey: null,
          cost: { status: 'calculated', value: { amount: values[category], currency: 'USD' } },
        })),
      },
    ],
    assumptions: [
      {
        field: 'costCoverage',
        statement:
          '11개 비용 범주를 모두 명시한 계획입니다. 각 원장의 현금 가정·완료 정의를 보존하며 실제 지급을 뜻하지 않습니다.',
      },
    ],
    evidence: [source.ref],
  }))
  const decision = await seedPresentationDecision(deps, {
    ...input,
    key: 'CS-J03:decision',
    fields: {
      name: '사내 검색 도입 검토',
      purpose: '전체 비용 범위를 확인한 투자 한도와 예산 배정 검토',
      decisionType: 'investment',
      ownerRole: '도입 검토 담당',
      targets: [target],
      period,
      currency: 'USD',
      costBasis: 'cash',
      outcomeDefinitionRevisionId: input.definition.id,
      requirementRevisionId: input.requirement.id,
      costBoundaryRevisionId: ledgers[1]!.ledger.boundary.id,
      deadline: null,
      reviewPolicyRevisionId: null,
      constraints: [],
      baselineKey: 'baseline',
      candidates,
    },
  })
  const uuid = async (key: string) => {
    const h = await commands.stable('review-investment', key)
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
  }
  const choiceId = await uuid('choice')
  const routes = createEnterpriseInvestmentRoutes(deps)
  const alternative = decision.alternatives.find((row) => row.name === '검색 기반 개선')!
  const portfolio = z
    .object({ identity: businessServiceSchema, revision: portfolioRevisionSchema })
    .parse(
      await commands.send(
        routes.portfolioCreate,
        `${base}/portfolios`,
        { organizationId },
        {
          dataMode: 'demo',
          fields: {
            name: '사내 검색 도입 한도',
            purpose: '전체 비용 범위의 계획을 별도 선택·한도 승인·예산 예약으로 구분합니다.',
            period,
            currency: 'USD',
            baselineRevisionId: null,
            choices: [
              {
                id: choiceId,
                caseRevisionId: decision.revision.id,
                alternativeRevisionId: alternative.id,
                evaluationRunId: decision.evaluation.id,
                evaluationFingerprint: decision.evaluation.document.fingerprint,
                startsAt: period.start,
                readyAt: period.start,
                scale: '1',
                laborRoleId: 'operator',
                required: true,
                dependsOnChoiceIds: [],
                exclusiveGroupId: null,
                resourceUsageRevisionIds: [],
              },
            ],
            selectedChoiceIds: [choiceId],
            resourcePoolRevisionIds: [],
            constraints: [
              {
                id: await uuid('cash'),
                kind: 'cash',
                period,
                limit: { amount: budgetAmount, currency: 'USD' },
                costScope: 'full_tca',
              },
              {
                id: await uuid('labor'),
                kind: 'human_minutes',
                period,
                roleId: 'operator',
                limit: '12000',
              },
            ],
          },
        },
        'review-portfolio',
        'CS-J03',
      ),
    )
  const params = { organizationId, portfolioId: portfolio.identity.id }
  const fixed = { dataMode: 'demo', revisionId: portfolio.revision.id }
  const preview = portfolioEvaluationDocumentSchema.parse(
    await commands.send(
      routes.portfolioPreview,
      `${base}/portfolios/${params.portfolioId}/previews`,
      params,
      fixed,
      'review-portfolio-preview',
      'CS-J03',
    ),
  )
  const evaluation = z.object({ id: z.uuid(), document: portfolioEvaluationDocumentSchema }).parse(
    await commands.send(
      routes.portfolioFreeze,
      `${base}/portfolios/${params.portfolioId}/evaluations`,
      params,
      {
        ...fixed,
        expectedGeneration: portfolio.identity.generation,
        previewFingerprint: preview.fingerprint,
      },
      'review-portfolio-freeze',
      'CS-J03',
    ),
  )
  const fixedEvaluation = {
    dataMode: 'demo',
    evaluationRunId: evaluation.id,
    fingerprint: evaluation.document.fingerprint,
  }
  const selected = z
    .object({ id: z.uuid() })
    .passthrough()
    .parse(
      await commands.send(
        routes.portfolioDecide,
        `${base}/portfolios/${params.portfolioId}/decisions`,
        params,
        {
          ...fixedEvaluation,
          disposition: 'selected',
          reason: '명시한 전체 비용 범위에서 조합을 선택합니다. 한도 승인은 별도입니다.',
          expectedCurrentDecisionId: null,
        },
        'review-portfolio-select',
        'CS-J03',
      ),
    )
  const authorization = portfolioAuthorizationSchema.parse(
    await commands.send(
      routes.portfolioAuthorize,
      `${base}/portfolios/${params.portfolioId}/authorizations`,
      params,
      {
        ...fixedEvaluation,
        decisionRecordId: selected.id,
        expectedCurrentAuthorizationId: null,
        limit: { amount: budgetAmount, currency: 'USD' },
        budgetBasis: 'cash',
        reason:
          '전체 계획 비용을 확인하고 첫 연도 승인 예산을 재원 한도로 승인합니다. 예상 지출과 재원 예약을 구분합니다.',
        conditions: ['실제 지급과 프로젝트 예산 연결은 별도 명령입니다.'],
      },
      'review-portfolio-authorization',
      'CS-J03',
    ),
  )
  const { link: budgetReservation } = z.object({ link: budgetCommitmentLinkSchema }).parse(
    await commands.send(
      routes.portfolioBudget,
      `${base}/portfolios/${params.portfolioId}/budget-links`,
      params,
      {
        dataMode: 'demo',
        command: 'reserve',
        expectedAuthorizationId: authorization.id,
        allocationId: await uuid('allocation'),
        expectedCurrentLinkId: null,
        amount: { amount: budgetAmount, currency: 'USD' },
      },
      'review-budget-reserve',
      'CS-J03',
    ),
  )
  const selectedPeriodIds = [projectBudget.baseline.snapshot.periods[0]!.periodId]
  const interpretation =
    '장기 전망의 첫 연도 승인 한도를 분기 업무 배정의 재원 상한으로 사용합니다. 연간 비용을 분기 지출로 환산하거나 나누지 않으며 실제 지급과 구분합니다.'
  const mappingSource = await seedPresentationAssumptionEvidence(evidenceDeps, {
    ...input,
    key: 'CS-J03:budget-mapping',
    title: '승인 예산과 분기 배정의 해석',
    unit: 'USD',
    population: input.definition.populationId,
    boundary: canonicalJson({
      baselineId: projectBudget.baseline.id,
      sourceSnapshot: projectBudget.baseline.snapshot,
      selectedPeriodIds,
      period,
      budgetBasis: 'cash',
      interpretation,
    }),
    target: {
      type: 'business_service',
      entityId: input.service.entityId,
      revisionId: input.service.revisionId,
    },
  })
  const { revision: mapping } = z.object({ revision: projectBaselineMappingRevisionSchema }).parse(
    await commands.send(
      routes.baselineMappingCreate,
      `${base}/baseline-mappings`,
      { organizationId },
      {
        dataMode: 'demo',
        fields: {
          baselineId: projectBudget.baseline.id,
          projectId: projectBudget.project.id,
          sourceSnapshotHash: await deps.hasher.sha256Hex(
            canonicalJson(projectBudget.baseline.snapshot),
          ),
          selectedPeriodIds,
          period,
          budgetBasis: 'cash',
          interpretation,
          evidence: [mappingSource.ref],
        },
      },
      'review-budget-mapping',
      'CS-J03',
    ),
  )
  const { link: budgetLink } = z.object({ link: budgetCommitmentLinkSchema }).parse(
    await commands.send(
      routes.portfolioBudget,
      `${base}/portfolios/${params.portfolioId}/budget-links`,
      params,
      {
        dataMode: 'demo',
        command: 'link',
        expectedAuthorizationId: authorization.id,
        allocationId: budgetReservation.allocationId,
        expectedCurrentLinkId: budgetReservation.id,
        baselineId: projectBudget.baseline.id,
        projectId: projectBudget.project.id,
        periodMappingRevisionId: mapping.id,
      },
      'review-budget-link',
      'CS-J03',
    ),
  )
  return {
    decision,
    ledgers,
    portfolio,
    evaluation,
    selected,
    authorization,
    budgetReservation,
    projectBudget,
    mapping,
    mappingSource,
    budgetLink,
  }
}
