import {
  scenarioSchemaVersionOf,
  type ReferenceSelectionInput,
  type ScenarioInput,
  type VendorPriceSelectionInput,
} from '@/application/dtos/scenario-input'

/** 입력에 저장한 공급업체 가격 선택이다. 형식 1~4와 선택이 없는 입력은 빈 목록이다. */
export function vendorPriceSelectionsOf(
  scenario: ScenarioInput,
): readonly VendorPriceSelectionInput[] {
  return scenario.references?.vendorPriceSelections ?? []
}

/**
 * 공급업체 가격 선택을 현재 편집 입력에 저장한다(2D 7-5). 참조 선택이 없는 입력은 공개 전용 참조 선택(형식 5)을 만들고,
 * 평가일은 오늘이다. 같은 대안의 이전 선택은 바꾸고, 다른 대안의 선택과 다른 참조 선택은 유지한다.
 */
export function withVendorPriceSelections(
  scenario: ScenarioInput,
  selections: readonly VendorPriceSelectionInput[],
  today: string,
): ScenarioInput {
  const base: ReferenceSelectionInput = scenario.references ?? {
    publicReleaseId: scenario.releaseId,
    contractReleaseId: null,
    contractPolicy: 'public_only',
    valuationDate: today,
    exchangeRateRevisionId: null,
    throughputSelections: [],
  }
  const replaced = new Set(selections.map(({ optionId }) => optionId))
  return {
    ...scenario,
    schemaVersion: scenarioSchemaVersionOf({ ...scenario, references: base }),
    references: {
      ...base,
      vendorPriceSelections: [
        ...(base.vendorPriceSelections ?? []).filter(({ optionId }) => !replaced.has(optionId)),
        ...selections,
      ],
    },
  }
}

/**
 * 지정한 대안의 공급업체 가격 선택을 지운다. 남은 선택이 없으면 항목을 지우므로, 선택하기 전의 입력과 같은 계산 키를
 * 만든다. 참조 선택 자체(형식 5)는 유지한다.
 */
export function withoutVendorPriceSelections(
  scenario: ScenarioInput,
  optionIds: readonly string[],
): ScenarioInput {
  const references = scenario.references
  if (references?.vendorPriceSelections === undefined) return scenario
  const { vendorPriceSelections, ...rest } = references
  const remaining = vendorPriceSelections.filter(({ optionId }) => !optionIds.includes(optionId))
  return {
    ...scenario,
    references: remaining.length === 0 ? rest : { ...rest, vendorPriceSelections: remaining },
  }
}
