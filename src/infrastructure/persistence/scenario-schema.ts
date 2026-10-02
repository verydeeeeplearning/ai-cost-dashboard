import { z } from 'zod'
import {
  BASE_SCENARIO_SCHEMA_VERSION,
  DECISION_SCENARIO_SCHEMA_VERSION,
  FX_SELECTION_PROVIDERS,
  GPU_PRICE_SOURCES,
  HARDWARE_OPTION_HOSTINGS,
  MAX_CURVE_ID_LENGTH,
  MAX_DECIMAL_TEXT_LENGTH,
  MAX_HARDWARE_OPTIONS,
  MAX_API_OPTIONS,
  MAX_MODEL_PERFORMANCE_SELECTIONS,
  MAX_VENDOR_PRICE_SELECTIONS,
  MAX_THROUGHPUT_CURVE_POINTS,
  REFERENCE_CONTRACT_POLICIES,
  REFERENCE_SCENARIO_SCHEMA_VERSION,
  SCENARIO_SCHEMA_VERSION,
  scenarioSchemaVersionOf,
  type ExperimentSettingsInput,
  type HardwareOptionInput,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
import { MODEL_PERFORMANCE_METRIC_IDS } from '@/application/reference-data/model-performance-snapshot'
import { RENTAL_PRICING_CONDITIONS, THROUGHPUT_SOURCES } from '@/domain/entities/deployment-option'
import { DATA_REQUIREMENTS, type DemandProfileField } from '@/domain/entities/workload'
import { QUALITY_TIERS } from '@/domain/value-objects/quality-tier'

// 저장소와 공유 링크에서 읽은 시나리오 입력의 구조 스키마다. 수치 형식과 범위는 유스케이스가 필드 경로와 함께 검사한다.

/** 기준정보의 기간 ID와 업무 ID 형식이다. '__proto__' 같은 속성 이름을 키로 받지 않는다. */
const identifier = z
  .string()
  .max(64)
  .regex(/^[A-Za-z0-9-]+$/, 'ID 형식이 아니다')
const text = z.string().max(200)
/** 10진 문자열이다. 형식과 범위는 유스케이스가 검사하고, 여기서는 길이만 제한한다. */
const decimalText = z.string().max(MAX_DECIMAL_TEXT_LENGTH)
const idMap = z.record(identifier, identifier)
const demandText = decimalText.optional()
const demandSchema = z.strictObject({
  requestsPerUserPerDay: demandText,
  inputTokensPerRequest: demandText,
  outputTokensPerRequest: demandText,
  multiplier: demandText,
  workingDaysPerMonth: demandText,
} satisfies Record<DemandProfileField, typeof demandText>)
const responseTargetSchema = z.strictObject({
  outputTokens: decimalText,
  completionSeconds: decimalText,
})
const curvePointSchema = z.strictObject({
  interactivity: decimalText,
  tokensPerGpuPerMonth: decimalText,
})
const currencyCode = z.string().regex(/^[A-Z]{3}$/, '통화 코드 형식이 아니다')

const budgetSchema = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('total'), currency: currencyCode, total: decimalText }),
  z.strictObject({
    mode: z.literal('periods'),
    currency: currencyCode,
    periods: z.record(identifier, decimalText),
  }),
])

const periodValues = z.record(identifier, decimalText)

const experimentWorkloads = { enabled: z.boolean(), workloadIds: z.array(identifier).max(100) }

/** 최적화 실험 설정이다. 켠 실험의 값은 유스케이스가 필드 경로와 함께 검사한다. */
export const experimentsSchema = z.strictObject({
  modelRouting: z
    .strictObject({
      ...experimentWorkloads,
      topShare: decimalText,
      routedOptionId: z.union([identifier, z.literal('')]),
    })
    .optional(),
  contextReduction: z.strictObject({ ...experimentWorkloads, reduction: decimalText }).optional(),
  promptCaching: z
    .strictObject({ ...experimentWorkloads, readShare: decimalText, writeShare: decimalText })
    .optional(),
  batchProcessing: z.strictObject({ ...experimentWorkloads, share: decimalText }).optional(),
  commitment: z
    .strictObject({
      enabled: z.boolean(),
      pricingCondition: z.union([z.enum(RENTAL_PRICING_CONDITIONS), z.literal('')]),
    })
    .optional(),
  gpuOperations: z
    .strictObject({
      enabled: z.boolean(),
      utilization: decimalText,
      headroomFactor: decimalText,
    })
    .optional(),
} satisfies Record<keyof ExperimentSettingsInput, z.ZodType>)

