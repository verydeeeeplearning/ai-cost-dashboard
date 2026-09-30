import { z } from 'zod'
import { calendarDate, decimalString, text } from './schema'

// 벤치마크 스냅숏 JSON의 구조 스키마다. 곡선 규칙과 곡선 ID는 json-benchmark-repository.ts에서 검사한다.

const httpsUrl = z.string().regex(/^https:\/\/\S+$/, 'https 주소여야 한다')
const count = z.number().int().nonnegative()
const sequenceLength = z.number().int().positive().nullable()
const benchmarkType = z.enum(['fixed', 'agentx'])

const snapshotId = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, '영문 소문자와 숫자의 식별자여야 한다')
const contentHash = z.string().regex(/^[0-9a-f]{64}$/, 'SHA-256 16진 문자열이어야 한다')

/** 측정점은 [응답 속도, GPU당 초당 토큰, 동시 요청 수]이고, 실행 링크가 곡선과 다르면, 4번째 값으로 둔다. */
const point = z.union([
  z.tuple([decimalString, decimalString, z.number().int().positive()]),
  z.tuple([decimalString, decimalString, z.number().int().positive(), httpsUrl]),
])

export const benchmarkSnapshotSchema = z.strictObject({
  schemaVersion: z.literal(1),
  snapshotId,
  contentHash,
  source: z.strictObject({
    name: text,
    apiBaseUrl: httpsUrl,
    apiVersion: text,
    retrievedAt: calendarDate,
    requests: z.array(
      z.strictObject({
        url: httpsUrl,
        bytes: count,
        retrievedAt: text,
        rows: count.optional(),
      }),
    ),
  }),
  models: z.array(z.strictObject({ key: text, displayName: text })).min(1),
  hardware: z
    .array(
      z.strictObject({
        id: text,
        vendor: z.enum(['nvidia', 'amd']),
        name: text,
        memoryGb: decimalString,
        rentalUnits: z.array(decimalString).min(1),
        referenceCostPerHour: z
          .strictObject({ owning: decimalString, rental: decimalString })
          .optional(),
      }),
    )
    .min(1),
  scenarios: z.array(
    z.strictObject({
      id: text,
      benchmarkType,
      isl: sequenceLength,
      osl: sequenceLength,
      active: z.boolean(),
    }),
  ),
  curves: z.array(
    z.strictObject({
      id: text,
      model: text,
      hardwareId: text,
      framework: text,
      precision: text,
      specDecoding: text,
      disaggregated: z.boolean(),
      benchmarkType,
      isl: sequenceLength,
      osl: sequenceLength,
      date: calendarDate,
      image: text.optional(),
      runUrl: httpsUrl.optional(),
      revisionId: z
        .string()
        .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
        .optional(),
      dominatedCount: count,
      reducedCount: count,
      points: z.array(point).min(1),
    }),
  ),
  excluded: z.array(
    z.strictObject({ model: text, reason: text, count: z.number().int().positive() }),
  ),
})

export type BenchmarkSnapshotDocument = z.infer<typeof benchmarkSnapshotSchema>

/** 스냅숏 요약 JSON의 구조 스키마다. 하드웨어와 시나리오는 스냅숏의 순서이고, 정밀도는 사전 순서다. */
export const benchmarkSummarySchema = z.strictObject({
  schemaVersion: z.literal(1),
  snapshotId,
  contentHash,
  source: z.strictObject({ name: text, retrievedAt: calendarDate }),
  models: z
    .array(
      z.strictObject({
        key: text,
        displayName: text,
        hardwareIds: z.array(text),
        scenarioIds: z.array(text),
        precisions: z.array(text),
        latestMeasuredAt: calendarDate.optional(),
      }),
    )
    .min(1),
})
