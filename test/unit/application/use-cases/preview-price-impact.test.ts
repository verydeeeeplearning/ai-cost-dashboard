import { describe, expect, it } from 'vitest'
import type { CostValueDto } from '@/application/dtos/common'
import type { DecisionSummaryDto } from '@/application/dtos/decision-summary'
import { valueOrThrow } from '@/application/errors'
import type { ScopedRelease } from '@/application/reference-data/reference-release'
import { conclusionKey, PreviewPriceImpact } from '@/application/use-cases/preview-price-impact'
import { Decimal } from '@/domain/value-objects/decimal'
import {
  FakeHasher,
  FakeReferenceDataRepository,
  syntheticRelease,
  syntheticScenario,
} from '../../../support/application'

const base = syntheticRelease()
const priced = (releaseId: string, factor: string, optionId = 'api-basic') =>
  syntheticRelease({
    releaseId,
    options: base.options.map((option) =>
      option.id === optionId && option.kind === 'api'
        ? {
            ...option,
            pricing: {
              ...option.pricing,
              inputPerMillion: option.pricing.inputPerMillion?.times(Decimal.parse(factor)),
              outputPerMillion: option.pricing.outputPerMillion?.times(Decimal.parse(factor)),
            },
          }
        : option,
    ),
  })
/** 선택 조합의 api-basic 단가를 2배로 올린 버전이다. */
const doubled = priced('release-doubled', '2')
/**
 * 기준안에만 있는 api-balanced 단가를 1000배로 올린 버전이다. 기준안이 선택 조합보다 비싸지고, api-balanced를 쓰던
 * 권장 조합도 바뀐다.
 */
const extreme = priced('release-extreme', '1000', 'api-balanced')
/** 내용은 같고 ID만 다른 버전이다. */
const same = syntheticRelease({ releaseId: 'release-same' })
/** 기준안의 api-balanced를 제공하지 않는 버전이다. */
const discontinued = syntheticRelease({
  releaseId: 'release-discontinued',
  options: base.options.filter((option) => option.id !== 'api-balanced'),
})

function preview(target: ScopedRelease) {
  return new PreviewPriceImpact({
    referenceData: new FakeReferenceDataRepository(base, target),
    hasher: new FakeHasher(),
  }).execute(syntheticScenario(), target.releaseId)
}

describe('가격 변경의 결론 영향(2D 6-3)', () => {
  it('선택 조합에 영향을 주는 가격 변경 건수와 변경 전후 누적 비용을 반환한다', async () => {
    // Act
    const impact = valueOrThrow(await preview(doubled))

    // Assert
    expect(impact.targetReleaseId).toBe('release-doubled')
    expect(impact.changedOptionIds).toEqual(['api-basic'])
    expect(impact.discontinuedOptionIds).toEqual([])
    expect(impact.comparable).toBe(true)
    expect(impact.before.status).toBe('calculated')
    expect(impact.after?.status).toBe('calculated')
    expect(impact.after).not.toEqual(impact.before)
  })

  it('기준안 대비 방향이나 권장 조합이 바뀌면 결론 변경으로 표시한다', async () => {
    // Act
    const impact = valueOrThrow(await preview(extreme))

    // Assert
    expect(impact.changedOptionIds).toEqual(['api-balanced'])
    expect(impact.conclusionChanged).toBe(true)
  })

  it('선택 조합과 기준안이 함께 쓰는 대안의 단가만 오르면 금액은 바뀌어도 결론은 같다', async () => {
    // Act
    const impact = valueOrThrow(await preview(priced('release-shared', '1000')))

    // Assert
    expect(impact.after).not.toEqual(impact.before)
    expect(impact.conclusionChanged).toBe(false)
  })

  it('가격이 같으면 변경 건수가 0이고, 누적 비용과 결론이 같다', async () => {
    // Act
    const impact = valueOrThrow(await preview(same))

    // Assert
    expect(impact.changedOptionIds).toEqual([])
    expect(impact.after).toEqual(impact.before)
    expect(impact.conclusionChanged).toBe(false)
  })

  it('사용 중인 대안이 새 버전에 없으면 입력을 다시 만들어야 하므로 비교하지 않는다', async () => {
    // Act
    const impact = valueOrThrow(await preview(discontinued))

    // Assert
    expect(impact.discontinuedOptionIds).toEqual(['api-balanced'])
    expect(impact).toMatchObject({ comparable: false, after: null, conclusionChanged: null })
  })

  it('결론 키는 기준안 대비 방향(낮음·같음·높음·비교 불가)과 제시 조합, 권장 조합이 다를 때만 달라진다', () => {
    // Arrange
    const summary = (
      difference: CostValueDto,
      selection: readonly { workloadId: string; optionId: string }[] | null,
      mix: string | null,
    ) =>
      ({
        statements: [
          {
            questionType: 'savings',
            status: 'decided',
            ...(selection === null ? {} : { recommendation: { selection } }),
          },
        ],
        savings: { difference },
        ...(mix === null ? {} : { recommendedMix: { selection: [{ optionId: mix }] } }),
      }) as unknown as DecisionSummaryDto
    const money = (amount: string): CostValueDto => ({
      status: 'calculated',
      value: { amount, currency: 'USD' },
    })
    const unknown: CostValueDto = { status: 'unknown', reasonCode: 'X', missingFields: [] }
    const pick = [{ workloadId: 'w1', optionId: 'api-basic' }]

    // Act
    const keys = [
      conclusionKey(summary(money('-5'), pick, 'api-basic')),
      conclusionKey(summary(money('-9'), pick, 'api-basic')),
      conclusionKey(summary(money('0'), pick, 'api-basic')),
      conclusionKey(summary(money('3'), pick, 'api-basic')),
      conclusionKey(summary(unknown, pick, 'api-basic')),
      conclusionKey(summary(money('-5'), null, 'api-basic')),
      conclusionKey(summary(money('-5'), pick, null)),
    ]

    // Assert
    expect(keys[0]).toBe(keys[1])
    expect(new Set(keys).size).toBe(6)
  })

  it('없는 버전은 RELEASE_NOT_FOUND로 거부한다', async () => {
    // Act
    const result = await new PreviewPriceImpact({
      referenceData: new FakeReferenceDataRepository(base),
      hasher: new FakeHasher(),
    }).execute(syntheticScenario(), 'missing-release')

    // Assert
    expect(result).toMatchObject({ ok: false, error: { code: 'RELEASE_NOT_FOUND' } })
  })
})
