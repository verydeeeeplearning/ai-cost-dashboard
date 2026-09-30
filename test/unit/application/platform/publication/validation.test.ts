import { describe, expect, it } from 'vitest'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import {
  applyPriceChanges,
  priceChangeValueOf,
  PRICE_VALIDATION_RULES_VERSION,
  validatePriceChanges,
  type PriceChange,
  type PriceChangeValue,
  type PriceValidationInput,
} from '@/domain/platform/publication/price-changes'
import { priceRevisionInput } from '../../../../support/price-revision'

const PUBLIC = { kind: 'public' } as const
const KEY = 'native-api:gpt-4.1:input'

const base = (overrides: Partial<PriceRevision> = {}) =>
  priceRevisionInput({ id: 'base-input', rate: '2', unitQuantity: '1000000', ...overrides })
const upsert = (
  overrides: Partial<PriceChangeValue> = {},
  logicalKey = KEY,
  candidateId: string | null = 'candidate-1',
): PriceChange => ({
  action: 'upsert',
  logicalKey,
  candidateId,
  reason: null,
  price: { ...priceChangeValueOf(base()), evidenceIds: ['evidence-new'], ...overrides },
})
function validate(changes: readonly PriceChange[], overrides: Partial<PriceValidationInput> = {}) {
  return validatePriceChanges({
    scope: PUBLIC,
    base: [base()],
    changes,
    knownModelIds: new Set(['gpt-4-1', 'gpt-5-4']),
    valuationDate: '2026-09-30',
    ...overrides,
  })
}
const codes = (changes: readonly PriceChange[], overrides: Partial<PriceValidationInput> = {}) =>
  validate(changes, overrides).issues.map((issue) => `${issue.severity}:${issue.code}`)

