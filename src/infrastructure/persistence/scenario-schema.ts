import { z } from 'zod'
import {
  MAX_DECIMAL_TEXT_LENGTH,
  MAX_THROUGHPUT_CURVE_POINTS,
  SCENARIO_SCHEMA_VERSION,
  type ExperimentSettingsInput,
  type ScenarioInput,
} from '@/application/dtos/scenario-input'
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
const experimentsSchema = z.strictObject({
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
const scenarioV3Schema = z.strictObject({
  schemaVersion: z.literal(SCENARIO_SCHEMA_VERSION),
  ...scenarioFields,
  workloadSetId: identifier,
  workloads: z.array(workloadSchema).max(100),
  budget: budgetSchema.optional(),
  displayCurrency: currencyCode.optional(),
  exchangeRate: decimalText.optional(),
  experiments: experimentsSchema.optional(),
})

/**
 * 버전 1과 2의 시나리오가 사용하는 업무 묶음이다. 두 버전은 업무 묶음이 하나인 릴리스에서 만들었고, 그 묶음은
 * 업무 묶음을 추가한 뒤 '전사 도입 계획'(enterprise)이 되었다.
 */
export const LEGACY_WORKLOAD_SET_ID = 'enterprise'

/** 읽을 수 있는 시나리오 입력 버전이다. 이전 버전은 현재 버전으로 변환해 읽는다. */
export const SUPPORTED_SCENARIO_VERSIONS: readonly number[] = [1, 2, SCENARIO_SCHEMA_VERSION]

/**
 * 저장소와 공유 링크의 시나리오 입력이다. 버전 1은 예산이 없는 버전 2와 같고, 버전 2는 업무 묶음이 없는
 * 버전 3과 같으므로 버전 번호를 바꾸고 업무 묶음을 기록한다. 버전을 올릴 때는 이전 버전의 스키마와 변환 함수를
 * 남겨 이미 공유한 링크를 계속 읽는다.
 */
export const scenarioInputSchema = z
  .discriminatedUnion('schemaVersion', [scenarioV1Schema, scenarioV2Schema, scenarioV3Schema])
  .transform((scenario): ScenarioInput =>
    scenario.schemaVersion === SCENARIO_SCHEMA_VERSION
      ? scenario
      : {
          ...scenario,
          schemaVersion: SCENARIO_SCHEMA_VERSION,
          workloadSetId: LEGACY_WORKLOAD_SET_ID,
        },
  )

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