const workloadFields = {
  workloadId: identifier,
  requiredTier: z.enum(QUALITY_TIERS).nullable(),
  dataRequirement: z.enum(DATA_REQUIREMENTS),
  demand: demandSchema.optional(),
  responseTarget: responseTargetSchema.optional(),
}

/** 버전 1과 2의 업무 입력이다. 모든 업무가 참여율을 사용한다. */
const legacyWorkloadSchema = z.strictObject({
  ...workloadFields,
  participationRates: periodValues,
})

/** 버전 3의 업무 입력이다. 참여율과 업무별 사용자 수 중 업무 묶음이 정한 값을 입력한다. */
const workloadSchema = z.strictObject({
  ...workloadFields,
  participationRates: periodValues.optional(),
  users: periodValues.optional(),
})

/** 버전마다 같은 시나리오 필드다. */
const scenarioFields = {
  releaseId: identifier,
  pricingCondition: z.enum(RENTAL_PRICING_CONDITIONS),
  periods: z.array(z.strictObject({ periodId: identifier, employees: decimalText })).max(50),
  selection: idMap,
  baselineSelection: idMap,
  throughput: z
    .strictObject({
      tokensPerGpuPerMonth: decimalText,
      source: z.enum(THROUGHPUT_SOURCES),
      sourceRef: text.optional(),
      measuredAt: text.optional(),
      curve: z.array(curvePointSchema).max(MAX_THROUGHPUT_CURVE_POINTS).optional(),
    })
    .optional(),
}

/**
 * 벤치마크 자료의 키다. 모델 키(예를 들어 qwen3.5), 정밀도, 스냅숏 ID, 가격 목록 항목 ID는 영문자, 숫자, 점, 밑줄,
 * 하이픈만 사용한다.
 */
const benchmarkKey = z
  .string()
  .max(64)
  .regex(/^[A-Za-z0-9._-]+$/, '키 형식이 아니다')

/** 하드웨어 대안의 입력이다. 수치와 해시 형식은 유스케이스가 대안 ID 경로와 함께 검사한다. */
const hardwareOptionSchema = z.strictObject({
  optionId: identifier,
  hardwareId: benchmarkKey,
  hosting: z.enum(HARDWARE_OPTION_HOSTINGS),
  modelKey: benchmarkKey,
  precision: benchmarkKey,
  snapshotId: benchmarkKey,
  snapshotHash: z.string().max(64),
  gpusPerUnit: decimalText,
  price: z.strictObject({
    hourlyPerGpu: decimalText,
    source: z.enum(GPU_PRICE_SOURCES),
    pricingCondition: z.enum(RENTAL_PRICING_CONDITIONS),
    entryId: benchmarkKey.optional(),
    sourceRef: z.string().max(500).optional(),
    asOf: z.string().max(10).optional(),
  }),
  workloads: z.record(
    identifier,
    z.strictObject({
      curveId: z.string().max(MAX_CURVE_ID_LENGTH),
      operatingPoint: decimalText,
    }),
  ),
} satisfies Record<keyof HardwareOptionInput, z.ZodType>)

const legacyWorkloads = z.array(legacyWorkloadSchema).max(100)

const scenarioV1Schema = z.strictObject({
  schemaVersion: z.literal(1),
  ...scenarioFields,
  workloads: legacyWorkloads,
})
const scenarioV2Schema = z.strictObject({
  schemaVersion: z.literal(2),
  ...scenarioFields,
  workloads: legacyWorkloads,
  budget: budgetSchema.optional(),
})
/** 버전 3과 4가 같은 시나리오 필드다. */
const currentFields = {
  ...scenarioFields,
  workloadSetId: identifier,
  workloads: z.array(workloadSchema).max(100),
  budget: budgetSchema.optional(),
  displayCurrency: currencyCode.optional(),
  exchangeRate: decimalText.optional(),
  experiments: experimentsSchema.optional(),
}

const scenarioV3Schema = z.strictObject({
  schemaVersion: z.literal(BASE_SCENARIO_SCHEMA_VERSION),
  ...currentFields,
})
const scenarioV4Schema = z.strictObject({
  schemaVersion: z.literal(SCENARIO_SCHEMA_VERSION),
  ...currentFields,
  hardwareOptions: z.array(hardwareOptionSchema).max(MAX_HARDWARE_OPTIONS).optional(),
})
/** 발행 버전·개정 ID 형식이다. 기준정보 ID와 같이 영문, 숫자, 점, 밑줄, 하이픈만 사용한다. */
const referenceId = z
  .string()
  .max(128)
  .regex(/^[A-Za-z0-9._-]+$/, 'ID 형식이 아니다')
