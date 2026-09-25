import { z } from 'zod'
import { MAX_DECIMAL_TEXT_LENGTH } from '@/application/dtos/scenario-input'
import { RENTAL_PRICING_CONDITIONS, THROUGHPUT_SOURCES } from '@/domain/entities/deployment-option'
import { DATA_REQUIREMENTS } from '@/domain/entities/workload'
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

export const scenarioInputSchema = z.strictObject({
  schemaVersion: z.literal(1),
  releaseId: identifier,
  pricingCondition: z.enum(RENTAL_PRICING_CONDITIONS),
  periods: z.array(z.strictObject({ periodId: identifier, employees: decimalText })).max(50),
  workloads: z
    .array(
      z.strictObject({
        workloadId: identifier,
        requiredTier: z.enum(QUALITY_TIERS).nullable(),
        dataRequirement: z.enum(DATA_REQUIREMENTS),
        participationRates: z.record(identifier, decimalText),
      }),
    )
    .max(100),
  selection: idMap,
  baselineSelection: idMap,
  throughput: z
    .strictObject({
      tokensPerGpuPerMonth: decimalText,
      source: z.enum(THROUGHPUT_SOURCES),
      sourceRef: text.optional(),
      measuredAt: text.optional(),
    })
    .optional(),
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
