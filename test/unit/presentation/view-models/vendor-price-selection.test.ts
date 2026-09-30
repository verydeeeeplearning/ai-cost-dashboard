import { describe, expect, it } from 'vitest'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  vendorPriceSelectionsOf,
  withoutVendorPriceSelections,
  withVendorPriceSelections,
} from '@/presentation/view-models/vendor-price-selection'
import { syntheticScenario } from '../../../support/application'

const GROQ = { optionId: 'api-basic', priceRevisionId: 'groq-input' }

describe('공급업체 가격 선택의 입력 편집(2D 7-5, Test 7.15)', () => {
  it('참조 선택이 없는 입력은 공개 전용 형식 5를 만들고, 평가일은 오늘이며, 선택을 저장한다', () => {
    // Act
    const edited = withVendorPriceSelections(syntheticScenario(), [GROQ], '2026-10-01')

    // Assert
    expect(edited.schemaVersion).toBe(5)
    expect(edited.references).toEqual({
      publicReleaseId: 'synthetic-release',
      contractReleaseId: null,
      contractPolicy: 'public_only',
      valuationDate: '2026-10-01',
      exchangeRateRevisionId: null,
      throughputSelections: [],
      vendorPriceSelections: [GROQ],
    })
    expect(vendorPriceSelectionsOf(edited)).toEqual([GROQ])
  })

  it('같은 대안의 선택은 바꾸고, 다른 대안의 선택과 다른 참조 선택은 유지한다', () => {
    // Arrange
    const base: ScenarioInput = withVendorPriceSelections(
      syntheticScenario(),
      [
        { optionId: 'api-flagship', priceRevisionId: 'flagship-input' },
        { optionId: 'api-basic', priceRevisionId: 'openai-input' },
      ],
      '2026-09-28',
    )

    // Act
    const edited = withVendorPriceSelections(base, [GROQ], '2026-10-01')

    // Assert
    expect(edited.references?.valuationDate).toBe('2026-09-28')
    expect(vendorPriceSelectionsOf(edited)).toEqual([
      { optionId: 'api-flagship', priceRevisionId: 'flagship-input' },
      GROQ,
    ])
  })

  it('선택을 해제하면 해당 대안만 지우고, 남은 선택이 없으면 항목을 지워 기존 입력과 같은 계산 키를 만든다', () => {
    // Arrange
    const base = withVendorPriceSelections(
      syntheticScenario(),
      [GROQ, { optionId: 'api-flagship', priceRevisionId: 'flagship-input' }],
      '2026-10-01',
    )

    // Act
    const partial = withoutVendorPriceSelections(base, ['api-basic'])
    const cleared = withoutVendorPriceSelections(partial, ['api-flagship'])

    // Assert
    expect(vendorPriceSelectionsOf(partial)).toEqual([
      { optionId: 'api-flagship', priceRevisionId: 'flagship-input' },
    ])
    expect(cleared.references).not.toHaveProperty('vendorPriceSelections')
    expect(vendorPriceSelectionsOf(syntheticScenario())).toEqual([])
    expect(withoutVendorPriceSelections(syntheticScenario(), ['api-basic'])).toEqual(
      syntheticScenario(),
    )
  })
})
