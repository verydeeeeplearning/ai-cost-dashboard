import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { nonNegative } from '@/domain/goodput/validation'
import { z } from 'zod'

// InferenceX Data API v1 응답의 스키마다. 알 수 없는 필드는 허용하고(z.object의 기본 동작), 스냅숏에 사용하는 필드만
// 검사한다. 필드 정의는 공개 OpenAPI 3.1 문서(/api/openapi.json)와 2026-09-29 조회 응답을 기준으로 한다.

const nonEmpty = z.string().min(1)
export const optionsSchema = z.object({
  apiVersion: nonEmpty,
  models: z.array(
    z.object({
      name: nonEmpty,
      dbKeys: z.array(nonEmpty).min(1),
      category: z.string().optional(),
      releaseDate: z.string().optional(),
    }),
  ),
  sequences: z.array(
    z.object({
      key: nonEmpty,
      isl: z.number().positive().nullable(),
      osl: z.number().positive().nullable(),
      kind: nonEmpty,
      deprecated: z.boolean().optional(),
    }),
  ),
  hardware: z.array(
    z.object({
      key: nonEmpty,
      label: nonEmpty,
      vendor: nonEmpty,
      costPerHour: z
        .object({ h: z.number().nonnegative(), r: z.number().nonnegative() })
        .optional(),
    }),
  ),
})
export const gpuSpecsSchema = z.object({
  apiVersion: nonEmpty,
  chips: z.array(
    z.object({
      key: nonEmpty,
      label: nonEmpty,
      vendor: nonEmpty,
      memoryGB: z.number().positive(),
      scaleUpWorldSize: z.number().int().positive(),
    }),
  ),
})

/** 알려진 단위 접미사만 지원한다. 실제 고정 공개 44행에는 이 p99 필드가 없다. */
export const INFERENCEX_TAIL_FIELDS = [
  { kind: 'ttft', field: 'ttft_p99_s', unit: 's' },
  { kind: 'ttft', field: 'ttft_p99_ms', unit: 'ms' },
  { kind: 'ttft', field: 'ttft_p99_us', unit: 'us' },
  { kind: 'ttft', field: 'ttft_p99_ns', unit: 'ns' },
  { kind: 'ttft', field: 'p99_ttft_s', unit: 's' },
  { kind: 'ttft', field: 'p99_ttft_ms', unit: 'ms' },
  { kind: 'ttft', field: 'p99_ttft_us', unit: 'us' },
  { kind: 'ttft', field: 'p99_ttft_ns', unit: 'ns' },
  { kind: 'itl', field: 'itl_p99_s', unit: 's' },
  { kind: 'itl', field: 'itl_p99_ms', unit: 'ms' },
  { kind: 'itl', field: 'itl_p99_us', unit: 'us' },
  { kind: 'itl', field: 'itl_p99_ns', unit: 'ns' },
  { kind: 'itl', field: 'p99_itl_s', unit: 's' },
  { kind: 'itl', field: 'p99_itl_ms', unit: 'ms' },
  { kind: 'itl', field: 'p99_itl_us', unit: 'us' },
  { kind: 'itl', field: 'p99_itl_ns', unit: 'ns' },
] as const
export const INFERENCEX_RAW_ROW_HASH_VERSION = 'inferencex-json-row/1' as const

export interface InferenceXRawRowEvidence {
  readonly rowId: string
  readonly rawRowHash: string
  readonly hashVersion: typeof INFERENCEX_RAW_ROW_HASH_VERSION
  /** JSON.parse 후 객체의 정규 JSON이다. 파싱 전 숫자 token·응답 바이트를 뜻하지 않는다. */
  readonly canonicalJson: string
}

/** Number로 받은 지표는 이미 파싱된 표현을 보존한다. 소수 6자리로 줄이지 않는다. */
export function inferenceXTailDecimalText(value: string | number): string {
  if (typeof value === 'string') return value
  const text = String(value)
  const [coefficient = '', exponent] = text.toLowerCase().split('e')
  if (exponent === undefined) return text
  const [whole = '', fraction = ''] = coefficient.split('.')
  const digits = whole + fraction
  const point = whole.length + Number(exponent)
  if (point <= 0) return '0.' + '0'.repeat(-point) + digits
  if (point >= digits.length) return digits + '0'.repeat(point - digits.length)
  return digits.slice(0, point) + '.' + digits.slice(point)
}

