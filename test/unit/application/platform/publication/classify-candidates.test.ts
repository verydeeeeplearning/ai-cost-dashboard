import { describe, expect, it } from 'vitest'
import { classifyCandidates } from '@/application/platform/use-cases/publication/classify-candidates'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import {
  DEFAULT_PRICE_JUMP_THRESHOLD,
  priceChangeValueOf,
  validatePriceChanges,
  type PriceChange,
  type PriceChangeValue,
} from '@/domain/platform/publication/price-changes'
import { DEFAULT_CHANGE_DETECTION_POLICY } from '@/domain/policies/change-classification'
import { priceRevisionInput } from '../../../../support/price-revision'

const PUBLIC = { kind: 'public' } as const
const KEY = 'native-api:gpt-4.1:input'

const revision = (index: number, overrides: Partial<PriceRevision> = {}) =>
  priceRevisionInput({
    id: `base-${index}`,
    logicalKey: index === 0 ? KEY : `native-api:gpt-4.1:input:r${index}`,
    optionId: `api-gpt-4-1-${index}`,
    region: index === 0 ? null : `region-${index}`,
    rate: '2',
    unitQuantity: '1000000',
    ...overrides,
  })
/** 같은 모델·과금 항목의 다른 리전 가격 9개와 대상 가격 1개로 구성한 기준 목록이다. */
const BASE = Array.from({ length: 10 }, (_, index) => revision(index))
const upsert = (
  overrides: Partial<PriceChangeValue> = {},
  logicalKey = KEY,
  reason: string | null = null,
): PriceChange => {
  const before = BASE.find((item) => item.logicalKey === logicalKey) ?? BASE[0]!
  return {
    action: 'upsert',
    logicalKey,
    candidateId: 'candidate-1',
    reason,
    price: { ...priceChangeValueOf(before), evidenceIds: ['evidence-new'], ...overrides },
  }
}
function classify(changes: readonly PriceChange[], base: readonly PriceRevision[] = BASE) {
  const validation = validatePriceChanges({
    scope: PUBLIC,
    base,
    changes,
    knownModelIds: new Set(['gpt-4-1']),
    valuationDate: '2026-09-30',
  })
  return classifyCandidates({ base, changes, validation })
}
const gradeOf = (changes: readonly PriceChange[], key = KEY) =>
  classify(changes).items.find((item) => item.logicalKey === key)

