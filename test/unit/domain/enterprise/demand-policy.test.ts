import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { applyDemandPolicy, type DemandPolicy } from '@/domain/enterprise/demand-policy'

const period = { start: '2026-09-01T00:00:00Z', end: '2026-10-01T00:00:00Z', timeZone: 'UTC' }
const scope = {
  organizationId: '11111111-1111-4111-8111-111111111111',
  dataMode: 'customer' as const,
}
const policy: DemandPolicy = {
  scope,
  period,
  populationId: 'inquiries',
  unit: 'item',
  limit: '15000',
  overflowDisposition: 'rejected',
  alternativeQuality: null,
}
const requested = { value: '20000', unit: 'item' as const, period, populationId: 'inquiries' }

describe('수요 한도와 초과 처리', () => {
  it.each(['rejected', 'queued', 'alternative'] as const)(
    '초과 %s 수량까지 원래 수요를 보존한다',
    (overflowDisposition) => {
      const result = applyDemandPolicy(scope, requested, {
        ...policy,
        overflowDisposition,
        alternativeQuality: overflowDisposition === 'alternative' ? 'unknown' : null,
      })
      expect(result.served.toString()).toBe('15000')
      expect(result[overflowDisposition].toString()).toBe('5000')
      expect(
        result.served.plus(result.rejected).plus(result.queued).plus(result.alternative).toString(),
      ).toBe('20000')
      if (overflowDisposition === 'alternative') expect(result.qualityImpact).toBe('unknown')
    },
  )

  it('한도 0은 전량 거부로 기록한다', () => {
    expect(applyDemandPolicy(scope, requested, { ...policy, limit: '0' }).rejected.toString()).toBe(
      '20000',
    )
  })

  it('정책과 수요의 범위·단위·모집단 및 대체 품질 누락을 거부한다', () => {
    expect(() => applyDemandPolicy(scope, { ...requested, populationId: 'other' }, policy)).toThrow(
      InvalidInputError,
    )
    expect(() => applyDemandPolicy(scope, { ...requested, unit: 'request' }, policy)).toThrow(
      InvalidInputError,
    )
    expect(() =>
      applyDemandPolicy(scope, requested, { ...policy, scope: { ...scope, dataMode: 'demo' } }),
    ).toThrow(InvalidInputError)
    expect(() =>
      applyDemandPolicy(scope, requested, { ...policy, overflowDisposition: 'alternative' }),
    ).toThrow(InvalidInputError)
    expect(() => applyDemandPolicy(scope, requested, { ...policy, limit: '-1' })).toThrow(
      InvalidInputError,
    )
  })
})
