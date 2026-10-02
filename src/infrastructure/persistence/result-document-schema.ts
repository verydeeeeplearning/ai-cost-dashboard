import { z } from 'zod'
import type { ResultDocumentDto } from '@/application/dtos/result-document'
import { RESULT_DOCUMENT_FORMAT } from '@/application/dtos/result-document'
import { DECISION_ENGINE_VERSION, engineVersionOf } from '@/application/engine-version'
import { PlatformError } from '@/application/platform/platform-errors'
import { Decimal } from '@/domain/value-objects/decimal'
import { priceRevisionSchema } from '@/infrastructure/reference-data/price-selection-schema'
import { experimentsSchema, scenarioInputSchema } from './scenario-schema'
import { MODEL_PERFORMANCE_METRIC_IDS } from '@/application/reference-data/model-performance-snapshot'
import { modelPerformanceScoreIssues } from '@/domain/platform/benchmarks/model-performance-score'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { normalizeStoredScenarioInput } from '@/application/scenario/normalize-scenario-input'

const text = z.string()
const decimal = text.refine((value) => {
  try {
    Decimal.parse(value)
    return true
  } catch {
    return false
  }
}, '10진 문자열이 아니다.')
const currency = text.regex(/^[A-Z]{3}$/)
const nonNegativeDecimal = decimal.pipe(text.refine((value) => !Decimal.parse(value).isNegative()))
const share = nonNegativeDecimal.pipe(
  text.refine((value) => Decimal.parse(value).compare(Decimal.ONE) <= 0),
)
const strings = z.array(text)
const amount = z.strictObject({ amount: decimal, currency })
const money = amount.extend({ original: amount.nullable() })
const status = z.enum(['calculated', 'unknown', 'not_applicable'])
const cost = z
  .strictObject({
    status,
    amount: decimal.nullable(),
    currency: currency.nullable(),
    original: amount.nullable(),
    reasonCode: text.nullable(),
    missingFields: strings,
    knownPartial: money.nullable(),
  })
  .superRefine((value, context) => {
    if (
      value.status === 'calculated'
        ? value.amount === null ||
          value.currency === null ||
          value.reasonCode !== null ||
          value.missingFields.length !== 0 ||
          value.knownPartial !== null
        : value.amount !== null ||
          value.currency !== null ||
          value.original !== null ||
          value.reasonCode === null ||
          (value.status === 'not_applicable' && value.knownPartial !== null)
    )
      context.addIssue({ code: 'custom', message: '비용 상태와 금액·미산정 근거가 다르다.' })
  })
const ratio = z
  .strictObject({ status, value: decimal.nullable(), reasonCode: text.nullable() })
  .refine((value) =>
    value.status === 'calculated'
      ? value.value !== null && value.reasonCode === null
      : value.value === null && value.reasonCode !== null,
  )