function supportedTailValue(value: string | number): boolean {
  try {
    nonNegative(inferenceXTailDecimalText(value), 'p99')
    return true
  } catch {
    return false
  }
}
const tailValue = z
  .union([
    z
      .string()
      .max(40)
      .refine(supportedTailValue, '0 이상·소수 12자리 이하의 p99 문자열이 필요하다.'),
    z
      .number()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER)
      .refine(supportedTailValue, '지원 범위의 파싱된 p99 숫자가 필요하다.'),
  ])
  .nullable()
  .optional()
type TailField = (typeof INFERENCEX_TAIL_FIELDS)[number]['field']
const tailShape = Object.fromEntries(
  INFERENCEX_TAIL_FIELDS.map(({ field }) => [field, tailValue]),
) as Record<TailField, typeof tailValue>
const benchmarkMetricsSchema = z.object({
  tput_per_gpu: z.number().optional(),
  mean_intvty: z.number().optional(),
  input_tput_per_gpu: z.number().optional(),
  output_tput_per_gpu: z.number().optional(),
  ...tailShape,
})
const rowShape = {
  id: z.union([z.number().int(), nonEmpty]),
  hardware: nonEmpty,
  framework: nonEmpty,
  model: nonEmpty,
  precision: nonEmpty,
  spec_method: nonEmpty,
  disagg: z.boolean(),
  benchmark_type: nonEmpty,
  isl: z.number().positive().nullable(),
  osl: z.number().positive().nullable(),
  conc: z.number().int().positive(),
  image: z.string().nullable().optional(),
  metrics: benchmarkMetricsSchema,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  run_url: z.string().nullable().optional(),
}
const benchmarkRowCleanSchema = z.object(rowShape)
const benchmarkRowInputSchema = z
  .object({
    ...rowShape,
    metrics: benchmarkMetricsSchema.passthrough(),
  })
  .passthrough()
  .superRefine((raw, context) => {
    for (const kind of ['ttft', 'itl'] as const) {
      const present = INFERENCEX_TAIL_FIELDS.filter(
        ({ kind: metricKind, field }) =>
          kind === metricKind && raw.metrics[field] !== undefined && raw.metrics[field] !== null,
      )
      if (present.length > 1)
        context.addIssue({
          code: 'custom',
          path: ['metrics', present[1]!.field],
          message: '같은 지연의 복수 p99 필드·단위를 임의로 선택할 수 없다.',
        })
    }
  })

/** legacy 필드는 유지하고 알려진 p99와 탈락 전 원문 행의 근거를 별도로 보존한다. */
export const benchmarkRowsSchema = z.array(
  benchmarkRowInputSchema.transform((raw, context) => {
    let serialized: string
    try {
      serialized = canonicalJson(raw)
    } catch {
      context.addIssue({ code: 'custom', message: '원시 행을 정규 JSON으로 보존할 수 없다.' })
      return z.NEVER
    }
    return {
      ...benchmarkRowCleanSchema.parse(raw),
      rawRowEvidence: Object.freeze({
        rowId: String(raw.id),
        rawRowHash: createHash('sha256').update(serialized, 'utf8').digest('hex'),
        hashVersion: INFERENCEX_RAW_ROW_HASH_VERSION,
        canonicalJson: serialized,
      }),
    }
  }),
)

export type InferenceXOptions = z.infer<typeof optionsSchema>
export type InferenceXGpuSpecs = z.infer<typeof gpuSpecsSchema>
/** 기존 수동 legacy 행은 여전히 유효하다. tail 소비에는 parser의 근거가 필수다. */
export type InferenceXBenchmarkRow = z.infer<typeof benchmarkRowCleanSchema> & {
  readonly rawRowEvidence?: InferenceXRawRowEvidence
}