describe('변경 세트 후보의 변경 등급 분류', () => {
  it('근거가 있는 수집 후보의 5% 이하 변경은 A이고, 변경 세트 전체가 A이면 자동 발행 후보다', () => {
    // Act
    const result = classify([upsert({ rate: '2.1' })])

    // Assert
    expect(result.items).toEqual([
      {
        logicalKey: KEY,
        kind: 'small_price',
        grade: 'A',
        overridable: true,
        stopCandidate: false,
      },
    ])
    expect(result.counts).toEqual({ record: 0, A: 1, B: 0, C: 0, hold: 0 })
    expect(result.automatic).toBe(true)
    expect(result.policy).toEqual(DEFAULT_CHANGE_DETECTION_POLICY)
  })

  it('가격이 같고 원문 근거만 새로 확인한 후보는 변경 없음으로 기록만 한다', () => {
    // Act
    const result = classify([upsert({ evidenceIds: ['evidence-reconfirmed'] })])

    // Assert
    expect(result.items[0]).toMatchObject({ kind: 'unchanged', grade: 'record' })
    expect(result.automatic).toBe(false)
  })

  it('사람이 사유를 적은 수동 보정은 원문 파서 결과가 아니므로 A로 분류하지 않는다', () => {
    expect(gradeOf([upsert({ rate: '2.1' }, KEY, '공지 오타 수정')])).toMatchObject({
      kind: 'small_price',
      grade: 'B',
    })
  })

  it('중간 변경은 B, 급변과 과금 조건 변경은 C이며, 조건 변경은 우회할 수 없다', () => {
    expect(gradeOf([upsert({ rate: '2.4' })])).toMatchObject({ kind: 'medium_price', grade: 'B' })
    expect(gradeOf([upsert({ rate: '2.6' })])).toMatchObject({ kind: 'jump', grade: 'C' })
    expect(gradeOf([upsert({ conditions: { batch: true } })])).toMatchObject({
      kind: 'unit_or_condition',
      grade: 'C',
      overridable: false,
    })
  })

  it('삭제는 사라짐(C), 새 항목은 모델 대응이 있으면 B, 없으면 보류다', () => {
    expect(gradeOf([{ action: 'remove', logicalKey: KEY, reason: '판매 종료' }])).toMatchObject({
      kind: 'disappeared',
      grade: 'C',
    })
    expect(
      gradeOf([upsert({ dimension: 'output_token' }, 'new:output')], 'new:output'),
    ).toMatchObject({ kind: 'new_item', grade: 'B' })
    expect(
      gradeOf(
        [upsert({ modelId: 'unknown-model', dimension: 'output_token' }, 'new:unknown')],
        'new:unknown',
      ),
    ).toMatchObject({ kind: 'new_item', grade: 'hold' })
  })

  it('같은 모델·과금 항목의 다른 리전 가격 중앙값과 비교해 3배 이상이면 이상치(C)다', () => {
    // Arrange: 기준 가격이 이미 6인 대상이 6.2로 바뀌면 변경 폭은 5% 이하지만, 다른 리전 중앙값 2의 3배를 넘는다
    const base = [revision(0, { rate: '6' }), ...BASE.slice(1)]
    const validation = validatePriceChanges({
      scope: PUBLIC,
      base,
      changes: [upsert({ rate: '6.2' })],
      knownModelIds: new Set(['gpt-4-1']),
      valuationDate: '2026-09-30',
    })

    // Act
    const result = classifyCandidates({ base, changes: [upsert({ rate: '6.2' })], validation })

    // Assert
    expect(result.items[0]).toMatchObject({ kind: 'outlier', grade: 'C' })
    expect(result.automatic).toBe(false)
  })

  it('A 변경이 전체 항목의 20%를 넘으면 모두 B로 올리고, 20% 이하이면 A로 유지한다', () => {
    // Arrange: 기준 항목 10개 중 2개(20%)와 3개(30%)를 소폭 변경한다
    const keys = BASE.map((item) => item.logicalKey)
    const small = (count: number) =>
      keys.slice(0, count).map((key) => upsert({ rate: '2.02' }, key))

    // Act
    const at20 = classify(small(2))
    const over20 = classify(small(3))

    // Assert
    expect(at20.counts).toMatchObject({ A: 2, B: 0 })
    expect(at20.automatic).toBe(true)
    expect(over20.counts).toMatchObject({ A: 0, B: 3 })
    expect(over20.automatic).toBe(false)
  })

  it('A와 B가 섞이거나 차단 문제가 있으면 자동 발행 후보가 아니다', () => {
    const second = BASE[1]!.logicalKey
    expect(classify([upsert({ rate: '2.02' }), upsert({ rate: '2.4' }, second)]).automatic).toBe(
      false,
    )
    expect(classify([upsert({ rate: '2.02', evidenceIds: [] })]).automatic).toBe(false)
  })

  it('정책 값을 바꾸면 같은 변경의 등급도 달라진다', () => {
    // Arrange
    const changes = [upsert({ rate: '2.45' })]
    const validation = validatePriceChanges({
      scope: PUBLIC,
      base: BASE,
      changes,
      knownModelIds: new Set(['gpt-4-1']),
      valuationDate: '2026-09-30',
    })

    // Act
    const result = classifyCandidates({
      base: BASE,
      changes,
      validation,
      policy: { ...DEFAULT_CHANGE_DETECTION_POLICY, jumpMin: '0.2' },
    })

    // Assert
    expect(result.items[0]).toMatchObject({ kind: 'jump', grade: 'C' })
  })

  it('2C 검증의 급변 경고 기준은 변경 등급 정책의 급변 기준과 같다', () => {
    expect(DEFAULT_PRICE_JUMP_THRESHOLD.toString()).toBe(DEFAULT_CHANGE_DETECTION_POLICY.jumpMin)
  })
})