const periodCost = z.strictObject({ periodId: text, cost })
const totals = z.strictObject({
  periods: z.array(z.strictObject({ periodId: text, total: cost, cumulative: cost })),
  options: z.array(
    z.strictObject({ optionId: text, name: text, workloadIds: strings, cumulative: cost }),
  ),
  cumulative: cost,
})
const budgetVariance = { budget: money, forecast: cost, variance: cost, varianceRate: ratio }
const outcome = z.strictObject({
  total: cost,
  preferred: z.enum(['selection', 'baseline', 'undetermined']),
})
const tippingResult = z.strictObject({
  status: z.enum(['found', 'not_found', 'unknown']),
  tokensPerGpuPerMonth: decimal.nullable(),
  selfHostCost: money.nullable(),
  apiCost: money.nullable(),
  reasonCode: text.nullable(),
  missingFields: strings,
})
const evidence = z.strictObject({
  formulaId: text,
  inputs: z.array(
    z.strictObject({
      name: text,
      value: text.nullable(),
      unit: text.optional(),
      sourceRef: text.optional(),
    }),
  ),
  assumptions: z.array(z.strictObject({ code: text, value: text })),
})
const staticPriceReferences = z.strictObject({
  modelId: text,
  inputPriceRevisionId: text,
  outputPriceRevisionId: text,
})
const selection = z.enum(['selected', 'baseline'])
const decisionEvidence = z.strictObject({
  apiOptions: z.array(
    z.strictObject({
      optionId: text,
      modelId: text,
      sourceOptionId: text,
      modelRevisionId: text.nullable(),
    }),
  ),
  priceApplications: z.array(
    z.strictObject({
      selection,
      periodId: text,
      workloadId: text,
      optionId: text,
      sourceOptionId: text,
      resolvedPrices: z.array(priceRevisionSchema),
      staticPriceReferences: staticPriceReferences.nullable(),
      evidence,
      costStatus: status,
    }),
  ),
  processingBranches: z.array(
    z.strictObject({
      selection,
      periodId: text,
      workloadId: text,
      originalWorkloadId: text.optional(),
      monthlyRequests: nonNegativeDecimal.nullable().optional(),
      requestShare: share.nullable().optional(),
      cost: cost.optional(),
      optionId: text,
      modelId: text.nullable(),
      monthlyInputTokens: decimal,
      monthlyOutputTokens: decimal,
    }),
  ),
  adoptedImprovements: experimentsSchema.nullable(),
  modelPerformance: z.array(
    z.strictObject({
      modelId: text,
      modelRevisionId: z.uuid(),
      snapshotId: text,
      snapshotHash: text.regex(/^[a-f0-9]{64}$/),
      scope: z.discriminatedUnion('kind', [
        z.strictObject({ kind: z.literal('public') }),
        z.strictObject({ kind: z.literal('organization'), organizationId: z.uuid() }),
      ]),
      source: z.strictObject({
        name: text,
        title: text,
        url: text,
        license: text,
        licenseUrl: text,
        citation: text,
        retrievedAt: text,
        key: text.optional(),
        sourceId: z.uuid().optional(),
        scope: z
          .discriminatedUnion('kind', [
            z.strictObject({ kind: z.literal('public') }),
            z.strictObject({ kind: z.literal('organization'), organizationId: z.uuid() }),
          ])
          .optional(),
        parserVersion: text.optional(),
        rawHash: text.optional(),
      }),
      sourceModel: text,
      metrics: z.array(
        z.strictObject({
          id: z.enum(MODEL_PERFORMANCE_METRIC_IDS),
          name: text,
          kind: z.enum(['index', 'accuracy']),
        }),
      ),
      scores: z.array(
        z.strictObject({
          metric: text,
          value: decimal,
          low: decimal.nullable(),
          high: decimal.nullable(),
          conditions: z.record(text, text).nullable(),
        }),
      ),
    }),
  ),
})
const hardware = z.strictObject({
  optionId: text,
  name: text,
  hardwareId: text,
  hardwareName: text,
  vendor: z.enum(['nvidia', 'amd']),
  hosting: z.enum(['hyperscaler', 'neocloud']),
  modelKey: text,
  modelName: text,
  precision: text,
  gpusPerUnit: decimal,
  price: z.strictObject({
    hourlyPerGpu: money,
    source: z.enum(['org_quote', 'public_list', 'reference_estimate']),
    pricingCondition: text,
    entryId: text.nullable(),
    sourceRef: text.nullable(),
    asOf: text.nullable(),
  }),
  snapshot: z.strictObject({ name: text, snapshotId: text, contentHash: text, retrievedAt: text }),
  workloads: z.array(
    z.strictObject({
      workloadId: text,
      curveId: text,
      operatingPoint: decimal,
      operatingPointSource: z.enum(['workload_target', 'input']),
      range: z.strictObject({ min: decimal, max: decimal }),
      measuredLength: z.strictObject({
        isl: z.number().int().positive(),
        osl: z.number().int().positive(),
      }),
      approximated: z.boolean(),
      measuredAt: text,
      runUrl: text.nullable(),
      sourceRef: text,
    }),
  ),
  tippingPoint: z
    .strictObject({
      apiOptionId: text,
      apiOptionName: text,
      periodId: text,
      monthlyTokens: decimal,
      measured: z
        .strictObject({ tokensPerGpuPerMonth: decimal, approximated: z.boolean() })
        .nullable(),
      selfHostCost: cost,
      apiCost: cost,
      operatingCostPerMonth: cost,
      status: z.enum(['met', 'not_met', 'unknown']),
      result: tippingResult,
    })
    .nullable(),
})
const fields = {
  format: z.literal(RESULT_DOCUMENT_FORMAT),
  record: z.strictObject({
    runId: text,
    inputHash: text,
    engineVersion: text,
    releaseId: text,
    releaseTitle: text,
    priceAsOf: text,
    verification: z.enum(['unverified', 'verified']),
  }),
  currency: z.strictObject({
    calculation: currency,
    display: currency,
    exchangeRate: z
      .strictObject({
        value: decimal,
        unit: text,
        userInput: z.boolean(),
        reference: z.strictObject({ value: decimal, asOf: text, sourceRef: text }),
        selected: z
          .strictObject({ revisionId: text, asOf: text, provider: text, sourceRef: text })
          .optional(),
      })
      .nullable(),
  }),
  scenario: scenarioInputSchema,
  workloadSet: z.strictObject({ id: text, name: text }),
  periods: z.array(
    z.strictObject({ periodId: text, label: text, months: decimal, employees: decimal }),
  ),
  workloads: z.array(
    z.strictObject({
      workloadId: text,
      name: text,
      optionId: text,
      optionName: text,
      baselineOptionId: text,
      baselineOptionName: text,
      periods: z.array(periodCost),
      cumulative: cost,
    }),
  ),
  selected: totals,
  baseline: totals,
  comparison: z.strictObject({
    difference: cost,
    changeRate: ratio,
    comparable: z.boolean(),
    issues: z.array(
      z.strictObject({
        code: text,
        optionId: text.nullable(),
        missingComponents: strings,
        entries: z.array(z.strictObject({ optionId: text, value: text })),
      }),
    ),
  }),
  decisions: z.array(
    z.strictObject({
      questionType: z.enum(['budget', 'deployment_mix', 'savings']),
      status: z.enum(['recommend', 'conditional', 'comparison_only']),
      recommendation: z
        .strictObject({
          selection: z.array(z.strictObject({ workloadId: text, optionId: text })),
          total: money,
          baseline: z
            .strictObject({ difference: money, changeRate: decimal.nullable() })
            .nullable(),
        })
        .nullable(),
      conditions: z.array(z.strictObject({ code: text, subjectId: text, value: text })),
      reasons: z.array(z.strictObject({ code: text, subjects: strings })),
    }),
  ),
  unitCosts: z.strictObject({
    costPerUserPerMonth: cost,
    costPerRequest: cost,
    periods: z.array(
      z.strictObject({ periodId: text, costPerUserPerMonth: cost, costPerRequest: cost }),
    ),
  }),
  budget: z
    .strictObject({
      ...budgetVariance,
      mode: z.enum(['total', 'periods']),
      periods: z.array(z.strictObject({ ...budgetVariance, periodId: text })),
    })
    .nullable(),
  assumptions: z.array(
    z.strictObject({
      assumptionId: text,
      label: text,
      note: text,
      sourceRef: text.nullable(),
      low: outcome,
      base: outcome,
      high: outcome,
      swing: cost,
      changesDecision: z.boolean(),
    }),
  ),
  tippingPoint: z
    .strictObject({
      selfHostOptionId: text,
      apiOptionId: text,
      periodId: text,
      monthlyTokens: decimal,
      throughput: z.strictObject({
        tokensPerGpuPerMonth: decimal,
        source: z.enum(['estimated', 'measured']),
        sourceRef: text.nullable(),
        measuredAt: text.nullable(),
      }),
      operatingCostPerMonth: cost,
      result: tippingResult,
    })
    .nullable(),
  hardware: z.array(hardware).optional(),
  knownIssues: z.array(z.strictObject({ id: text, title: text, detail: text, refs: strings })),
}
export const resultDocumentSchema: z.ZodType<ResultDocumentDto> = z.discriminatedUnion('version', [
  z.strictObject({ ...fields, version: z.literal(1) }),
  z.strictObject({ ...fields, version: z.literal(2), decisionEvidence }),
])