describe('가격 변경 검증', () => {
  it('기존 항목의 가격 변경을 전후 금액과 변경률로 요약하고, 30% 미만이면 경고하지 않는다', () => {
    // Act
    const result = validate([upsert({ rate: '2.4' })])

    // Assert
    expect(result.rulesVersion).toBe(PRICE_VALIDATION_RULES_VERSION)
    expect(result.issues).toEqual([])
    expect(result.counts).toEqual({ added: 0, changed: 1, removed: 0, unchanged: 0 })
    expect(result.items).toEqual([
      {
        logicalKey: KEY,
        action: 'changed',
        before: { rate: '2', unitQuantity: '1000000', currency: 'USD', dimension: 'input_token' },
        after: { rate: '2.4', unitQuantity: '1000000', currency: 'USD', dimension: 'input_token' },
        changeRate: '0.2',
      },
    ])
  })

  it('가격 급변(30% 이상), 무료에서 유료 전환, 새 항목, 삭제는 경고이며 발행을 막지 않는다', () => {
    // Act and Assert
    expect(codes([upsert({ rate: '2.6' })])).toEqual(['warning:PRICE_JUMP'])
    expect(codes([upsert({ rate: '1.4' })])).toEqual(['warning:PRICE_JUMP'])
    expect(codes([upsert({ rate: '1' })], { base: [base({ rate: '0' })] })).toEqual([
      'warning:PAID_FROM_ZERO',
    ])
    expect(codes([upsert({ dimension: 'output_token' }, 'native-api:gpt-4.1:output')])).toEqual([
      'warning:NEW_PRICE_ITEM',
    ])
    expect(codes([{ action: 'remove', logicalKey: KEY, reason: '판매 종료' }])).toEqual([
      'warning:PRICE_REMOVED',
    ])
  })

  it('근거가 있는 0원 가격은 경고로 확인하고, 차단하지 않는다', () => {
    // Act
    const result = validate([upsert({ rate: '0' })], { base: [base({ rate: '0.5' })] })

    // Assert
    expect(result.issues.map((issue) => issue.code)).toEqual(['ZERO_PRICE', 'PRICE_JUMP'])
    expect(result.issues.every((issue) => issue.severity === 'warning')).toBe(true)
  })

  it('내용이 같은 변경은 변경 없음으로 세고, 변경이 하나도 없으면 발행을 막는다', () => {
    // Act
    const same = validate([upsert({ evidenceIds: base().evidenceIds })])

    // Assert
    expect(same.counts).toEqual({ added: 0, changed: 0, removed: 0, unchanged: 1 })
    expect(same.issues.map((issue) => `${issue.severity}:${issue.code}`)).toEqual([
      'blocking:NO_CHANGES',
    ])
    expect(codes([])).toEqual(['blocking:NO_CHANGES'])
  })

  it('같은 논리 키를 두 번 바꾸거나, 다른 키로 같은 조건의 가격을 추가하면 차단한다', () => {
    // Act and Assert
    expect(codes([upsert({ rate: '2.1' }), upsert({ rate: '2.2' })])).toContain(
      'blocking:CHANGE_DUPLICATE',
    )
    expect(codes([upsert({ rate: '2.1' }, 'other-key')])).toContain('blocking:CONDITION_DUPLICATE')
    expect(
      codes([
        { action: 'remove', logicalKey: KEY, reason: '키 변경' },
        upsert({ rate: '2.1' }, 'other-key'),
      ]),
    ).not.toContain('blocking:CONDITION_DUPLICATE')
    expect(codes([upsert({ rate: '2.1', conditions: { batch: true } }, 'batch-key')])).toEqual([
      'warning:NEW_PRICE_ITEM',
    ])
  })

  it('단위·통화·과금 항목이 기존 항목과 다르면 경고 확인으로 우회할 수 없게 차단한다', () => {
    // Act and Assert
    expect(codes([upsert({ currency: 'EUR' })])).toContain('blocking:UNIT_CHANGED')
    expect(codes([upsert({ unitQuantity: '1000', rate: '0.002' })])).toContain(
      'blocking:UNIT_CHANGED',
    )
    expect(codes([upsert({ dimension: 'output_token' })])).toContain('blocking:UNIT_CHANGED')
  })

  it('목록에 없는 모델, 근거 누락, 잘못된 가격 값은 차단한다', () => {
    // Act and Assert
    expect(codes([upsert({ modelId: 'unknown-model' })])).toContain('blocking:MODEL_UNKNOWN')
    expect(codes([upsert({ evidenceIds: [] })])).toContain('blocking:EVIDENCE_MISSING')
    expect(codes([upsert({ rate: '-1' })])).toContain('blocking:PRICE_INVALID')
    expect(codes([upsert({ conditions: { billingPeriod: 'week' as never } })])).toContain(
      'blocking:PRICE_INVALID',
    )
  })

  it('GPU 임대·구매 가격의 하드웨어 ID는 모델 목록으로 확인하지 않는다(2D 7-3)', () => {
    // Arrange
    const gpu = (dimension: PriceRevision['dimension'], key: string) =>
      upsert({ modelId: 'h100', dimension, conditions: { gpusPerUnit: 8 } }, key)

    // Act
    const result = codes([
      gpu('gpu_hour', 'aws_ec2:h100:gpu_hour'),
      gpu('gpu_month', 'aws_ec2:h100:gpu_month'),
      gpu('purchase', 'aws_ec2:h100:purchase'),
    ])

    // Assert
    expect(result).not.toContain('blocking:MODEL_UNKNOWN')
  })

  it('적용일이 지난 가격은 차단하고, 미래 적용일과 미확인 적용일은 경고한다', () => {
    // Act and Assert
    expect(
      codes([upsert({ effectiveFrom: '2026-09-01', effectiveUntil: '2026-09-30' })]),
    ).toContain('blocking:PRICE_EXPIRED')
    expect(codes([upsert({ rate: '2.1', effectiveFrom: '2026-10-01' })])).toEqual([
      'warning:FUTURE_EFFECTIVE_DATE',
    ])
    expect(
      codes([upsert({ rate: '2.1', effectiveFrom: null, effectiveDateStatus: 'unknown' })]),
    ).toEqual(['warning:EFFECTIVE_DATE_UNKNOWN'])
    expect(
      codes([upsert({ effectiveFrom: '2026-10-02', effectiveUntil: '2026-10-01' })]),
    ).toContain('blocking:PRICE_INVALID')
  })

  it('없는 항목의 삭제와 1,000개를 넘는 변경은 차단한다', () => {
    // Act and Assert
    expect(codes([{ action: 'remove', logicalKey: 'missing', reason: '삭제' }])).toEqual([
      'blocking:REMOVE_TARGET_MISSING',
    ])
    const many = Array.from({ length: 1_001 }, (_, index) =>
      upsert({ rate: String(index + 3) }, `key-${index}`),
    )
    expect(codes(many, { base: [] })).toContain('blocking:TOO_MANY_CHANGES')
  })
})

describe('가격 변경 적용', () => {
  it('삭제한 항목을 빼고, 바꾼 항목은 새 값으로, 나머지 기존 항목은 그대로 둔다', () => {
    // Arrange
    const other = base({ id: 'base-output', logicalKey: 'output', dimension: 'output_token' })

    // Act
    const result = applyPriceChanges(
      [base(), other],
      [
        upsert({ rate: '3' }),
        { action: 'remove', logicalKey: 'output', reason: '판매 종료' },
        upsert({ dimension: 'cache_read' }, 'cache'),
      ],
    )

    // Assert
    expect(result.map((item) => [item.logicalKey, item.kind, item.value.rate])).toEqual([
      [KEY, 'changed', '3'],
      ['cache', 'added', '2'],
    ])
  })
})