const referencesSchema = z.strictObject({
  publicReleaseId: referenceId,
  contractReleaseId: referenceId.nullable(),
  contractPolicy: z.enum(REFERENCE_CONTRACT_POLICIES),
  valuationDate: z.string().max(10),
  exchangeRateRevisionId: referenceId.nullable(),
  exchangeRate: z
    .strictObject({
      rate: decimalText,
      asOf: z.string().max(10),
      provider: z.enum(FX_SELECTION_PROVIDERS),
    })
    .optional(),
  throughputSelections: z
    .array(
      z.strictObject({
        optionId: identifier,
        workloadId: identifier,
        revisionId: referenceId,
        utilization: decimalText,
      }),
    )
    .max(200),
  vendorPriceSelections: z
    .array(z.strictObject({ optionId: identifier, priceRevisionId: referenceId }))
    .max(MAX_VENDOR_PRICE_SELECTIONS)
    .optional(),
})
const scenarioV5Schema = z.strictObject({
  schemaVersion: z.literal(REFERENCE_SCENARIO_SCHEMA_VERSION),
  ...currentFields,
  hardwareOptions: z.array(hardwareOptionSchema).max(MAX_HARDWARE_OPTIONS).optional(),
  references: referencesSchema,
})

const modelPerformanceSelectionSchema = z.strictObject({
  modelId: identifier,
  modelRevisionId: referenceId,
  snapshotId: referenceId,
  snapshotHash: z.string().regex(/^[0-9a-f]{64}$/),
  metricIds: z
    .array(z.enum(MODEL_PERFORMANCE_METRIC_IDS))
    .min(1)
    .max(MODEL_PERFORMANCE_METRIC_IDS.length)
    .refine((ids) => new Set(ids).size === ids.length, '같은 지표를 두 번 채택했다.'),
})
const decisionReferencesSchema = referencesSchema.extend({
  modelPerformanceSelections: z
    .array(modelPerformanceSelectionSchema)
    .max(MAX_MODEL_PERFORMANCE_SELECTIONS)
    .refine(
      (rows) =>
        new Set(rows.map((row) => `${row.modelId}\u0000${row.snapshotId}`)).size === rows.length,
      '같은 모델·스냅숏 근거를 두 번 채택했다.',
    )
    .optional(),
})
const scenarioV6Schema = z
  .strictObject({
    schemaVersion: z.literal(DECISION_SCENARIO_SCHEMA_VERSION),
    ...currentFields,
    hardwareOptions: z.array(hardwareOptionSchema).max(MAX_HARDWARE_OPTIONS).optional(),
    references: decisionReferencesSchema.optional(),
    apiOptions: z
      .array(z.strictObject({ id: identifier, modelId: identifier, sourceOptionId: identifier }))
      .max(MAX_API_OPTIONS)
      .refine(
        (rows) => new Set(rows.map((row) => row.id)).size === rows.length,
        '계산 대안 ID가 중복되었다.',
      )
      .optional(),
    adoptedImprovements: experimentsSchema.optional(),
  })
  .superRefine((input, context) => {
    const hardwareIds = new Set(input.hardwareOptions?.map((row) => row.optionId))
    for (const [index, row] of (input.apiOptions ?? []).entries()) {
      if (hardwareIds.has(row.id))
        context.addIssue({
          code: 'custom',
          path: ['apiOptions', index, 'id'],
          message: '하드웨어 대안과 같은 계산 ID다.',
        })
    }
    const workloadIds = new Set(input.workloads.map((row) => row.workloadId))
    for (const [key, rule] of Object.entries(input.adoptedImprovements ?? {})) {
      if (
        rule !== undefined &&
        'workloadIds' in rule &&
        (new Set(rule.workloadIds).size !== rule.workloadIds.length ||
          rule.workloadIds.some((id) => !workloadIds.has(id)))
      )
        context.addIssue({
          code: 'custom',
          path: ['adoptedImprovements', key, 'workloadIds'],
          message: '채택할 업무가 없거나 중복되었다.',
        })
    }
  })