/** 저장 원문을 검사하고 같은 객체를 반환한다. 구형 입력과 금액을 재변환하지 않는다. */
export function parseResultDocument(raw: unknown): ResultDocumentDto {
  const parsed = resultDocumentSchema.safeParse(raw)
  if (!parsed.success)
    throw new PlatformError('INTEGRITY_VIOLATION', '저장 결과 문서의 형식이나 금액이 잘못되었다.')
  const document = parsed.data
  if (
    (document.version === 2) !== (engineVersionOf(document.scenario) === DECISION_ENGINE_VERSION) ||
    (document.version === 2 && document.record.engineVersion !== DECISION_ENGINE_VERSION) ||
    (document.version === 1 && document.record.engineVersion === DECISION_ENGINE_VERSION)
  )
    throw new PlatformError('INTEGRITY_VIOLATION', '저장 결과의 입력·엔진·형식이 다르다.')
  if (document.version === 2) {
    if (
      canonicalJson(document.decisionEvidence.adoptedImprovements) !==
      canonicalJson(normalizeStoredScenarioInput(document.scenario).adoptedImprovements ?? null)
    )
      throw new PlatformError('INTEGRITY_VIOLATION', '저장 결과의 채택 규칙과 입력이 다르다.')
    if (
      document.decisionEvidence.processingBranches.some(
        (branch) =>
          !document.workloads.some(
            (workload) => workload.workloadId === (branch.originalWorkloadId ?? branch.workloadId),
          ) ||
          !document.periods.some((period) => period.periodId === branch.periodId) ||
          (branch.cost?.status === 'calculated' &&
            branch.cost.currency !== document.currency.display),
      )
    )
      throw new PlatformError(
        'INTEGRITY_VIOLATION',
        '처리 분기의 업무·기간·표시 통화가 저장 결과와 다르다.',
      )
    const performance = document.scenario.references?.modelPerformanceSelections ?? []
    if (
      performance.length !== document.decisionEvidence.modelPerformance.length ||
      document.decisionEvidence.modelPerformance.some((row) => {
        const ref = performance.find(
          (item) => item.modelId === row.modelId && item.snapshotId === row.snapshotId,
        )
        return (
          ref === undefined ||
          ref.modelRevisionId !== row.modelRevisionId ||
          ref.snapshotHash !== row.snapshotHash ||
          canonicalJson(row.scope) !== canonicalJson(row.source.scope) ||
          row.scores.length !== ref.metricIds.length ||
          row.metrics.length !== ref.metricIds.length ||
          new Set(row.metrics.map((metric) => metric.id)).size !== row.metrics.length ||
          modelPerformanceScoreIssues(
            row.scores.map((score) => ({
              metric: score.metric,
              value: score.value,
              ...(score.low === null ? {} : { low: score.low }),
              ...(score.high === null ? {} : { high: score.high }),
            })),
            new Map(row.metrics.map((metric) => [metric.id, metric.kind])),
          ).length > 0 ||
          new Set(row.scores.map((score) => score.metric)).size !== row.scores.length ||
          ref.metricIds.some(
            (id) =>
              !row.scores.some((score) => score.metric === id) ||
              !row.metrics.some((metric) => metric.id === id),
          )
        )
      })
    )
      throw new PlatformError('INTEGRITY_VIOLATION', '저장 성능 근거와 입력 참조가 다르다.')
    const bindings = new Map(document.scenario.apiOptions?.map((row) => [row.id, row]))
    const branches = new Map(
      document.decisionEvidence.processingBranches.map((row) => [
        JSON.stringify([row.selection, row.periodId, row.workloadId, row.optionId]),
        row,
      ]),
    )
    if (
      document.decisionEvidence.priceApplications.some((row) => {
        const binding = bindings.get(row.optionId)
        const expectedSourceOptionId = binding?.sourceOptionId ?? row.optionId
        const branch = branches.get(
          JSON.stringify([row.selection, row.periodId, row.workloadId, row.optionId]),
        )
        const modelId = binding?.modelId ?? branch?.modelId
        return (
          branch === undefined ||
          row.sourceOptionId !== expectedSourceOptionId ||
          (binding !== undefined &&
            (branch.modelId !== binding.modelId ||
              row.sourceOptionId !== binding.sourceOptionId)) ||
          row.resolvedPrices.some(
            (price) => price.optionId !== expectedSourceOptionId || price.modelId !== modelId,
          )
        )
      })
    )
      throw new PlatformError(
        'INTEGRITY_VIOLATION',
        '저장 결과의 모델·원본 가격·처리 범위가 다르다.',
      )
  }
  return raw as ResultDocumentDto
}
