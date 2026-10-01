import type { ScenarioInput, VendorPriceSelectionInput } from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import type {
  DeploymentOptionTemplate,
  ScopedRelease,
} from '@/application/reference-data/reference-release'
import type { PriceSelection } from '@/domain/platform/catalog/resolve-price'
import { issue } from './field-issues'

const PATH = 'references.vendorPriceSelections'

/** 발행 가격 선택이 있는 API 대안의 가격 선택이다. 다른 대안은 공급업체를 고를 수 없으므로 undefined다. */
function apiSelectionOf(
  template: DeploymentOptionTemplate | undefined,
): PriceSelection | undefined {
  return template?.kind === 'api' ? template.priceSelection : undefined
}

/**
 * 공급업체 가격 선택을 검사한다(2D 7-5). 대안 1개에는 1개만 선택하고, 선택한 개정은 발행한 API 대안의 가격 선택에
 * 있어야 한다. 없는 대안, 가격 선택이 없는 대안, 대안에 없는 개정은 존재를 구분하지 않고 VENDOR_PRICE_NOT_FOUND다.
 */
export function vendorPriceSelectionIssues(
  input: Pick<ScenarioInput, 'references'>,
  release: ScopedRelease,
): FieldIssue[] {
  const selections = input.references?.vendorPriceSelections ?? []
  const issues: FieldIssue[] = []
  const reported = new Set<string>()
  for (const { optionId, priceRevisionId } of selections) {
    if (reported.has(optionId)) continue
    const path = `${PATH}.${optionId}`
    if (selections.filter((selection) => selection.optionId === optionId).length > 1) {
      reported.add(optionId)
      issues.push(issue(path, 'DUPLICATE', '같은 대안에 공급업체 가격을 두 번 선택했다'))
      continue
    }
    const selection = apiSelectionOf(release.options.find(({ id }) => id === optionId))
    if (selection?.revisions.some(({ id }) => id === priceRevisionId) !== true)
      issues.push(
        issue(path, 'VENDOR_PRICE_NOT_FOUND', '대안의 발행 가격에 선택한 공급업체 가격이 없다'),
      )
  }
  return issues
}

/**
 * 선택한 개정의 공급업체·판매 경로·리전·시장 차원을 대안의 가격 조회 조건에 적용한다. 선택이 없거나 개정을 찾지 못하면
 * 발행한 조회 조건을 그대로 반환한다. 찾지 못한 선택은 vendorPriceSelectionIssues가 입력 문제로 기록한다.
 */
export function withVendorPrice(
  selection: PriceSelection,
  optionId: string,
  selections: readonly VendorPriceSelectionInput[],
): PriceSelection {
  const chosen = selections.find((item) => item.optionId === optionId)
  const revision = selection.revisions.find(({ id }) => id === chosen?.priceRevisionId)
  if (revision === undefined) return selection
  // 시장 차원이 없는 개정은 기본 차원(직판·원본 정밀도·표준·목록가)이므로, 빈 차원으로 기본값을 명시한다.
  return {
    ...selection,
    query: {
      ...selection.query,
      provider: revision.provider,
      channel: revision.channel,
      region: revision.region,
      market: revision.market ?? {},
    },
  }
}
