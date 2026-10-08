import { z } from 'zod'
import { evaluateTailLatency } from '@/domain/goodput/tail-latency'
import { canonicalJson } from '@/application/mappers/canonical-json'

const hash = z.string().regex(/^[a-f0-9]{64}$/)
const text = z.string().trim().min(1).max(1000)
const limit = z.strictObject({
  value: z
    .string()
    .max(40)
    .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/),
  unit: z.enum(['s', 'ms', 'us', 'ns']),
})
const row = z.strictObject({ rowId: text, rawRowHash: hash })
const source = z.strictObject({
  revisionId: text,
  sourceKind: z.literal('public_benchmark'),
  syntheticDependency: z.boolean(),
  rights: z.literal('unconfirmed'),
  normalizedHash: hash,
  rawBytesHash: z.null(),
  retrievedAt: z.iso.datetime({ offset: true }),
  sourceLocation: z.string().url().max(4000),
})
export const tcaPublicTailLatencyRequestSchema = z.strictObject({
  revisionId: text,
  normalizedHash: hash,
  rowId: text,
  model: text,
  inputTokens: z.number().int().positive().safe(),
  outputTokens: z.number().int().positive().safe(),
  limits: z.strictObject({ ttft: limit, itl: limit }),
})
const checkEvidence = z.strictObject({
  kind: z.enum(['ttft', 'itl']),
  row,
  sourceField: z.string().min(1).max(1000).nullable(),
  measured: limit.extend({ statistic: z.literal('p99') }).nullable(),
  limit,
})
const check = z.discriminatedUnion('status', [
  checkEvidence.extend({
    status: z.literal('satisfied'),
    reasonCode: z.literal('P99_WITHIN_LIMIT'),
  }),
  checkEvidence.extend({
    status: z.literal('violated'),
    reasonCode: z.literal('P99_LIMIT_EXCEEDED'),
  }),
  checkEvidence.extend({ status: z.literal('undetermined'), reasonCode: z.literal('P99_MISSING') }),
])
const evaluation = z
  .strictObject({
    engineVersion: z.literal('goodput-tail-latency-v1'),
    status: z.enum(['satisfied', 'violated', 'undetermined']),
    row,
    checks: z.strictObject({ ttft: check, itl: check }),
  })
  .superRefine((value, context) => {
    try {
      const metric = (kind: 'ttft' | 'itl') => {
        const c = value.checks[kind]
        if (
          c.kind !== kind ||
          canonicalJson(c.row) !== canonicalJson(value.row) ||
          (c.measured === null) !== (c.sourceField === null)
        )
          throw new Error('고정 측정 불일치')
        return c.measured === null
          ? null
          : { ...c.measured, kind, sourceField: c.sourceField!, row: c.row }
      }
      const expected = evaluateTailLatency(
        { ...value.row, ttftP99: metric('ttft'), itlP99: metric('itl') },
        { ttft: value.checks.ttft.limit, itl: value.checks.itl.limit },
      )
      if (canonicalJson(expected) !== canonicalJson(value)) throw new Error('지연 판정 불일치')
    } catch {
      context.addIssue({
        code: 'custom',
        message: '같은 원시 행의 실제 p99와 정확 단위 판정이 일치해야 합니다.',
      })
    }
  })
export const tcaPublicTailLatencyManifestSchema = z.strictObject({
  request: tcaPublicTailLatencyRequestSchema,
  source,
  rawRow: z.strictObject({ rowId: text, hash, hashVersion: z.literal('inferencex-json-row/1') }),
  evaluationHash: hash,
})
export const tcaPublicTailLatencyResultSchema = z.strictObject({
  scope: z.literal('public_benchmark_configuration'),
  source,
  conditions: z.strictObject({
    model: text,
    hardware: text,
    benchmarkType: z.literal('single_turn'),
    inputTokens: z.number().int().positive().safe(),
    outputTokens: z.number().int().positive().safe(),
  }),
  rawRowHashVersion: z.literal('inferencex-json-row/1'),
  rawRowCanonicalJson: z.string().min(1).max(2_000_000),
  evaluation,
  jointSuccessRate: z.null(),
  customerQualityConfirmed: z.literal(false),
  publicationAllowed: z.literal(false),
})