/**
 * 버전 1과 2의 시나리오가 사용하는 업무 묶음이다. 두 버전은 업무 묶음이 하나인 릴리스에서 만들었고, 그 묶음은
 * 업무 묶음을 추가한 뒤 '전사 도입 계획'(enterprise)이 되었다.
 */
export const LEGACY_WORKLOAD_SET_ID = 'enterprise'

/** 읽을 수 있는 시나리오 입력 버전이다. 이전 버전은 현재 버전으로 변환해 읽는다. */
export const SUPPORTED_SCENARIO_VERSIONS: readonly number[] = [
  1,
  2,
  BASE_SCENARIO_SCHEMA_VERSION,
  SCENARIO_SCHEMA_VERSION,
  REFERENCE_SCENARIO_SCHEMA_VERSION,
  DECISION_SCENARIO_SCHEMA_VERSION,
]

/**
 * 저장소와 공유 링크의 시나리오 입력이다. 버전 1은 예산이 없는 버전 2와 같고, 버전 2는 업무 묶음이 없는
 * 버전 3과 같으므로, 버전 번호를 바꾸고, 업무 묶음을 기록한다. 버전 4는 버전 3에 하드웨어 대안을 더한 형식이며,
 * 하드웨어 대안이 없는 버전 4는 버전 3과 계산 의미가 같으므로, 하드웨어 대안 목록을 제거하고, 버전 3으로 읽는다.
 * 버전 5는 참조 선택을 기록하므로 하드웨어 대안이 없어도 버전 5로 읽고, 빈 대안 목록만 제거한다.
 * 버전을 올릴 때는 이전 버전의 스키마와 변환 함수를 남겨 이미 공유한 링크를 계속 읽는다.
 */
export const scenarioInputSchema = z
  .discriminatedUnion('schemaVersion', [
    scenarioV1Schema,
    scenarioV2Schema,
    scenarioV3Schema,
    scenarioV4Schema,
    scenarioV5Schema,
    scenarioV6Schema,
  ])
  .transform((scenario): ScenarioInput => {
    switch (scenario.schemaVersion) {
      case 1:
      case 2:
        return {
          ...scenario,
          schemaVersion: BASE_SCENARIO_SCHEMA_VERSION,
          workloadSetId: LEGACY_WORKLOAD_SET_ID,
        }
      case BASE_SCENARIO_SCHEMA_VERSION:
        return scenario
      case SCENARIO_SCHEMA_VERSION: {
        const { hardwareOptions, ...base } = scenario
        return hardwareOptions === undefined || hardwareOptions.length === 0
          ? { ...base, schemaVersion: BASE_SCENARIO_SCHEMA_VERSION }
          : scenario
      }
      case REFERENCE_SCENARIO_SCHEMA_VERSION: {
        const { hardwareOptions, ...base } = scenario
        return hardwareOptions === undefined || hardwareOptions.length === 0 ? base : scenario
      }
      case DECISION_SCENARIO_SCHEMA_VERSION: {
        const { apiOptions, adoptedImprovements, references, hardwareOptions, ...base } = scenario
        const active = Object.fromEntries(
          Object.entries(adoptedImprovements ?? {}).filter(([, rule]) => rule?.enabled === true),
        )
        const { modelPerformanceSelections, ...referenceBase } = references ?? {}
        const cleaned = {
          ...base,
          ...(apiOptions?.length ? { apiOptions } : {}),
          ...(Object.keys(active).length ? { adoptedImprovements: active } : {}),
          ...(hardwareOptions?.length ? { hardwareOptions } : {}),
          ...(references === undefined
            ? {}
            : {
                references: {
                  ...referenceBase,
                  ...(modelPerformanceSelections?.length ? { modelPerformanceSelections } : {}),
                } as ScenarioInput['references'],
              }),
        }
        return { ...cleaned, schemaVersion: scenarioSchemaVersionOf(cleaned) }
      }
    }
  })

export function issuesOf(error: z.ZodError) {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    code: issue.code,
    message: issue.message,
  }))
}

/** JSON을 해석한다. 객체의 프로토타입을 가리키는 속성 이름은 변조된 입력이므로 SyntaxError로 거부한다. */
export function parseJsonStrict(text: string): unknown {
  return JSON.parse(text, (key: string, value: unknown) => {
    if (key === '__proto__') {
      throw new SyntaxError('프로토타입 속성 이름은 사용할 수 없다.')
    }
    return value
  })
}
