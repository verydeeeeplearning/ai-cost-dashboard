import { UnknownQualityTierError } from '@/domain/errors/domain-error'
import type { Comparison } from './comparison'

/** 품질 등급을 낮은 등급부터 나열한다. 배열 순서가 등급 순서다. */
export const QUALITY_TIERS = Object.freeze(['basic', 'balanced', 'flagship'] as const)

export type QualityTier = (typeof QUALITY_TIERS)[number]

export function isQualityTier(value: string): value is QualityTier {
  return (QUALITY_TIERS as readonly string[]).includes(value)
}

export function parseQualityTier(value: string): QualityTier {
  if (!isQualityTier(value)) {
    throw new UnknownQualityTierError(value)
  }
  return value
}

export function compareQualityTiers(left: QualityTier, right: QualityTier): Comparison {
  const difference = QUALITY_TIERS.indexOf(left) - QUALITY_TIERS.indexOf(right)
  if (difference === 0) {
    return 0
  }
  return difference < 0 ? -1 : 1
}

/** 제공 등급이 요구 등급 이상이면 요구 조건을 충족한다. */
export function meetsQualityTier(offered: QualityTier, required: QualityTier): boolean {
  return compareQualityTiers(offered, required) >= 0
}
