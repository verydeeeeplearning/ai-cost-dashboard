import { z } from 'zod'
import { decimalString, identifier, text } from './schema'

// GPU 가격 목록 JSON의 구조 스키마다. 항목 ID 중복은 json-gpu-price-catalog-repository.ts에서 검사한다.

/** 공개 가격 페이지 주소(https) 또는 워크북 셀 위치(예를 들어 Infra TCO!Y51)다. */
const sourceRef = z
  .string()
  .regex(
    /^(https:\/\/\S+|[^!]+![A-Z]+[0-9]+(:[A-Z]+[0-9]+)?)$/,
    'https 주소 또는 워크북 셀 위치여야 한다',
  )
const positiveDecimal = decimalString.refine((value) => /[1-9]/.test(value), '0보다 커야 한다')
const base = {
  id: identifier,
  hardwareId: identifier,
  provider: text,
  product: text,
  hourlyPerGpu: positiveDecimal,
  gpusPerUnit: z.string().regex(/^[1-9][0-9]*$/, '양의 정수여야 한다'),
  sourceRef,
  /** 조회일(YYYY-MM-DD) 또는 기준 월(YYYY-MM)이다. */
  asOf: z.string().regex(/^\d{4}-\d{2}(-\d{2})?$/, 'YYYY-MM 또는 YYYY-MM-DD 형식이어야 한다'),
  note: text.optional(),
}

export const gpuPriceCatalogSchema = z.strictObject({
  schemaVersion: z.literal(1),
  catalogId: identifier,
  sourceNote: text,
  entries: z
    .array(
      z.discriminatedUnion('source', [
        z.strictObject({
          ...base,
          source: z.literal('public_list'),
          pricingCondition: z.enum([
            'on_demand',
            'reserved_1_month',
            'reserved_1_year',
            'reserved_3_year',
          ]),
        }),
        z.strictObject({ ...base, source: z.literal('reference_estimate') }),
      ]),
    )
    .min(1),
})

export type GpuPriceCatalogDocument = z.infer<typeof gpuPriceCatalogSchema>
