import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseEvidenceRef,
  assertEnterpriseMoney,
  assertEnterprisePeriod,
  assertEnterpriseQuantity,
  assertEnterpriseScope,
  assertSameEnterpriseQuantityBasis,
  assertSameEnterpriseScope,
  parseEnterpriseDecimal,
  type EnterpriseEvidenceRef,
  type EnterprisePeriod,
  type EnterpriseQuantity,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  calculatedCost,
  notApplicableCost,
  sumCosts,
  unknownCost,
} from '@/domain/value-objects/cost-value'
import { Money } from '@/domain/value-objects/money'

const organizationId = '11111111-1111-4111-8111-111111111111'
const revisionId = '22222222-2222-4222-8222-222222222222'
const applicabilityRevisionId = '33333333-3333-4333-8333-333333333333'
const scope: EnterpriseScope = { organizationId, dataMode: 'customer' }
const period: EnterprisePeriod = {
  start: '2026-09-01T00:00:00+09:00',
  end: '2026-10-01T00:00:00+09:00',
  timeZone: 'Asia/Seoul',
}
const quantity: EnterpriseQuantity = {
  value: '0',
  unit: 'request',
  period,
  populationId: 'sample-1',
}

describe('전사 공통 문맥', () => {
  it('많은 유효 시간대를 확인한 뒤에도 잘못된 날짜·기간·시간대를 거부한다', () => {
    for (const zone of Intl.supportedValuesOf('timeZone').slice(0, 135))
      expect(() => assertEnterprisePeriod({ ...period, timeZone: zone })).not.toThrow()
    expect(() => assertEnterprisePeriod(period)).not.toThrow()
    for (let attempt = 0; attempt < 2; attempt += 1) {
      expect(() => assertEnterprisePeriod({ ...period, start: '2026-02-30T00:00:00Z' })).toThrow(
        InvalidInputError,
      )
      expect(() => assertEnterprisePeriod({ ...period, end: period.start })).toThrow(
        InvalidInputError,
      )
      expect(() => assertEnterprisePeriod({ ...period, timeZone: 'Mars/Phobos' })).toThrow(
        InvalidInputError,
      )
    }
  })
  it('같은 조직과 자료 모드를 허용한다', () => {
    expect(() => assertEnterpriseScope(scope)).not.toThrow()
    expect(() => assertSameEnterpriseScope(scope, { ...scope })).not.toThrow()
  })

  it.each(['', 'organization-1', '00000000-0000-0000-0000-000000000000'])(
    '잘못된 조직 UUID를 거부한다: %s',
    (id) => {
      expect(() => assertEnterpriseScope({ ...scope, organizationId: id })).toThrow(
        InvalidInputError,
      )
    },
  )

  it('다른 조직과 demo 내부 참조를 거부한다', () => {
    expect(() =>
      assertSameEnterpriseScope(scope, { ...scope, organizationId: revisionId }),
    ).toThrow(InvalidInputError)
    expect(() => assertSameEnterpriseScope(scope, { ...scope, dataMode: 'demo' })).toThrow(
      InvalidInputError,
    )
    expect(() => assertEnterpriseScope({ ...scope, dataMode: 'actual' as 'customer' })).toThrow(
      InvalidInputError,
    )
  })

  it('유효한 윤년 날짜와 명시적 시간대를 허용한다', () => {
    expect(() => assertEnterprisePeriod(period)).not.toThrow()
    expect(() => assertEnterprisePeriod({ ...period, start: '2024-02-29T23:59:59Z' })).not.toThrow()
  })

  it.each([
    { start: '2026-02-29T00:00:00Z' },
    { start: '2026-02-30T00:00:00Z' },
    { start: '2026-09-31T00:00:00Z' },
    { start: '2026-13-01T00:00:00Z' },
    { start: '2026-09-01' },
    { start: '2026-09-01T00:00:00' },
    { start: '2026-09-01T24:00:00Z' },
    { start: '2026-09-01T00:00:00+24:00' },
    { start: 'NaN' },
    { end: period.start },
    { end: '2026-08-31T15:00:00Z' },
    { timeZone: 'Asia/Invalid' },
    { timeZone: '+09:00' },
  ])('자동 보정되는 날짜와 잘못된 기간을 거부한다: %j', (change) => {
    expect(() => assertEnterprisePeriod({ ...period, ...change })).toThrow(InvalidInputError)
  })

  it('Decimal의 길이 40자 경계와 12자리 소수를 보존한다', () => {
    expect(parseEnterpriseDecimal('1'.repeat(40)).toString()).toBe('1'.repeat(40))
    expect(parseEnterpriseDecimal('1.123456789012').toString()).toBe('1.123456789012')
    expect(() => parseEnterpriseDecimal('1'.repeat(41))).toThrow(InvalidInputError)
  })

  it.each(['NaN', 'Infinity', '1e3', '1.1234567890123', '', ' 1', '+1'])(
    '숫자 형식이 다른 입력을 거부한다: %s',
    (value) => {
      expect(() => parseEnterpriseDecimal(value)).toThrow(InvalidInputError)
    },
  )

  it('수량 0은 허용하고 음수·잘못된 단위·빈 모집단을 거부한다', () => {
    expect(() => assertEnterpriseQuantity(quantity)).not.toThrow()
    expect(() => assertEnterpriseQuantity({ ...quantity, value: '-1' })).toThrow(InvalidInputError)
    expect(() => assertEnterpriseQuantity({ ...quantity, unit: 'success' as 'request' })).toThrow(
      InvalidInputError,
    )
    expect(() => assertEnterpriseQuantity({ ...quantity, populationId: '' })).toThrow(
      InvalidInputError,
    )
  })

  it('수량의 단위·기간·모집단을 자동으로 합치지 않는다', () => {
    expect(() =>
      assertSameEnterpriseQuantityBasis(quantity, { ...quantity, value: '2' }),
    ).not.toThrow()
    expect(() =>
      assertSameEnterpriseQuantityBasis(quantity, { ...quantity, unit: 'token' }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertSameEnterpriseQuantityBasis(quantity, {
        ...quantity,
        period: { ...period, end: '2026-11-01T00:00:00+09:00' },
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertSameEnterpriseQuantityBasis(quantity, { ...quantity, populationId: 'sample-2' }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertSameEnterpriseQuantityBasis(
        { ...quantity, unit: 'person_minute', value: '60' },
        { ...quantity, unit: 'person_hour', value: '1' },
      ),
    ).toThrow(InvalidInputError)
  })

  it('통화와 인식 기준이 있는 금액만 허용한다', () => {
    expect(
      assertEnterpriseMoney({
        amount: '-10.50',
        currency: 'USD',
        recognitionBasis: 'cash',
      }).amount.toString(),
    ).toBe('-10.5')
    expect(() =>
      assertEnterpriseMoney({ amount: '0', currency: '', recognitionBasis: 'cash' }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseMoney({ amount: '0', currency: 'USD', recognitionBasis: 'other' as 'cash' }),
    ).toThrow(InvalidInputError)
  })

  it('공개 근거의 고정 text 개정과 조직 근거의 UUID를 구분한다', () => {
    const publicRef: EnterpriseEvidenceRef = {
      scope: 'public',
      dataType: 'official_price',
      revisionId: 'price-2026-10-v1',
      applicabilityRevisionId: 'applicability-v1',
    }
    const organizationRef: EnterpriseEvidenceRef = {
      scope: 'organization',
      ...scope,
      dataType: 'organization_invoice',
      revisionId,
      applicabilityRevisionId,
    }
    expect(() => assertEnterpriseEvidenceRef(publicRef, scope)).not.toThrow()
    expect(() => assertEnterpriseEvidenceRef(organizationRef, scope)).not.toThrow()
    expect(() =>
      assertEnterpriseEvidenceRef({ ...organizationRef, dataMode: 'demo' }, scope),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseEvidenceRef({ ...organizationRef, organizationId: revisionId }, scope),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseEvidenceRef({ ...organizationRef, revisionId: 'invoice-v1' }, scope),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseEvidenceRef({ ...publicRef, revisionId: 'latest' }, scope),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseEvidenceRef({ ...publicRef, applicabilityRevisionId: '' }, scope),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseEvidenceRef({ ...publicRef, revisionId: 'price v1' }, scope),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseEvidenceRef({ ...publicRef, revisionId: 'p'.repeat(201) }, scope),
    ).toThrow(InvalidInputError)
  })

  it('미확인 비용의 부분합·실제 0·적용 불가를 기존 CostValue로 보존한다', () => {
    const zero = calculatedCost(Money.zero('USD'))
    const partial = unknownCost(
      'MISSING_PRICE',
      ['price'],
      Money.of(parseEnterpriseDecimal('5'), 'USD'),
    )
    expect(JSON.parse(JSON.stringify(sumCosts([zero, partial])))).toEqual({
      status: 'unknown',
      reasonCode: 'MISSING_PRICE',
      missingFields: ['price'],
      knownPartial: { amount: '5', currency: 'USD' },
    })
    expect(zero.status).toBe('calculated')
    expect(notApplicableCost('NO_COMPONENT').status).toBe('not_applicable')
  })
})
