import { describe, expect, it } from 'vitest'
import { UnknownQualityTierError } from '@/domain/errors/domain-error'
import {
  QUALITY_TIERS,
  compareQualityTiers,
  isQualityTier,
  meetsQualityTier,
  parseQualityTier,
  type QualityTier,
} from '@/domain/value-objects/quality-tier'

describe('QualityTier', () => {
  it('등급 순서는 basic, balanced, flagship이다', () => {
    expect(QUALITY_TIERS).toEqual(['basic', 'balanced', 'flagship'])
    expect(compareQualityTiers('basic', 'balanced')).toBe(-1)
    expect(compareQualityTiers('balanced', 'flagship')).toBe(-1)
    expect(compareQualityTiers('flagship', 'basic')).toBe(1)
    expect(compareQualityTiers('balanced', 'balanced')).toBe(0)
  })

  it.each<[QualityTier, QualityTier, boolean]>([
    ['flagship', 'flagship', true],
    ['flagship', 'balanced', true],
    ['balanced', 'basic', true],
    ['balanced', 'flagship', false],
    ['basic', 'balanced', false],
  ])('제공 등급 %s, 요구 등급 %s의 충족 여부는 %s다', (offered, required, expected) => {
    expect(meetsQualityTier(offered, required)).toBe(expected)
  })

  it('정의된 등급 문자열을 해석한다', () => {
    expect(parseQualityTier('balanced')).toBe('balanced')
  })

  it.each(['premium', 'Basic', 'FLAGSHIP', ''])('알 수 없는 등급 %j를 거부한다', (value) => {
    expect(() => parseQualityTier(value)).toThrow(UnknownQualityTierError)
  })

  it('isQualityTier는 정의된 등급만 참으로 판단한다', () => {
    expect(isQualityTier('basic')).toBe(true)
    expect(isQualityTier('Balanced')).toBe(false)
  })
})
