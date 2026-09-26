import { describe, expect, it } from 'vitest'
import { judgeDominance, type DominanceCandidate } from '@/domain/services/dominance'
import { calculatedCost, notApplicableCost, unknownCost } from '@/domain/value-objects/cost-value'
import { usd } from '../../../support/values'

const candidate = (
  optionId: string,
  qualityTier: DominanceCandidate['qualityTier'],
  amount?: string,
): DominanceCandidate => ({
  optionId,
  qualityTier,
  cost:
    amount === undefined
      ? unknownCost('MISSING_PRICE', ['pricePerGpu'])
      : calculatedCost(usd(amount)),
})

const byId = (judgments: ReturnType<typeof judgeDominance>) =>
  Object.fromEntries(judgments.map((judgment) => [judgment.optionId, judgment]))

const RESPONSE_SPEED = 'RESPONSE_SPEED_UNCONFIRMED'
const SEAT_USAGE_LIMIT = 'SEAT_USAGE_LIMIT'

const unconfirmed = (
  candidate: DominanceCandidate,
  codes: readonly string[] = [RESPONSE_SPEED],
): DominanceCandidate => ({ ...candidate, unconfirmed: codes })

describe('judgeDominance 확인 필요 조건', () => {
  it('확인 필요 조건이 있는 대안은 모든 조건을 확인한 대안보다 비용이 낮아도 우위로 판정하지 않는다', () => {
    // Act
    const result = byId(
      judgeDominance(
        [unconfirmed(candidate('api', 'balanced', '100')), candidate('gpu', 'balanced', '300')],
        new Set(),
      ),
    )

    // Assert
    expect(result['gpu']?.dominatedBy).toBeUndefined()
    expect(result['gpu']?.shown).toBe(true)
  })

  it('모든 조건을 확인한 대안은 확인 필요 조건이 있는 대안보다 우위일 수 있다', () => {
    // Act
    const result = byId(
      judgeDominance(
        [candidate('gpu', 'balanced', '100'), unconfirmed(candidate('api', 'balanced', '300'))],
        new Set(),
      ),
    )

    // Assert
    expect(result['api']?.dominatedBy).toBe('gpu')
  })

  it('확인 필요 조건이 같은 대안끼리는 비용과 품질 등급으로 판정한다', () => {
    // Act
    const result = byId(
      judgeDominance(
        [
          unconfirmed(candidate('cheap', 'balanced', '100')),
          unconfirmed(candidate('costly', 'balanced', '300')),
        ],
        new Set(),
      ),
    )

    // Assert
    expect(result['costly']?.dominatedBy).toBe('cheap')
  })

  it('상대의 확인 필요 조건이 자신의 확인 필요 조건에 모두 포함될 때만 상대가 우위일 수 있다', () => {
    // Arrange: 좌석형 칸은 응답 속도와 사용량 한도를, API 칸은 응답 속도만 확인하지 못했다.
    const seat = unconfirmed(candidate('seat', 'flagship', '100'), [
      RESPONSE_SPEED,
      SEAT_USAGE_LIMIT,
    ])
    const api = unconfirmed(candidate('api', 'balanced', '300'), [RESPONSE_SPEED])
    const cheapApi = unconfirmed(candidate('cheap-api', 'flagship', '50'), [RESPONSE_SPEED])

    // Act
    const seatCheaper = byId(judgeDominance([seat, api], new Set()))
    const apiCheaper = byId(judgeDominance([seat, cheapApi], new Set()))

    // Assert
    expect(seatCheaper['api']?.dominatedBy).toBeUndefined()
    expect(apiCheaper['seat']?.dominatedBy).toBe('cheap-api')
  })

  it('확인 필요 조건의 종류가 서로 다르면 서로 우위로 판정하지 않는다', () => {
    // Act
    const result = byId(
      judgeDominance(
        [
          unconfirmed(candidate('seat', 'flagship', '100'), [SEAT_USAGE_LIMIT]),
          unconfirmed(candidate('api', 'balanced', '300'), [RESPONSE_SPEED]),
        ],
        new Set(),
      ),
    )

    // Assert
    expect(result['api']?.dominatedBy).toBeUndefined()
    expect(result['seat']?.dominatedBy).toBeUndefined()
  })
})

