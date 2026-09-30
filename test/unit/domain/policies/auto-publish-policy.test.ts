import { describe, expect, it } from 'vitest'
import {
  AUTO_ACKNOWLEDGED_WARNINGS,
  decideAutoPublish,
  type AutoPublishCheck,
} from '@/domain/policies/auto-publish-policy'

const check = (overrides: Partial<AutoPublishCheck> = {}): AutoPublishCheck => ({
  scopeKind: 'public',
  blockingCount: 0,
  classification: { automatic: true },
  everyChangeFromCandidate: true,
  sources: [{ enabled: true, autoPublish: true }],
  warningCodes: [],
  ...overrides,
})

describe('자동 발행 정책', () => {
  it('공개 범위이고, 모든 변경이 자동 발행을 허용한 출처의 A 변경이면 발행한다', () => {
    expect(decideAutoPublish(check())).toEqual({ allowed: true })
  })

  it.each([
    ['ORGANIZATION_SCOPE', { scopeKind: 'organization' as const }],
    ['BLOCKING_ISSUES', { blockingCount: 1 }],
    ['NOT_CLASSIFIED', { classification: null }],
    ['SOURCE_NOT_ALLOWED', { sources: [{ enabled: true, autoPublish: false }] }],
    ['SOURCE_NOT_ALLOWED', { sources: [] }],
    [
      'SOURCE_NOT_ALLOWED',
      {
        sources: [
          { enabled: true, autoPublish: true },
          { enabled: false, autoPublish: true },
        ],
      },
    ],
    ['MANUAL_CHANGE', { everyChangeFromCandidate: false }],
    ['NOT_ALL_GRADE_A', { classification: { automatic: false } }],
    ['WARNING_REQUIRES_REVIEW', { warningCodes: ['FUTURE_EFFECTIVE_DATE'] }],
  ] as const)('%s이면 발행하지 않는다', (reason, overrides) => {
    expect(decideAutoPublish(check(overrides))).toEqual({ allowed: false, reason })
  })

  it('조직 범위는 다른 조건이 모두 충족되어도 발행하지 않는다', () => {
    expect(decideAutoPublish(check({ scopeKind: 'organization' }))).toMatchObject({
      reason: 'ORGANIZATION_SCOPE',
    })
  })

  it('대표 시나리오 영향 미반영 경고만 시스템 승인이 확인할 수 있다', () => {
    expect(AUTO_ACKNOWLEDGED_WARNINGS).toEqual(['IMPACT_INCOMPLETE'])
    expect(decideAutoPublish(check({ warningCodes: ['IMPACT_INCOMPLETE'] }))).toEqual({
      allowed: true,
    })
  })
})
