import { z } from 'zod'
import { calendarDate, decimalString, identifier, qualityTier, text } from './value-schema'
import { priceSelectionSchema } from './price-selection-schema'
export { calendarDate, decimalString, identifier, qualityTier, text } from './value-schema'

// 기준정보 릴리스 JSON의 구조 스키마다. 교차 항목 규칙은 json-reference-data-repository.ts에서 검사한다.

const sourced = <T extends z.ZodType>(value: T) =>
  z.strictObject({
    value,
    sourceRef: text.optional(),
    note: text.optional(),
  })

const recurringComponent = z.enum(['personnel', 'software', 'facility', 'maintenance'])
const rentalPricingCondition = z.enum([
  'on_demand',
  'reserved_1_month',
  'reserved_1_year',
  'reserved_3_year',
])

const recurringCost = z.strictObject({
  component: recurringComponent,
  basis: z.enum(['per_month', 'per_year', 'per_gpu_month']),
  amount: decimalString,
  sourceRef: text.optional(),
  note: text.optional(),
})

const readinessItem = z.strictObject({
  value: decimalString.optional(),
  sourceRef: text.optional(),
  note: text.optional(),
})

const optionBase = {
  id: identifier,
  name: text,
  model: text,
  qualityTier,
  dataEnvironment: z.enum(['provider_managed', 'self_managed']),
  recurringCosts: z.array(recurringCost),
  // 연산 비용(compute)은 토큰 비용이나 GPU 비용으로 항상 산정하므로 가격 포함 요소가 될 수 없다.
  bundledComponents: z.array(recurringComponent),
  // 필요 인력(FTE), 도입 기간(주), 약정 기간(개월)이다. 값이 없는 항목은 미확인으로 표시한다.
  readiness: z
    .strictObject({
      staffFte: readinessItem.optional(),
      leadTimeWeeks: readinessItem.optional(),
      commitmentMonths: readinessItem.optional(),
    })
    .optional(),
}

const cachePricing = z.strictObject({
  readPerMillion: decimalString,
  writePerMillion: decimalString,
  sourceRef: text.optional(),
  note: text.optional(),
})

const apiOption = z.strictObject({
  ...optionBase,
  kind: z.literal('api'),
  channel: z.enum(['closed', 'open']),
  priceSelection: priceSelectionSchema.optional(),
  priceReferences: z
    .strictObject({
      modelId: identifier,
      inputPriceRevisionId: text.max(200),
      outputPriceRevisionId: text.max(200),
    })
    .refine((refs) => refs.inputPriceRevisionId !== refs.outputPriceRevisionId, {
      message: '입력과 출력의 가격 개정은 서로 달라야 한다.',
      path: ['outputPriceRevisionId'],
    })
    .optional(),
  pricing: z.strictObject({
    inputPerMillion: decimalString.optional(),
    outputPerMillion: decimalString.optional(),
    sourceRef: text.optional(),
    note: text.optional(),
    // 프롬프트 캐시의 백만 토큰당 읽기 단가와 쓰기 단가다. 두 단가를 모두 확인한 대안에만 기록한다.
    cache: cachePricing.optional(),
    // 기존 공통 할인율과 확인한 배치 항목별 단가를 구분한다.
    batch: z
      .union([
        z.strictObject({
          kind: z.literal('discount').optional(),
          discountRate: decimalString,
          sourceRef: text.optional(),
          note: text.optional(),
        }),
        z.strictObject({
          kind: z.literal('prices'),
          inputPerMillion: decimalString.optional(),
          outputPerMillion: decimalString.optional(),
          cache: cachePricing.optional(),
          sourceRef: text.optional(),
          note: text.optional(),
        }),
      ])
      .optional(),
  }),
  // 응답 속도(사용자당 초당 토큰)다. 값이 없으면 미확인으로 표시하고 note에 사유를 기록한다.
  responseSpeed: readinessItem.optional(),
})

const unitPrices = {
  pricePerGpu: decimalString.optional(),
  pricePerUnit: decimalString.optional(),
  sourceRef: text.optional(),
  note: text.optional(),
}

const gpuOption = z.strictObject({
  ...optionBase,
  kind: z.literal('gpu'),
  priceSelection: priceSelectionSchema.optional(),
  hosting: z.enum(['hyperscaler', 'neocloud', 'on_premise']),
  hardware: text,
  gpusPerUnit: sourced(decimalString),
  acquisition: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('rental'),
      billingUnit: z.enum(['gpu_hour', 'gpu_month']),
      prices: z.array(
        z.strictObject({
          pricingCondition: rentalPricingCondition,
          ...unitPrices,
          commitmentMonths: decimalString.optional(),
          upfrontPerUnit: decimalString.optional(),
          billedHoursPerMonth: decimalString.optional(),
        }),
      ),
    }),
    z.strictObject({ kind: z.literal('purchase'), ...unitPrices }),
  ]),
})

// 좌석형 구독 대안이다. 결제 방식별 좌석당 월 단가를 1개 이상 지정한다.
const seatOption = z.strictObject({
  ...optionBase,
  kind: z.literal('seat'),
  priceSelection: priceSelectionSchema.optional(),
  minimumSeats: sourced(decimalString).optional(),
  prices: z
    .array(
      z.strictObject({
        billing: z.enum(['monthly', 'annual']),
        pricePerSeatPerMonth: decimalString,
        sourceRef: text.optional(),
        note: text.optional(),
      }),
    )
    .min(1, '결제 방식별 좌석 단가가 1개 이상 필요하다'),
})

