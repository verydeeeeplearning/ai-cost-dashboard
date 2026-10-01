import { z } from 'zod'
import { calendarDate, decimalString, identifier, qualityTier, text } from './schema'

// 모델 목록 JSON의 구조 스키마다. 이름 연결 규칙은 json-model-catalog-repository.ts에서 검사한다.

/** 근거 없는 0원 단가를 막기 위해 0보다 큰 단가만 받는다. */
const positivePrice = decimalString.refine((value) => /[1-9]/.test(value), '0보다 커야 한다')

const model = z.strictObject({
  id: identifier,
  name: text,
  company: text,
  weights: z.enum(['open', 'closed']),
  qualityTier,
  useCase: text.optional(),
  capabilities: text.optional(),
  sourceRef: text,
})

const alias = z.strictObject({
  name: text,
  modelId: identifier,
  sourceRef: text.optional(),
  note: text.optional(),
})

const priceRecord = z.strictObject({
  modelName: text,
  source: z.enum(['model_price_sheet', 'cost_analysis', 'research']),
  inputPerMillion: positivePrice,
  outputPerMillion: positivePrice,
  sourceRef: text,
  note: text.optional(),
})

const revisionId = text.max(200)
const modernPriceBase = {
  modelName: text,
  source: z.enum(['model_price_sheet', 'cost_analysis', 'research', 'published_price']),
  inputPerMillion: decimalString,
  outputPerMillion: decimalString,
  sourceRef: text,
  note: text.optional(),
}
const modernPriceRecord = z.discriminatedUnion('recordPurpose', [
  z
    .strictObject({
      ...modernPriceBase,
      recordPurpose: z.literal('calculation'),
      modelId: identifier,
      optionId: identifier,
      priceRevisionId: revisionId,
      outputPriceRevisionId: revisionId,
    })
    .refine((record) => record.priceRevisionId !== record.outputPriceRevisionId, {
      message: '입력과 출력의 가격 개정은 서로 달라야 한다.',
      path: ['outputPriceRevisionId'],
    }),
  z.strictObject({
    ...modernPriceBase,
    recordPurpose: z.literal('historical'),
    priceRevisionId: revisionId.nullable(),
    outputPriceRevisionId: revisionId.nullable().optional(),
    modelId: identifier.optional(),
    optionId: identifier.optional(),
  }),
  z.strictObject({
    ...modernPriceBase,
    recordPurpose: z.literal('bundle_average'),
    priceRevisionId: z.null(),
    outputPriceRevisionId: z.null().optional(),
    modelId: identifier.optional(),
    optionId: identifier.optional(),
  }),
])

const profile = z.strictObject({
  modelName: text,
  sourceRef: text,
  description: text.optional(),
  enterpriseVersion: text.optional(),
  agentic: text.optional(),
  multimodal: text.optional(),
  strengths: text.optional(),
  primaryUseCase: text.optional(),
  adoption: text.optional(),
  pricingModel: text.optional(),
  limitations: text.optional(),
})

const metricBase = {
  modelName: text,
  value: text,
  sourceRef: text,
  measuredAt: calendarDate.optional(),
}

/** 벤치마크는 측정 항목 이름(label)이 있어야 하고, 사양 지표는 측정 항목 이름을 두지 않는다. */
const metric = z.union([
  z.strictObject({ ...metricBase, kind: z.literal('benchmark'), label: text }),
  z.strictObject({ ...metricBase, kind: z.enum(['context_window', 'max_output', 'speed']) }),
])

const catalogBase = {
  releaseId: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, '릴리스 ID 형식이 아니다'),
  sourceNote: text,
  models: z.array(model).min(1),
  aliases: z.array(alias),
  profiles: z.array(profile),
  metrics: z.array(metric),
  nameNotes: z.array(z.strictObject({ name: text, note: text })),
}

/** 신규 등록의 원문 근거와 확인 가능한 날짜다. 구형 목록에는 새 필드를 허용하지 않는다. */
export const catalogModelSchemaV3 = model.extend({
  weights: model.shape.weights.nullable(),
  qualityTier: qualityTier.nullable(),
  releasedAt: calendarDate.nullable().optional(),
  firstObservedAt: calendarDate.optional(),
  lastVerifiedAt: calendarDate.optional(),
})

export const catalogDocumentSchema = z.discriminatedUnion('schemaVersion', [
  z.strictObject({
    ...catalogBase,
    schemaVersion: z.literal(1),
    priceRecords: z.array(priceRecord),
  }),
  z.strictObject({
    ...catalogBase,
    schemaVersion: z.literal(2),
    priceRecords: z.array(modernPriceRecord),
  }),
  z.strictObject({
    ...catalogBase,
    schemaVersion: z.literal(3),
    models: z.array(catalogModelSchemaV3).min(1),
    priceRecords: z.array(modernPriceRecord),
  }),
])

export type CatalogDocument = z.infer<typeof catalogDocumentSchema>
