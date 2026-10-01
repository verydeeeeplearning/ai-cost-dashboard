import { z } from 'zod'
import { decimalString, identifier, text } from './schema'

// GPU 가격 목록 JSON의 구조 스키마다. 항목 ID 중복은 json-gpu-price-catalog-repository.ts에서 검사한다.

/**
 * 공개 가격 페이지 주소(https), 워크북 셀 위치(예를 들어 Infra TCO!Y51), 발행 가격 개정(price-revision:<개정 ID>)
 * 중 하나다. 발행 가격 개정은 릴리스 GPU 가격 목록(2D 7-3)이 사용한다.
 */
const sourceRef = z
  .string()
  .regex(
    /^(https:\/\/\S+|[^!]+![A-Z]+[0-9]+(:[A-Z]+[0-9]+)?|price-revision:[0-9a-f-]{1,64})$/,
    'https 주소, 워크북 셀 위치, 발행 가격 개정 중 하나여야 한다',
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
  /** 공급업체 구분(E8)이다. 생략하면 공급업체 이름으로 판단한다. */
  vendorType: z.enum(['csp', 'neocloud']).optional(),
  /** 클라우드 지역 코드(예를 들어 ap-northeast-2, koreacentral)다. 모든 지역의 가격이 같으면 global이다. */
  region: z
    .string()
    .max(40)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, '소문자, 숫자, 하이픈으로 구성한 지역 코드여야 한다')
    .optional(),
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