const multiplierAdjustment = <K extends string>(kind: K) =>
  z.strictObject({ kind: z.literal(kind), factor: decimalString })

const assumptionAdjustment = z.discriminatedUnion('kind', [
  multiplierAdjustment('throughput_multiplier'),
  multiplierAdjustment('employees_multiplier'),
  multiplierAdjustment('participation_multiplier'),
  multiplierAdjustment('users_multiplier'),
  z.strictObject({
    kind: z.literal('workload_tokens'),
    workloadId: identifier,
    inputTokensPerRequest: decimalString,
    outputTokensPerRequest: decimalString,
  }),
])

const period = z.strictObject({
  periodId: z.string().regex(/^[A-Za-z0-9-]+$/, '기간 ID 형식이 아니다'),
  label: text,
  months: sourced(decimalString),
  employees: sourced(decimalString),
})

// 업무는 기간별 참여율과 기간별 사용자 수 중 하나만 지정한다. 교차 항목 규칙에서 검사한다.
const workload = z.strictObject({
  id: identifier,
  name: text,
  description: text,
  requiredTier: sourced(qualityTier),
  dataRequirement: sourced(z.enum(['any', 'self_managed_only'])),
  // 사람이 직접 사용하는 업무(interactive)와 시스템이 실행하는 업무(automated)를 구분한다.
  usageMode: sourced(z.enum(['interactive', 'automated'])),
  demandProfile: z.strictObject({
    requestsPerUserPerDay: sourced(decimalString),
    inputTokensPerRequest: sourced(decimalString),
    outputTokensPerRequest: sourced(decimalString),
    multiplier: sourced(decimalString),
    workingDaysPerMonth: sourced(decimalString),
  }),
  participationRates: z.record(z.string(), sourced(decimalString)).optional(),
  users: z.record(z.string(), sourced(decimalString)).optional(),
})

// 업무 묶음은 견적 방식 하나다. 기간, 업무, 기본 선택 조합, 기준안이 묶음마다 다르다.
const workloadSet = z.strictObject({
  id: identifier,
  name: text,
  description: text,
  periods: z.array(period).min(1),
  workloads: z.array(workload).min(1),
  selection: z.record(z.string(), z.string()),
  baselineSelection: z.record(z.string(), z.string()),
})

const releaseBody = {
  releaseId: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, '릴리스 ID 형식이 아니다'),
  title: text,
  currency: z.string().regex(/^[A-Z]{3}$/, 'ISO 4217 통화 코드여야 한다'),
  priceAsOf: text,
  verification: z.enum(['unverified', 'verified']),
  sourceNote: text,
  workloadSets: z.array(workloadSet).min(1),
  gpuSizing: z.strictObject({
    headroomFactor: sourced(decimalString),
    throughput: z.strictObject({
      value: decimalString,
      source: z.enum(['estimated', 'measured']),
      sourceRef: text.optional(),
      note: text.optional(),
    }),
    utilization: sourced(decimalString),
  }),
  deploymentOptions: z
    .array(z.discriminatedUnion('kind', [apiOption, gpuOption, seatOption]))
    .min(1),
  defaults: z.strictObject({
    pricingCondition: rentalPricingCondition,
    crossover: z.strictObject({
      selfHostOptionId: identifier,
      minMonthlyTokens: decimalString,
      maxMonthlyTokens: decimalString,
      chartPoints: z.number().int().min(2).max(200),
      thresholdStep: decimalString,
      maxThroughput: decimalString,
      operatingCosts: z.array(recurringCost),
    }),
  }),
  assumptionRanges: z.array(
    z.strictObject({
      assumptionId: identifier,
      label: text,
      note: text,
      sourceRef: text.optional(),
      low: assumptionAdjustment,
      high: assumptionAdjustment,
      // 범위를 적용하는 업무 묶음이다.
      workloadSetIds: z.array(identifier).min(1),
    }),
  ),
  // 표시 통화 환산에 사용하는 환율이다. 릴리스 통화 1단위당 대상 통화 금액이다.
  exchangeRates: z.array(
    z.strictObject({
      currency: z.string().regex(/^[A-Z]{3}$/, 'ISO 4217 통화 코드여야 한다'),
      rate: decimalString,
      asOf: calendarDate,
      sourceRef: text,
      note: text.optional(),
    }),
  ),
  knownIssues: z.array(
    z.strictObject({
      id: identifier,
      title: text,
      detail: text,
      refs: z.array(text),
    }),
  ),
}

const publication = z.strictObject({
  scope: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('public') }),
    z.strictObject({ kind: z.literal('organization'), organizationId: z.uuid() }),
  ]),
  basePublicReleaseId: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]*$/)
    .nullable(),
  contractPolicy: z.enum(['contract_required', 'contract_then_public']).nullable(),
  referenceRevisionIds: z.array(z.uuid()).min(1),
})

export const releaseDocumentSchema = z.discriminatedUnion('schemaVersion', [
  z.strictObject({ schemaVersion: z.literal(2), ...releaseBody }),
  z.strictObject({ schemaVersion: z.literal(3), ...releaseBody, publication }),
])

export type ReleaseDocument = z.infer<typeof releaseDocumentSchema>