describe('judgeDominance', () => {
  it('비용이 같거나 낮고 품질 등급이 같거나 높은 다른 대안이 있으면 우위를 잃는다', () => {
    // Act
    const result = byId(
      judgeDominance(
        [
          candidate('closed-basic', 'basic', '1990'),
          candidate('open-basic', 'basic', '94'),
          candidate('open-balanced', 'balanced', '94'),
          candidate('open-flagship', 'flagship', '2340'),
        ],
        new Set(),
      ),
    )

    // Assert
    expect(result['closed-basic']?.dominatedBy).toBe('open-basic')
    expect(result['open-basic']?.dominatedBy).toBe('open-balanced')
    expect(result['open-balanced']?.dominatedBy).toBeUndefined()
    expect(result['open-flagship']?.dominatedBy).toBeUndefined()
    expect(result['closed-basic']?.shown).toBe(false)
    expect(result['open-flagship']?.shown).toBe(true)
  })

  it('비용과 품질 등급이 모두 같은 대안은 서로 우위를 빼앗지 않는다', () => {
    // Act
    const result = byId(
      judgeDominance(
        [candidate('first', 'balanced', '500'), candidate('second', 'balanced', '500')],
        new Set(),
      ),
    )

    // Assert
    expect(result['first']?.dominatedBy).toBeUndefined()
    expect(result['second']?.dominatedBy).toBeUndefined()
  })

  it('우위인 대안이 여럿이면 비용이 가장 낮은 대안을 사유로 기록한다', () => {
    // Act
    const result = byId(
      judgeDominance(
        [
          candidate('expensive', 'basic', '900'),
          candidate('middle', 'balanced', '600'),
          candidate('cheapest', 'basic', '100'),
        ],
        new Set(),
      ),
    )

    // Assert
    expect(result['expensive']?.dominatedBy).toBe('cheapest')
  })

  it('미산정이나 적용 불가 대안은 판정에서 제외하고 표시는 유지한다', () => {
    // Act
    const result = byId(
      judgeDominance(
        [
          candidate('unknown', 'basic'),
          {
            optionId: 'not-applicable',
            qualityTier: 'basic',
            cost: notApplicableCost('NO_DEMAND'),
          },
          candidate('priced', 'basic', '1000'),
        ],
        new Set(),
      ),
    )

    // Assert
    expect(result['unknown']).toEqual({ optionId: 'unknown', shown: true })
    expect(result['not-applicable']).toEqual({ optionId: 'not-applicable', shown: true })
    expect(result['priced']).toEqual({ optionId: 'priced', shown: true })
  })

  it('선택 대안과 기준안 대안은 우위를 잃어도 표시한다', () => {
    // Act
    const result = byId(
      judgeDominance(
        [
          candidate('selected', 'basic', '700'),
          candidate('baseline', 'basic', '800'),
          candidate('other', 'basic', '900'),
          candidate('best', 'basic', '100'),
        ],
        new Set(['selected', 'baseline']),
      ),
    )

    // Assert
    expect(result['selected']).toEqual({ optionId: 'selected', dominatedBy: 'best', shown: true })
    expect(result['baseline']).toEqual({ optionId: 'baseline', dominatedBy: 'best', shown: true })
    expect(result['other']).toEqual({ optionId: 'other', dominatedBy: 'best', shown: false })
  })

  it('판정 결과는 입력 순서를 따른다', () => {
    // Act
    const result = judgeDominance(
      [candidate('b', 'basic', '2'), candidate('a', 'basic', '1')],
      new Set(),
    )

    // Assert
    expect(result.map((judgment) => judgment.optionId)).toEqual(['b', 'a'])
  })
})
