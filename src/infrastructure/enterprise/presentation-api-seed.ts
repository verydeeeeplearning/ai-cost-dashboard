import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionCandidateInputDto } from '@/application/enterprise/dtos/decisions'
import type { EnterpriseEvidenceRef, EnterpriseScope } from '@/domain/enterprise/context'
import type { PresentationSeedReceipt } from '@/application/enterprise/dtos/presentation-cases'
import type { ObservedApiCostInput } from '@/application/enterprise/use-cases/preview-observed-api-cost'
import type { PresentationApiEdit } from '@/application/enterprise/dtos/presentation-api-edit'
import { enterpriseCostFromDto } from '@/application/enterprise/mappers/alternative'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import type { TcaAssumptionLineFields, TcaBoundaryFields } from '@/application/tca/ledger-commands'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import { TCA_LEGACY_COMPONENTS } from '@/domain/tca/cost-line'
import {
  createPublicEconomicReferenceRoutes,
  type PublicEconomicReferenceApiDependencies,
} from '@/infrastructure/http/routes/enterprise-public-economic-references-api'
import { createPublicEconomicBootstrapRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-bootstrap-api'
import {
  createEnterpriseEvidenceRoutes,
  type EnterpriseEvidenceApiDependencies,
} from '@/infrastructure/http/routes/enterprise-evidence-api'
import {
  createEnterpriseDecisionRoutes,
  type EnterpriseDecisionApiDependencies,
} from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import { enterpriseApplicabilityRevisionSchema } from '@/infrastructure/persistence/enterprise-evidence-schema'
import { parseDecisionWorkflowEvaluation } from '@/infrastructure/persistence/decision-workflow-evaluation-schema'
import { readPresentationDataset } from './presentation-case-catalog'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import { seedPresentationDecisionDraft } from './presentation-decision-seed'
import {
  presentationTcaLedgerViewSchema,
  seedPresentationTcaEvaluation,
  type PresentationTcaSeedDependencies,
} from './presentation-tca-seed'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const previewSchema = z.object({
  policy: z.literal('observed_snapshot/1'),
  fingerprint: hash,
  volume: z.object({ input: z.string(), output: z.string() }),
  billing: z.object({
    cacheReadShare: z.string(),
    cacheWriteShare: z.string(),
    batchShare: z.string(),
  }),
  cacheTtlSeconds: z.number().nullable(),
  references: z.array(
    z.object({
      kind: z.literal('api_price'),
      revisionId: z.string(),
      itemId: z.string(),
      expectedNormalizedHash: hash,
    }),
  ),
  metadata: z.array(z.object({ sourceRevisionId: z.uuid() }).passthrough()),
  cost: z.object({
    status: z.literal('calculated'),
    value: z.object({ amount: z.string(), currency: z.literal('USD') }),
  }),
  evidence: z.unknown(),
  limitations: z.array(z.string()),
  persisted: z.literal(false),
  actualCallExecuted: z.literal(false),
})
type Variant = {
  readonly key: string
  readonly name: string
  readonly model: 'claude-haiku-4-5' | 'claude-sonnet-4-6'
  readonly input: string
  readonly output: string
  readonly cache?: true
  readonly batch?: true
  readonly qualityRatio?: string
  readonly responseTime?: DecisionCandidateInputDto['responseTime']
}
const definitions: {
  readonly key: string
  readonly serviceKey: string
  readonly requests: string
  readonly variants: readonly Variant[]
}[] = [
  {
    key: 'CS-A06',
    serviceKey: 'U06',
    requests: '8000',
    variants: [
      {
        key: 'lower-cost',
        name: '낮은 비용 · 기준 미달 가정',
        model: 'claude-haiku-4-5',
        input: '3000',
        output: '500',
        qualityRatio: '0.90',
        responseTime: { valueMs: '4000', statistic: 'p95', coverage: 'complete_lifecycle' },
      },
      {
        key: 'meets-targets',
        name: '품질·응답 목표 충족 가정',
        model: 'claude-sonnet-4-6',
        input: '3000',
        output: '500',
        qualityRatio: '0.98',
        responseTime: { valueMs: '2500', statistic: 'p95', coverage: 'complete_lifecycle' },
      },
    ],
  },
  {
    key: 'CS-A01',
    serviceKey: 'U01',
    requests: '2000',
    variants: [
      {
        key: 'haiku',
        name: 'Haiku 4.5 · 일반 처리',
        model: 'claude-haiku-4-5',
        input: '3000',
        output: '500',
      },
      {
        key: 'sonnet',
        name: 'Sonnet 4.6 · 일반 처리',
        model: 'claude-sonnet-4-6',
        input: '3000',
        output: '500',
      },
    ],
  },
  {
    key: 'CS-A03',
    serviceKey: 'U03',
    requests: '5000',
    variants: [
      {
        key: 'short',
        name: '입력 3,000토큰',
        model: 'claude-sonnet-4-6',
        input: '3000',
        output: '1000',
      },
      {
        key: 'long',
        name: '입력 30,000토큰',
        model: 'claude-sonnet-4-6',
        input: '30000',
        output: '1000',
      },
    ],
  },
  {
    key: 'CS-A04',
    serviceKey: 'U04',
    requests: '30000',
    variants: [
      {
        key: 'before',
        name: '캐시 적용 전',
        model: 'claude-haiku-4-5',
        input: '10000',
        output: '1000',
      },
      {
        key: 'after',
        name: '캐시 읽기 60%·쓰기 10%',
        model: 'claude-haiku-4-5',
        input: '10000',
        output: '1000',
        cache: true,
      },
    ],
  },
  {
    key: 'CS-A05',
    serviceKey: 'U05',
    requests: '12000',
    variants: [
      {
        key: 'standard',
        name: '즉시 처리 계획',
        model: 'claude-haiku-4-5',
        input: '3000',
        output: '500',
      },
      {
        key: 'batch',
        name: '24시간 내 결과 확인 계획',
        model: 'claude-haiku-4-5',
        input: '3000',
        output: '500',
        batch: true,
      },
    ],
  },
]

/** 일반·긴 입력·캐시·배치의 원시 계획을 정상 API/TCA/workflow에 연결합니다. GPU·품질 검증은 별도입니다. */
export async function seedPresentationApiCases(
  deps: EnterpriseDecisionApiDependencies & PresentationTcaSeedDependencies,
  publicDeps: PublicEconomicReferenceApiDependencies,
  evidenceDeps: EnterpriseEvidenceApiDependencies,
  captureDeps: Parameters<typeof createPublicEconomicBootstrapRoutes>[0],
  input: EnterpriseScope & {
    readonly sessionId: string
    readonly datasetVersion: string
    readonly origin: string
    readonly services: PresentationSeedReceipt['services']
    readonly commandNamespace?: string
    readonly edit?: { readonly catalogKey: string; readonly inputs: PresentationApiEdit }
  },
) {
  const dataset = readPresentationDataset()
  if (dataset.version !== input.datasetVersion) throw new PlatformError('NOT_FOUND')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const period = {
    start: '2026-10-01T00:00:00+09:00',
    end: '2026-11-01T00:00:00+09:00',
    timeZone: 'Asia/Seoul',
  }
  const base = `/api/organizations/${scope.organizationId}/enterprise`,
    params = { organizationId: scope.organizationId }
  const publicRoutes = createPublicEconomicReferenceRoutes(publicDeps),
    evidenceRoutes = createEnterpriseEvidenceRoutes(evidenceDeps),
    ledgerRoutes = createEnterpriseTcaLedgerRoutes(deps),
    decisions = createEnterpriseDecisionRoutes(deps)
  const cases = []
  const selectedDefinitions: typeof definitions = input.edit
    ? definitions
        .filter((d) => d.key === input.edit!.catalogKey)
        .map((d) => ({
          ...d,
          requests: input.edit!.inputs.requests,
          variants: [
            {
              key: 'before',
              name: '기준 모델 · 입력 ' + input.edit!.inputs.baselineInputTokens + '토큰',
              model: input.edit!.inputs.baselineModel,
              input: input.edit!.inputs.baselineInputTokens,
              output: input.edit!.inputs.outputTokens,
            },
            {
              key: 'after',
              name: '변경 모델 · 입력 ' + input.edit!.inputs.comparisonInputTokens + '토큰',
              model: input.edit!.inputs.comparisonModel,
              input: input.edit!.inputs.comparisonInputTokens,
              output: input.edit!.inputs.outputTokens,
              ...(input.edit!.inputs.cache ? { cache: true as const } : {}),
              ...(input.edit!.inputs.batch ? { batch: true as const } : {}),
            },
          ] satisfies readonly Variant[],
        }))
    : definitions
  if (input.edit && (selectedDefinitions.length !== 1 || !input.commandNamespace))
    throw new PlatformError('MALFORMED_REQUEST')
  for (const definition of [...selectedDefinitions].sort((a, b) => a.key.localeCompare(b.key))) {
    const service = input.services.find((row) => row.key === definition.serviceKey),
      catalog = dataset.cases.find((row) => row.key === definition.key)
    if (!service || !catalog || catalog.serviceKey !== definition.serviceKey)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const target = {
      type: 'service' as const,
      serviceId: service.entityId,
      serviceRevisionId: service.revisionId,
    }
    const candidates: DecisionCandidateInputDto[] = [],
      variants = []
    for (const variant of definition.variants) {
      const ref = (suffix: string) => ({
        kind: 'api_price' as const,
        revisionId: 'claude-api-2026-10-16',
        itemId: `${variant.model}:${suffix}`,
      })
      const request: Omit<ObservedApiCostInput, 'scope'> = {
        service: { entityId: service.entityId, revisionId: service.revisionId },
        period,
        requests: definition.requests,
        inputTokensPerRequest: variant.input,
        outputTokensPerRequest: variant.output,
        policy: 'observed_snapshot/1',
        billing: {
          cacheReadShare: variant.cache ? '0.6' : '0',
          cacheWriteShare: variant.cache ? '0.1' : '0',
          batchShare: variant.batch ? '1' : '0',
        },
        prices: {
          input: ref('input_token:standard'),
          output: ref('output_token:standard'),
          cache: variant.cache
            ? {
                read: ref('cache_read:standard'),
                write: ref('cache_write:standard:ttl300'),
                ttlSeconds: 300,
              }
            : null,
          batch: variant.batch
            ? { input: ref('input_token:batch'), output: ref('output_token:batch') }
            : null,
        },
      }
      const preview = previewSchema.parse(
        await commands.send(
          publicRoutes.apiCostPreview,
          `${base}/public-economic-references/api-cost-preview`,
          params,
          { dataMode: 'demo', ...request },
          'api-token-preview',
          `${definition.key}:${variant.key}`,
        ),
      )
      const own = await seedPresentationAssumptionEvidence(evidenceDeps, {
        ...input,
        key: `${definition.key}:${variant.key}:api-plan`,
        title: `${catalog.title} · ${variant.name}`,
        unit: 'USD',
        population: `${definition.serviceKey}:${dataset.version}:2026-10`,
        boundary: JSON.stringify({
          request,
          ...(variant.responseTime === undefined
            ? {}
            : {
                performanceAssumption: {
                  qualityRatio: variant.qualityRatio,
                  responseTime: variant.responseTime,
                  qualityCriterion: '검토 통과 비율 0.95 이상',
                  responseCriterion: '업무 요청 시작부터 최종 응답까지 p95 3000ms 이하',
                  actualModelMeasurement: false,
                },
              }),
          calculation: {
            fingerprint: preview.fingerprint,
            cost: preview.cost,
            volume: preview.volume,
            evidence: preview.evidence,
            references: preview.references,
          },
          scope:
            '입력·출력 토큰의 계획 비용만 포함합니다. 구축·인력·운영·품질·실제 청구와 전체 TCA는 확인하지 않습니다.',
          delivery: variant.batch
            ? { requestedDeadlineHours: 24, actualCompletionGuaranteed: false }
            : null,
          cachePopulation: variant.cache
            ? { readShare: '0.6', writeShare: '0.1', actualCacheHitVerified: false }
            : null,
        }),
        target: {
          type: 'business_service',
          entityId: service.entityId,
          revisionId: service.revisionId,
        },
      })
      const publicRefs: EnterpriseEvidenceRef[] = []
      for (const reference of preview.references) {
        const captured = z
          .object({
            id: z.uuid(),
            sourceRevisionId: z.uuid(),
            originalPageBytesPreserved: z.literal(false),
          })
          .parse(
            await commands.send(
              createPublicEconomicBootstrapRoutes(captureDeps).captureApiPrice,
              `${base}/public-economic-references/api-price-capture`,
              params,
              { dataMode: 'demo', reference },
              'api-price-capture',
              `${definition.key}:${variant.key}:${reference.itemId}`,
            ),
          )
        const applicability = enterpriseApplicabilityRevisionSchema.parse(
          await commands.send(
            evidenceRoutes.evidenceRecordApplicability,
            '/api/enterprise/evidence/applicability',
            {},
            {
              context: { scope: 'organization', ...scope },
              review: {
                evidenceContext: { scope: 'public' },
                evidenceRevisionId: captured.id,
                target: {
                  type: 'business_service',
                  entityId: service.entityId,
                  revisionId: service.revisionId,
                },
                status: 'compatible',
                reviewedAs: 'general_reference',
                differences: [
                  '고정 시점 공개 가격에 업무 사용량·캐시/배치 비중을 적용한 계획입니다. 가격 효력 기간·품질·실제 처리 시간은 확인하지 않습니다.',
                ],
                reason: '같은 업무의 계획 토큰 과금만 비교합니다.',
              },
            },
            'api-price-applicability',
            `${definition.key}:${variant.key}:${captured.id}`,
          ),
        )
        publicRefs.push({
          scope: 'public',
          dataType: 'official_price',
          revisionId: captured.id,
          applicabilityRevisionId: applicability.id,
        })
      }
      const evidence = [own.ref, ...publicRefs]
      const assumptions = [
        ...(variant.responseTime === undefined
          ? []
          : [
              {
                field: 'performance_basis',
                statement:
                  '검토 통과 비율과 전체 응답시간은 자체 계획 가정입니다. 실제 고객 품질·공급자 성능을 실측한 결과가 아닙니다.',
              },
            ]),
        {
          field: 'apiBillingScope',
          statement:
            '고정 공개 단가와 계획 사용량의 토큰 비용입니다. 구축·인력·운영·품질·실제 청구·전체 TCA를 포함하지 않습니다.',
        },
        {
          field: 'executionConditions',
          statement: variant.batch
            ? '24시간 내 결과 확인을 요구하는 계획이며 실제 배치 완료나 SLA를 보장하지 않습니다.'
            : variant.cache
              ? '캐시 읽기·쓰기 비중은 동일 요청 집단의 계획입니다. 실제 적중과 공급자의 최소 길이 충족을 별도로 확인해야 합니다.'
              : '모델 문맥 적합성과 업무 품질·응답시간은 이 가격 계산으로 확인하지 않습니다.',
        },
      ]
      const boundary: TcaBoundaryFields = {
        target,
        period,
        reportingCurrency: 'USD',
        recognitionBasis: 'period_cost',
        taxonomyVersion: 'tca-taxonomy/1',
        taxPolicy: 'exclude',
        fxPolicyRevisionId: null,
        allocationPolicyRevisionId: null,
        categoryScope: TCA_CATEGORIES.map((categoryId) => ({
          categoryId,
          status: categoryId === 'model_api' ? 'included' : 'excluded',
          reason:
            categoryId === 'model_api'
              ? null
              : 'API 토큰 계획 범위 밖입니다. 미확인 구축·인력·운영 원가를 0으로 간주하지 않습니다.',
          ownerRole: '업무·비용 검토',
        })),
        expectedInputs: [],
      }
      const line: TcaAssumptionLineFields = {
        sourceLineKey: `${definition.key}:${variant.key}:api-tokens`,
        categoryId: 'model_api',
        legacyComponent: TCA_LEGACY_COMPONENTS.model_api[0],
        tags: [`api-preview/${preview.fingerprint}`],
        chargeType: 'charge',
        originalAmount: enterpriseCostFromDto(preview.cost),
        fx: null,
        quantity: null,
        rate: null,
        rateUnitQuantity: null,
        servicePeriod: period,
        cashDate: null,
        recognitionPolicy: 'as_reported',
        recurrence: 'metered',
        inclusion: 'separate',
        includedInLineKey: null,
        scope: { kind: 'unallocated' },
        ownerRole: '업무·비용 검토',
        taxRecoverable: null,
        evidence,
        assumptions: assumptions.map((row) => row.statement),
      }
      const ledger = presentationTcaLedgerViewSchema.parse(
        await commands.send(
          ledgerRoutes.tcaLedgerCreate,
          `${base}/tca-ledgers`,
          params,
          investmentToJson({ dataMode: 'demo', boundary, lines: [line] }),
          'api-tca-ledger',
          `${definition.key}:${variant.key}`,
        ),
      )
      const evaluation = await seedPresentationTcaEvaluation(deps, {
        ...input,
        key: `${definition.key}:${variant.key}`,
        ledger,
      })
      candidates.push({
        key: variant.key,
        name: variant.name,
        changeType: 'api',
        period,
        costCoverage: 'direct_only',
        missingCostFields: [],
        qualityRatio: variant.qualityRatio ?? null,
        ...(variant.responseTime === undefined ? {} : { responseTime: variant.responseTime }),
        outcome: { status: 'unknown', reasonCode: 'CUSTOMER_QUALITY_NOT_MEASURED' },
        components: [
          {
            target,
            execution: null,
            period,
            humanMinutes: null,
            costLines: [
              {
                economicEventKey: `${definition.key}:${variant.key}:api-tokens`,
                sourceLineKey: `${definition.key}:${variant.key}:api-tokens`,
                recognitionBasis: 'period_cost',
                period,
                inclusion: 'included',
                exclusionReason: null,
                includedInEconomicEventKey: null,
                cost: preview.cost,
              },
            ],
          },
        ],
        assumptions: [
          ...assumptions,
          ...(input.edit
            ? [
                ...Object.entries(input.edit.inputs).map(([field, value]) => ({
                  field: 'apiInput.' + field,
                  statement: String(value),
                })),
                { field: 'apiInput.catalogKey', statement: input.edit.catalogKey },
                { field: 'apiInput.sessionId', statement: input.sessionId },
              ]
            : []),
        ],
        evidence,
      })
      variants.push({
        key: variant.key,
        request,
        preview,
        source: own,
        tca: { ledger, evaluation },
      })
    }
    const constraintId = async (key: string) => {
      const h = await commands.stable('api-constraint', `${definition.key}:${key}`)
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
    }
    const draft = await seedPresentationDecisionDraft(deps, {
      ...input,
      key: definition.key,
      fields: {
        name: catalog.title,
        purpose: catalog.conditionSummary,
        decisionType: definition.key === 'CS-A03' ? 'demand' : 'operating_model',
        ownerRole: '업무·비용 검토',
        targets: [target],
        period,
        currency: 'USD',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: null,
        requirementRevisionId: null,
        costBoundaryRevisionId: null,
        deadline: null,
        reviewPolicyRevisionId: null,
        constraints:
          definition.key === 'CS-A06'
            ? [
                {
                  id: await constraintId('quality'),
                  kind: 'quality',
                  threshold: '0.95',
                  operator: 'gte',
                  required: true,
                },
                {
                  id: await constraintId('response'),
                  kind: 'response_time_ms',
                  statistic: 'p95',
                  threshold: '3000',
                  operator: 'lte',
                  required: true,
                },
              ]
            : [],
        baselineKey: definition.variants[0]!.key,
        candidates,
      },
    })
    const casePath = `${base}/decision-cases/${draft.decisionCase.id}`,
      caseParams = { ...params, caseId: draft.decisionCase.id }
    const body = {
      dataMode: 'demo',
      expectedCaseRevisionId: draft.revision.id,
      tcaEvaluations: variants.map((variant, index) => ({
        alternativeRevisionId: draft.alternatives.find(
          (row) => row.name === candidates[index]!.name,
        )!.id,
        runId: variant.tca.evaluation.id,
        fingerprint: variant.tca.evaluation.document.fingerprint,
      })),
    }
    const preview = z
      .object({ previewFingerprint: hash })
      .parse(
        await commands.send(
          decisions.decisionWorkflowPreview,
          `${casePath}/evaluations/workflow-preview`,
          caseParams,
          body,
          'api-workflow-preview',
          definition.key,
        ),
      )
    const fixed = z
      .object({ id: z.uuid(), caseRevisionId: z.uuid(), document: z.unknown() })
      .parse(
        await commands.send(
          decisions.decisionWorkflowFreeze,
          `${casePath}/evaluations/workflow`,
          caseParams,
          { ...body, previewFingerprint: preview.previewFingerprint },
          'api-workflow-freeze',
          definition.key,
        ),
      )
    cases.push({
      catalogKey: definition.key,
      serviceId: service.entityId,
      draft,
      variants,
      evaluation: { ...fixed, document: parseDecisionWorkflowEvaluation(fixed.document) },
    })
  }
  return cases
}
