import 'server-only'
import { z } from 'zod'
import { PlatformError } from '@/application/platform/platform-errors'
import type { DecisionCandidateInputDto } from '@/application/enterprise/dtos/decisions'
import type { EnterpriseEvidenceRef } from '@/domain/enterprise/context'
import type { ObservedApiCostInput } from '@/application/enterprise/use-cases/preview-observed-api-cost'
import { enterpriseCostFromDto } from '@/application/enterprise/mappers/alternative'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import type { TcaBoundaryFields, TcaAssumptionLineFields } from '@/application/tca/ledger-commands'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import { TCA_LEGACY_COMPONENTS } from '@/domain/tca/cost-line'
import { createPublicEconomicReferenceRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-references-api'
import { createPublicEconomicBootstrapRoutes } from '@/infrastructure/http/routes/enterprise-public-economic-bootstrap-api'
import { createEnterpriseDecisionRoutes } from '@/infrastructure/http/routes/enterprise-decisions-api'
import { createEnterpriseEvidenceRoutes } from '@/infrastructure/http/routes/enterprise-evidence-api'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import { enterpriseApplicabilityRevisionSchema } from '@/infrastructure/persistence/enterprise-evidence-schema'
import { parseDecisionWorkflowEvaluation } from '@/infrastructure/persistence/decision-workflow-evaluation-schema'
import type { seedPresentationApiCases } from './presentation-api-seed'
import { PINNED_CAPACITY_BENCHMARK } from './pinned-benchmark-economic-registry'
import { createPresentationSeedCommands } from './presentation-seed-commands'
import { readPresentationDataset } from './presentation-case-catalog'
import { seedPresentationAssumptionEvidence } from './presentation-assumption-evidence'
import { seedPresentationDecisionDraft } from './presentation-decision-seed'
import {
  presentationTcaLedgerViewSchema,
  seedPresentationTcaEvaluation,
} from './presentation-tca-seed'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const previewSchema = z
  .object({
    fingerprint: hash,
    cost: z.object({
      status: z.literal('calculated'),
      value: z.object({ amount: z.string(), currency: z.literal('USD') }),
    }),
    references: z.array(
      z.object({
        kind: z.enum(['api_price', 'gpu_price', 'benchmark']),
        revisionId: z.string(),
        itemId: z.string(),
        expectedNormalizedHash: hash,
      }),
    ),
    persisted: z.literal(false),
    actualCallExecuted: z.literal(false),
    checkedAt: z.string(),
  })
  .passthrough()

/** 같은 업무량의 API·공개 GPU 계획을 정상 저장·평가로 연결합니다. 실제 실행 성과와 구분합니다. */
export async function seedPresentationGpuCase(
  ...args: Parameters<typeof seedPresentationApiCases>
) {
  const [deps, publicDeps, evidenceDeps, captureDeps, input] = args
  const dataset = readPresentationDataset(),
    catalog = dataset.cases.find((c) => c.key === 'CS-A02'),
    service = input.services.find((s) => s.key === 'U02')
  if (
    dataset.version !== input.datasetVersion ||
    !catalog ||
    !service ||
    catalog.serviceKey !== 'U02'
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  const commands = createPresentationSeedCommands(deps.hasher, input)
  const scope = { organizationId: input.organizationId.toLowerCase(), dataMode: 'demo' as const }
  const period = {
    start: '2026-10-01T00:00:00+09:00',
    end: '2026-11-01T00:00:00+09:00',
    timeZone: 'Asia/Seoul',
  }
  const target = {
    type: 'service' as const,
    serviceId: service.entityId,
    serviceRevisionId: service.revisionId,
  }
  const base = `/api/organizations/${scope.organizationId}/enterprise`,
    params = { organizationId: scope.organizationId }
  const publicRoutes = createPublicEconomicReferenceRoutes(publicDeps),
    bootstrap = createPublicEconomicBootstrapRoutes(captureDeps),
    evidenceRoutes = createEnterpriseEvidenceRoutes(evidenceDeps),
    ledgerRoutes = createEnterpriseTcaLedgerRoutes(deps),
    decisions = createEnterpriseDecisionRoutes(deps)
  const apiRef = (dimension: string) => ({
    kind: 'api_price' as const,
    revisionId: 'claude-api-2026-10-16',
    itemId: `claude-haiku-4-5:${dimension}:standard`,
  })
  const common = {
    dataMode: 'demo' as const,
    service: { entityId: service.entityId, revisionId: service.revisionId },
    period,
    policy: 'observed_snapshot/1' as const,
    requests: '200000',
  }
  const apiInput: Omit<ObservedApiCostInput, 'scope'> = {
    ...common,
    inputTokensPerRequest: '8192',
    outputTokensPerRequest: '1024',
    billing: { cacheReadShare: '0', cacheWriteShare: '0', batchShare: '0' },
    prices: {
      input: apiRef('input_token'),
      output: apiRef('output_token'),
      cache: null,
      batch: null,
    },
  }
  const definitions = [
    {
      key: 'api',
      name: 'API · Haiku 4.5',
      category: 'model_api' as const,
      changeType: 'api' as const,
      route: publicRoutes.apiCostPreview,
      path: 'api-cost-preview',
      body: apiInput,
    },
    {
      key: 'gpu',
      name: '클라우드 GPU · 피크 용량 계획',
      category: 'compute' as const,
      changeType: 'self_hosted' as const,
      route: publicRoutes.gpuCostPreview,
      path: 'gpu-cost-preview',
      body: {
        ...common,
        benchmarkReference: PINNED_CAPACITY_BENCHMARK,
        priceReference: {
          kind: 'gpu_price',
          revisionId: 'aws-ec2-price-list-tokyo-20261009203134',
          itemId: 'p5.48xlarge:linux:on_demand',
        },
        priceConditions: {
          provider: 'AWS',
          channel: 'aws_ec2',
          region: 'ap-northeast-1',
          instanceType: 'p5.48xlarge',
          pricingCondition: 'on_demand',
        },
        workload: {
          model: 'minimaxm3',
          hardwareId: 'h100',
          framework: 'vllm',
          precision: 'fp8',
          inputTokens: '8192',
          outputTokens: '1024',
        },
        operatingPoint: { userTokensPerSecond: '50.23541', concurrency: 16 },
        hours: '744',
        utilization: '0.65',
        headroomFactor: '1.2',
        peakWindow: { requests: '1800', seconds: '60' },
      },
    },
  ]
  const candidates: DecisionCandidateInputDto[] = [],
    variants = []
  for (const definition of definitions) {
    const preview = previewSchema.parse(
      await commands.send(
        definition.route,
        `${base}/public-economic-references/${definition.path}`,
        params,
        definition.body,
        'gpu-comparison-preview',
        definition.key,
      ),
    )
    const { checkedAt: _checkedAt, ...fixedPreview } = preview
    void _checkedAt
    const capacity =
      definition.key === 'gpu'
        ? z
            .object({
              throughputTokenBasis: z.literal('input_plus_output'),
              monthly: z.object({ requiredGpus: z.string(), provisionedGpus: z.string() }),
              peak: z.object({
                status: z.literal('calculated'),
                requiredGpus: z.string(),
                provisionedGpus: z.string(),
              }),
              provisionedGpus: z.string(),
            })
            .parse(preview.capacity)
        : null
    const own = await seedPresentationAssumptionEvidence(evidenceDeps, {
      ...input,
      key: `CS-A02:${definition.key}:capacity-plan`,
      title: `${catalog.title} · ${definition.name}`,
      unit: 'USD',
      population: `U02:${dataset.version}:2026-10`,
      boundary: JSON.stringify({
        request: definition.body,
        calculation: {
          fingerprint: preview.fingerprint,
          cost: preview.cost,
          references: preview.references,
          capacity,
        },
        actualModelMeasurement: false,
        scope:
          '같은 입력·출력 길이와 월 요청 수의 직접 비용 계획입니다. 품질·운영 대행·전체 TCA는 미확인입니다.',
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
            reference.kind === 'api_price' ? bootstrap.captureApiPrice : bootstrap.captureCapacity,
            `${base}/public-economic-references/${reference.kind === 'api_price' ? 'api-price-capture' : 'capacity-capture'}`,
            params,
            { dataMode: 'demo', reference },
            'gpu-comparison-public-capture',
            `${definition.key}:${reference.itemId}`,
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
                '같은 계획 토큰 길이의 고정 공개 단가·기술 처리량만 참고합니다. 고객 품질·전체 응답·배치 적합성·현재 공급과 실제 청구는 확인하지 않습니다.',
              ],
              reason: 'A02의 직접 비용과 계획 용량의 제한된 비교입니다.',
            },
          },
          'gpu-comparison-applicability',
          `${definition.key}:${captured.id}`,
        ),
      )
      publicRefs.push({
        scope: 'public',
        dataType: reference.kind === 'benchmark' ? 'public_benchmark' : 'official_price',
        revisionId: captured.id,
        applicabilityRevisionId: applicability.id,
      })
    }
    const evidence = [own.ref, ...publicRefs]
    const assumptions = [
      {
        field: 'comparison_scope',
        statement:
          '같은 월20만건·입력8192/출력1024토큰의 직접 비용만 계산합니다. 서로 다른 모델의 고객 품질 동등성을 확인하지 않습니다.',
      },
      {
        field: 'full_tca_scope',
        statement:
          '구축·운영 인력·관리형 운영 대행비·검색 저장소·네트워크·세금 등 전체 TCA는 미확인입니다.',
      },
      {
        field: 'capacity_scope',
        statement:
          definition.key === 'gpu'
            ? '공개 GPU당 합산 처리량에 가동률0.65·여유율1.2와 60초1800건 피크를 적용한 선형 확장 가정입니다. 월8개와 피크608개를 구분하고 실제 배치 적합성·가용 용량·품질 통과량·전체 응답은 미확인입니다.'
            : 'API의 피크 수용량·공급자 할당량·문맥 적합성·고객 품질·전체 응답은 별도 미확인입니다.',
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
        status: categoryId === definition.category ? 'included' : 'excluded',
        reason:
          categoryId === definition.category
            ? null
            : '직접 비용 계획 범위 밖이며 미확인 원가를 0으로 간주하지 않습니다.',
        ownerRole: '업무·비용 검토',
      })),
      expectedInputs: [],
    }
    const line: TcaAssumptionLineFields = {
      sourceLineKey: `CS-A02:${definition.key}:direct`,
      categoryId: definition.category,
      legacyComponent: TCA_LEGACY_COMPONENTS[definition.category][0],
      tags: [`capacity-preview/${preview.fingerprint}`],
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
      assumptions: assumptions.map((a) => a.statement),
    }
    const ledger = presentationTcaLedgerViewSchema.parse(
      await commands.send(
        ledgerRoutes.tcaLedgerCreate,
        `${base}/tca-ledgers`,
        params,
        investmentToJson({ dataMode: 'demo', boundary, lines: [line] }),
        'gpu-comparison-ledger',
        definition.key,
      ),
    )
    const evaluation = await seedPresentationTcaEvaluation(deps, {
      ...input,
      key: `CS-A02:${definition.key}`,
      ledger,
    })
    candidates.push({
      key: definition.key,
      name: definition.name,
      changeType: definition.changeType,
      period,
      costCoverage: 'direct_only',
      missingCostFields: [],
      qualityRatio: null,
      outcome: { status: 'unknown', reasonCode: 'CUSTOMER_QUALITY_NOT_MEASURED' },
      components: [
        {
          target,
          execution: null,
          period,
          humanMinutes: null,
          costLines: [
            {
              economicEventKey: line.sourceLineKey,
              sourceLineKey: line.sourceLineKey,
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
      assumptions,
      evidence,
    })
    variants.push({
      key: definition.key,
      request: definition.body,
      preview: fixedPreview,
      source: own,
      tca: { ledger, evaluation },
    })
  }
  const draft = await seedPresentationDecisionDraft(deps, {
    ...input,
    key: 'CS-A02',
    fields: {
      name: catalog.title,
      purpose: catalog.conditionSummary,
      decisionType: 'operating_model',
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
      constraints: [],
      baselineKey: 'api',
      candidates,
    },
  })
  const casePath = `${base}/decision-cases/${draft.decisionCase.id}`,
    caseParams = { ...params, caseId: draft.decisionCase.id }
  const body = {
    dataMode: 'demo',
    expectedCaseRevisionId: draft.revision.id,
    tcaEvaluations: variants.map((v, index) => ({
      alternativeRevisionId: draft.alternatives.find((a) => a.name === candidates[index]!.name)!.id,
      runId: v.tca.evaluation.id,
      fingerprint: v.tca.evaluation.document.fingerprint,
    })),
  }
  const workflow = z
    .object({ previewFingerprint: hash })
    .parse(
      await commands.send(
        decisions.decisionWorkflowPreview,
        `${casePath}/evaluations/workflow-preview`,
        caseParams,
        body,
        'gpu-comparison-workflow-preview',
        'CS-A02',
      ),
    )
  const fixed = z
    .object({ id: z.uuid(), caseRevisionId: z.uuid(), document: z.unknown() })
    .parse(
      await commands.send(
        decisions.decisionWorkflowFreeze,
        `${casePath}/evaluations/workflow`,
        caseParams,
        { ...body, previewFingerprint: workflow.previewFingerprint },
        'gpu-comparison-workflow-freeze',
        'CS-A02',
      ),
    )
  return {
    catalogKey: 'CS-A02',
    serviceId: service.entityId,
    draft,
    variants,
    evaluation: { ...fixed, document: parseDecisionWorkflowEvaluation(fixed.document) },
  }
}
