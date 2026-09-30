import { describe, expect, it } from 'vitest'
import {
  applyThroughputChanges,
  isThroughputKey,
  THROUGHPUT_KEY_PREFIX,
  validateThroughputChanges,
  type ThroughputCurveValue,
  type ThroughputRevision,
  type ThroughputUpsert,
} from '@/domain/platform/benchmarks/throughput-revision'

const CURVE_ID = '["minimaxm3","b200","vllm","fp8","none",false,"fixed",1024,1024,"2026-09-01"]'
const KEY = `${THROUGHPUT_KEY_PREFIX}${CURVE_ID}`

function curve(overrides: Partial<ThroughputCurveValue> = {}): ThroughputCurveValue {
  return {
    payloadVersion: 1,
    curveId: CURVE_ID,
    model: 'minimaxm3',
    hardwareId: 'b200',
    framework: 'vllm',
    precision: 'fp8',
    specDecoding: 'none',
    disaggregated: false,
    benchmarkType: 'fixed',
    isl: 1024,
    osl: 1024,
    date: '2026-09-01',
    metrics: {
      interactivity: 'mean_intvty',
      throughput: 'tput_per_gpu',
      unit: 'tokens_per_second_per_gpu',
    },
    selectionRule: 'pareto-frontier/max-64',
    points: [
      { interactivity: '40', throughput: '1500', concurrency: 64 },
      { interactivity: '100', throughput: '600', concurrency: 8 },
    ],
    sourceRowCount: 3,
    dominatedCount: 1,
    reducedCount: 0,
    evidenceIds: ['evidence-1'],
    ...overrides,
  }
}
const upsert = (value = curve(), logicalKey = KEY): ThroughputUpsert => ({
  action: 'upsert_throughput',
  logicalKey,
  candidateId: 'candidate-1',
  reason: null,
  curve: value,
})
const revision = (value = curve()): ThroughputRevision => ({
  ...value,
  id: 'revision-1',
  scope: { kind: 'public' },
  logicalKey: KEY,
  contentHash: 'a'.repeat(64),
})

describe('throughput 개정 변경 규칙(2C 5-5)', () => {
  it('성능 논리 키는 benchmark: 접두어로 가격 논리 키와 구분한다', () => {
    expect(isThroughputKey(KEY)).toBe(true)
    expect(isThroughputKey('native_api:gpt-5-4:input_token')).toBe(false)
  })

  it('새 곡선은 경고로 추가하고, 같은 곡선은 변경 없음, 값이 다른 같은 조건은 변경 경고다', () => {
    // Arrange
    const changed = curve({
      points: [{ interactivity: '40', throughput: '1400', concurrency: 64 }],
    })

    // Act
    const added = validateThroughputChanges({ base: [], changes: [upsert()] })
    const same = validateThroughputChanges({ base: [revision()], changes: [upsert()] })
    const updated = validateThroughputChanges({ base: [revision()], changes: [upsert(changed)] })

    // Assert
    expect(added.issues).toEqual([
      { code: 'NEW_THROUGHPUT_ITEM', severity: 'warning', logicalKey: KEY },
    ])
    expect(added.items).toEqual([
      {
        logicalKey: KEY,
        action: 'added',
        before: null,
        after: { points: 2, maxInteractivity: '100' },
      },
    ])
    expect(same.counts).toEqual({ added: 0, changed: 0, removed: 0, unchanged: 1 })
    expect(updated.issues).toEqual([
      { code: 'THROUGHPUT_CHANGED', severity: 'warning', logicalKey: KEY },
    ])
    expect(updated.items[0]).toMatchObject({
      action: 'changed',
      before: { points: 2, maxInteractivity: '100' },
      after: { points: 1, maxInteractivity: '40' },
    })
  })

  it('근거 누락, 곡선 규칙 위반, 곡선 ID와 논리 키·조건의 불일치, 중복 변경은 발행을 막는다', () => {
    // Arrange
    const changes = [
      upsert(curve({ evidenceIds: [] })),
      upsert(
        curve({
          curveId: CURVE_ID.replace('b200', 'h100'),
        }),
        `${THROUGHPUT_KEY_PREFIX}${CURVE_ID.replace('b200', 'h100')}`,
      ),
      upsert(
        curve({
          points: [
            { interactivity: '40', throughput: '600', concurrency: 64 },
            { interactivity: '100', throughput: '1500', concurrency: 8 },
          ],
        }),
        `${THROUGHPUT_KEY_PREFIX}x`,
      ),
      upsert(curve(), KEY),
    ]

    // Act
    const result = validateThroughputChanges({ base: [], changes })

    // Assert
    expect(result.issues.filter((issue) => issue.severity === 'blocking')).toEqual([
      { code: 'EVIDENCE_MISSING', severity: 'blocking', logicalKey: KEY },
      {
        code: 'THROUGHPUT_KEY_MISMATCH',
        severity: 'blocking',
        logicalKey: `${THROUGHPUT_KEY_PREFIX}${CURVE_ID.replace('b200', 'h100')}`,
      },
      {
        code: 'THROUGHPUT_KEY_MISMATCH',
        severity: 'blocking',
        logicalKey: `${THROUGHPUT_KEY_PREFIX}x`,
      },
      {
        code: 'THROUGHPUT_CURVE_INVALID',
        severity: 'blocking',
        logicalKey: `${THROUGHPUT_KEY_PREFIX}x`,
      },
      { code: 'CHANGE_DUPLICATE', severity: 'blocking', logicalKey: KEY },
    ])
  })

  it('제외는 기존 곡선이 있어야 하고, 적용 결과에서 제외한 곡선은 빠지며 새 곡선은 뒤에 추가한다', () => {
    // Arrange
    const other = `${THROUGHPUT_KEY_PREFIX}["dsv4"]`
    const removal = { action: 'remove' as const, logicalKey: KEY, reason: '측정 철회' }

    // Act
    const missing = validateThroughputChanges({
      base: [],
      changes: [{ action: 'remove', logicalKey: other, reason: '없음' }],
    })
    const removed = validateThroughputChanges({ base: [revision()], changes: [removal] })
    const applied = applyThroughputChanges([revision()], [removal])
    const extended = applyThroughputChanges([revision()], [upsert(curve(), other)])

    // Assert
    expect(missing.issues).toEqual([
      { code: 'REMOVE_TARGET_MISSING', severity: 'blocking', logicalKey: other },
    ])
    expect(removed.issues).toEqual([
      { code: 'THROUGHPUT_REMOVED', severity: 'warning', logicalKey: KEY },
    ])
    expect(removed.counts.removed).toBe(1)
    expect(applied).toEqual([])
    expect(extended).toEqual([
      expect.objectContaining({ kind: 'kept', logicalKey: KEY, baseRevisionId: 'revision-1' }),
      expect.objectContaining({ kind: 'added', logicalKey: other, candidateId: 'candidate-1' }),
    ])
  })
})
