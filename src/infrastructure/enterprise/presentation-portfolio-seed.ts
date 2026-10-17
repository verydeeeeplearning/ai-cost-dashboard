import 'server-only'
import { z } from 'zod'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import type {
  DecisionCandidateInputDto,
  DecisionTargetInputDto,
} from '@/application/enterprise/dtos/decisions'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { PlatformError } from '@/application/platform/platform-errors'
import { businessServiceSchema } from '@/infrastructure/persistence/business-service-schema'
import { portfolioRevisionSchema } from '@/infrastructure/persistence/enterprise-investment-schema'
import { portfolioEvaluationDocumentSchema } from '@/infrastructure/persistence/enterprise-portfolio-evaluation-schema'
import {
  createEnterpriseInvestmentRoutes,
  type EnterpriseInvestmentApiDependencies,
} from '@/infrastructure/http/routes/enterprise-investments-api'
import type { EnterpriseEvidenceApiDependencies } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { readPresentationDataset } from './presentation-case-catalog'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import { seedPresentationDecision } from './presentation-decision-seed'
import type { seedPresentationResourceCases } from './presentation-resource-seed'
import { seedPresentationInvestmentCash } from './presentation-investment-cash-seed'

export async function seedPresentationPortfolioCases(
  deps: EnterpriseInvestmentApiDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
    readonly resources: Awaited<ReturnType<typeof seedPresentationResourceCases>>
  },
) {
  const dataset = readPresentationDataset()
  if (!deps.idempotency || input.datasetVersion !== dataset.version)
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const organizationId = input.organizationId.toLowerCase()
  const services = new Map(input.services.map((row) => [row.key, row]))
  if (input.services.length !== 12 || services.size !== 12)
    throw new PlatformError('INTEGRITY_VIOLATION')
  const shared = input.resources.find((row) => row.catalogKey === 'CS-D04')
  if (!shared) throw new PlatformError('NOT_FOUND')
  const period = dataset.planningPeriod
  const actor = await deps.currentActor.current()
  const actualShared = await deps.unitOfWork.readSnapshot(async (tx) => {
    await tx.currentAccess.requireReadAccess({ actor, organizationId, action: 'enterprise.read' })
    const value = await tx.resources.getRevision(input, shared.pool.revision.id)
    if (!value || value.entityId !== shared.pool.identity.id) throw new PlatformError('NOT_FOUND')
    return value
  })
  const common: { key: string; decision: Awaited<ReturnType<typeof seedPresentationDecision>> }[] =
    []
  for (const [key, serviceKey, title, amount, minutes] of [
    ['A', 'U03', '영업 문서 자동화 A', '3000000', '3000'],
    ['B', 'U02', '사내 검색 개선 B', '4000000', '4200'],
    ['C', 'U04', '개발 지원 개선 C', '5000000', '3600'],
    ['S', 'U02', '검색·개발 공유 기반 S', null, '1200'],
    ['X', 'U08', '인사 안내 도입 방식', '8000000', '4800'],
    ['L', 'U12', '장기 구축 투자 검토', '10000000', null],
  ] as const) {
    const service = services.get(serviceKey)
    if (!service) throw new PlatformError('NOT_FOUND')
    const serviceTarget: DecisionTargetInputDto = {
      type: 'service',
      serviceId: service.entityId,
      serviceRevisionId: service.revisionId,
    }
    const target: DecisionTargetInputDto =
      key === 'S'
        ? {
            type: 'resource',
            resourceId: actualShared.entityId,
            resourceRevisionId: actualShared.id,
          }
        : serviceTarget
    const fixed = await seedPresentationAssumptionEvidence(evidenceDeps, {
      ...input,
      key: `portfolio-input:${key}`,
      title,
      unit: 'KRW/person_minute',
      population: `investment:${key}`,
      boundary: JSON.stringify({
        period,
        directInvestmentCash: amount,
        role: 'operator',
        humanMinutes: minutes,
        sharedResourceRevisionId: key === 'S' ? actualShared.id : null,
        scope: '직접 투자 지출과 도입 공수. 운영 TCA·품질·매출은 별도 확인합니다.',
      }),
      target:
        key === 'S'
          ? { type: 'resource_pool', entityId: actualShared.entityId, revisionId: actualShared.id }
          : {
              type: 'business_service',
              entityId: service.entityId,
              revisionId: service.revisionId,
            },
    })
    const candidate = (
      candidateKey: string,
      name: string,
      cost: string | null,
      human: string | null,
    ): DecisionCandidateInputDto => ({
      key: candidateKey,
      name,
      changeType:
        candidateKey === 'baseline'
          ? 'defer'
          : key === 'L' || (key === 'X' && candidateKey === 'build')
            ? 'self_hosted'
            : key === 'X'
              ? 'saas'
              : key === 'S'
                ? 'hybrid'
                : 'api',
      period,
      costCoverage: 'direct_only',
      missingCostFields: [],
      qualityRatio: null,
      outcome: { status: 'unknown', reasonCode: 'INVESTMENT_OUTCOME_UNCONFIRMED' },
      components: [
        {
          target,
          execution: null,
          period,
          humanMinutes: human,
          costLines:
            cost === null
              ? []
              : [
                  {
                    economicEventKey: `investment-${key}-${candidateKey}`,
                    sourceLineKey: `investment-${key}-${candidateKey}`,
                    recognitionBasis: 'cash',
                    period,
                    inclusion: 'included',
                    exclusionReason: null,
                    includedInEconomicEventKey: null,
                    cost: { status: 'calculated', value: { amount: cost, currency: 'KRW' } },
                  },
                ],
        },
      ],
      assumptions: [
        {
          field: 'costCoverage',
          statement:
            '직접 투자 지출과 도입 공수의 계획입니다. 운영 TCA와 확정 성과는 포함하지 않습니다.',
        },
      ],
      evidence: [fixed.ref],
    })
    const decision = await seedPresentationDecision(deps, {
      ...input,
      key: `portfolio:${key}`,
      fields: {
        name: title,
        purpose: '투자 조합의 고정 후보와 직접 지출·공수 검토',
        decisionType: 'investment',
        ownerRole: '투자 검토 담당',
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
        baselineKey: 'baseline',
        candidates: [
          candidate('baseline', '신규 투자 보류', '0', '0'),
          candidate('invest', key === 'X' ? '외부 구매안' : title, amount, minutes),
          ...(key === 'X' ? [candidate('build', '자체 구축안', '12000000', '7200')] : []),
        ],
      },
    })
    common.push({ key, decision })
  }
  const choiceIds = new Map<string, string>()
  for (const row of common) {
    const h = await commands.stable('portfolio-choice', row.key)
    choiceIds.set(
      row.key,
      `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`,
    )
  }
  const choice = (key: string, alternativeIndex = 1) => {
    const row = common.find((item) => item.key === key)!
    return {
      id: alternativeIndex === 2 ? row.decision.alternatives[2]!.id : choiceIds.get(key)!,
      caseRevisionId: row.decision.revision.id,
      alternativeRevisionId: row.decision.alternatives[alternativeIndex]!.id,
      evaluationRunId: row.decision.evaluation.id,
      evaluationFingerprint: row.decision.evaluation.document.fingerprint,
      startsAt: period.start,
      readyAt: period.start,
      scale: '1',
      laborRoleId: 'operator',
      required: false,
      dependsOnChoiceIds: ['B', 'C'].includes(key) ? [choiceIds.get('S')!] : [],
      exclusiveGroupId: key === 'X' ? 'people-service-adoption' : null,
      resourceUsageRevisionIds: [],
    }
  }
  const routes = createEnterpriseInvestmentRoutes(deps)
  const base = `/api/organizations/${organizationId}/enterprise/portfolios`
  const prepared = []
  for (const definition of dataset.cases.filter((row) => row.family === 'F')) {
    const key = definition.key
    const exclusive = key === 'CS-F05'
    const longTerm = key === 'CS-F06'
    const choices = longTerm
      ? [choice('L')]
      : exclusive
        ? [choice('X'), choice('X', 2)]
        : ['A', 'B', 'C', 'S'].map((k) => choice(k))
    const uuid = async (kind: string) => {
      const h = await commands.stable(kind, key)
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`
    }
    const cashConstraintId = await uuid('portfolio-cash-constraint')
    const laborConstraintId = await uuid('portfolio-labor-constraint')
    const portfolio = z
      .strictObject({ identity: businessServiceSchema, revision: portfolioRevisionSchema })
      .parse(
        await commands.send(
          routes.portfolioCreate,
          base,
          { organizationId },
          {
            dataMode: 'demo',
            fields: {
              name: definition.title,
              purpose: definition.conditionSummary,
              period,
              currency: 'KRW',
              baselineRevisionId: null,
              choices,
              selectedChoiceIds: longTerm
                ? [choiceIds.get('L')!]
                : exclusive
                  ? [choices[0]!.id]
                  : (key === 'CS-F04' ? ['B', 'C'] : ['B', 'C', 'S']).map((k) => choiceIds.get(k)!),
              resourcePoolRevisionIds: exclusive || longTerm ? [] : [actualShared.id],
              constraints: [
                {
                  id: cashConstraintId,
                  kind: 'cash',
                  period,
                  limit: { amount: key === 'CS-F02' ? '10000000' : '12000000', currency: 'KRW' },
                  costScope: 'direct_only',
                },
                {
                  id: laborConstraintId,
                  kind: 'human_minutes',
                  period,
                  roleId: 'operator',
                  limit: key === 'CS-F03' ? '7200' : '9600',
                },
              ],
            },
          },
          'portfolio',
          key,
        ),
      )
    if (
      portfolio.revision.organizationId !== organizationId ||
      portfolio.revision.dataMode !== 'demo' ||
      portfolio.identity.id !== portfolio.revision.entityId
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const params = { organizationId, portfolioId: portfolio.identity.id }
    const body = { dataMode: 'demo', revisionId: portfolio.revision.id }
    const preview = portfolioEvaluationDocumentSchema.parse(
      await commands.send(
        routes.portfolioPreview,
        `${base}/${portfolio.identity.id}/previews`,
        params,
        body,
        'portfolio-preview',
        key,
      ),
    )
    const evaluation = z
      .object({
        id: z.uuid(),
        organizationId: z.uuid(),
        dataMode: z.literal('demo'),
        portfolioRevisionId: z.uuid(),
        document: portfolioEvaluationDocumentSchema,
      })
      .parse(
        await commands.send(
          routes.portfolioFreeze,
          `${base}/${portfolio.identity.id}/evaluations`,
          params,
          {
            ...body,
            expectedGeneration: portfolio.identity.generation,
            previewFingerprint: preview.fingerprint,
          },
          'portfolio-evaluation',
          key,
        ),
      )
    if (
      evaluation.organizationId !== organizationId ||
      evaluation.portfolioRevisionId !== portfolio.revision.id
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const cashFlow = longTerm
      ? await seedPresentationInvestmentCash(deps, evidenceDeps, {
          ...input,
          service: services.get('U12')!,
          portfolio: { entityId: portfolio.identity.id, revisionId: portfolio.revision.id },
        })
      : undefined
    prepared.push({
      catalogKey: key,
      serviceId: services.get(definition.serviceKey)!.entityId,
      period,
      portfolio,
      evaluation,
      cashConstraintId,
      laborConstraintId,
      cashFlow,
    })
  }
  return prepared
}
