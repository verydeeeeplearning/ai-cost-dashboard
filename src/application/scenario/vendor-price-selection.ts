import {
  DECISION_SCENARIO_SCHEMA_VERSION,
  MAX_API_OPTIONS,
  type ScenarioInput,
  type VendorPriceSelectionInput,
} from '@/application/dtos/scenario-input'
import type { FieldIssue } from '@/application/errors'
import type {
  DeploymentOptionTemplate,
  ScopedRelease,
} from '@/application/reference-data/reference-release'
import {
  validatePriceSelectionOwner,
  type PriceSelection,
} from '@/domain/platform/catalog/resolve-price'
import { PlatformDomainError } from '@/domain/platform/platform-error'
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
  input: Pick<ScenarioInput, 'references' | 'apiOptions'>,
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
    const ownerId = input.apiOptions?.find(({ id }) => id === optionId)?.sourceOptionId ?? optionId
    const selection = apiSelectionOf(release.options.find(({ id }) => id === ownerId))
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
  valuationDate?: string,
): PriceSelection {
  const chosen = selections.find((item) => item.optionId === optionId)
  const revision = selection.revisions.find(({ id }) => id === chosen?.priceRevisionId)
  if (revision === undefined && valuationDate === undefined) return selection
  // 시장 차원이 없는 개정은 기본 차원(직판·원본 정밀도·표준·목록가)이므로, 빈 차원으로 기본값을 명시한다.
  return {
    ...selection,
    query: {
      ...selection.query,
      ...(valuationDate === undefined ? {} : { valuationDate }),
      ...(revision === undefined
        ? {}
        : {
            provider: revision.provider,
            channel: revision.channel,
            region: revision.region,
            market: revision.market ?? {},
          }),
    },
  }
}

/** 계산 ID를 발행 가격과 모델에 결합한다. 이름이나 묶음 참고 가격으로 연결하지 않는다. */
export function apiOptionIssues(
  input: Pick<ScenarioInput, 'schemaVersion' | 'apiOptions' | 'hardwareOptions'>,
  release: ScopedRelease,
): FieldIssue[] {
  const options = input.apiOptions ?? []
  if (options.length === 0) return []
  if (input.schemaVersion !== DECISION_SCENARIO_SCHEMA_VERSION)
    return [issue('apiOptions', 'UNSUPPORTED_VERSION', '구체 API 대안은 형식 6에서 입력한다')]
  if (options.length > MAX_API_OPTIONS)
    return [
      issue('apiOptions', 'TOO_MANY_OPTIONS', `구체 API 대안은 ${MAX_API_OPTIONS}개까지 입력한다`),
    ]
  const known = new Set([
    ...release.options.map(({ id }) => id),
    ...(input.hardwareOptions ?? []).map(({ optionId }) => optionId),
  ])
  const issues: FieldIssue[] = []
  for (const option of options) {
    const path = `apiOptions.${option.id}`
    if (known.has(option.id))
      issues.push(issue(`${path}.id`, 'DUPLICATE_OPTION', '다른 계산 대안과 같은 ID다'))
    known.add(option.id)
    const source = release.options.find(({ id }) => id === option.sourceOptionId)
    if (source?.kind !== 'api') {
      issues.push(
        issue(`${path}.sourceOptionId`, 'API_SOURCE_NOT_FOUND', '발행한 API 가격 원본이 없다'),
      )
      continue
    }
    const modelId = source.priceSelection?.query.modelId ?? source.priceReferences?.modelId
    if (modelId == null) {
      issues.push(
        issue(
          path,
          'CONCRETE_PRICE_REQUIRED',
          '묶음 참고 가격으로 구체 모델의 단가를 대신할 수 없다',
        ),
      )
      continue
    }
    if (modelId !== option.modelId)
      issues.push(
        issue(`${path}.modelId`, 'API_MODEL_MISMATCH', '가격 원본과 적용할 모델이 다르다'),
      )
    const selection = source.priceSelection
    if (selection === undefined) continue
    try {
      validatePriceSelectionOwner(selection, option.sourceOptionId, option.modelId)
    } catch (error) {
      if (!(error instanceof PlatformDomainError)) throw error
      issues.push(
        issue(path, 'API_PRICE_OWNER_MISMATCH', '가격 개정의 원본 소유자 또는 모델이 다르다'),
      )
    }
    const scope = release.publication?.scope ?? { kind: 'public' }
    if (
      selection.query.scope.kind !== scope.kind ||
      (scope.kind === 'organization' &&
        selection.query.scope.kind === 'organization' &&
        scope.organizationId !== selection.query.scope.organizationId) ||
      selection.revisions.some(
        ({ scope: priceScope }) =>
          priceScope.kind === 'organization' &&
          (scope.kind !== 'organization' || priceScope.organizationId !== scope.organizationId),
      )
    )
      issues.push(issue(path, 'API_PRICE_SCOPE_MISMATCH', '가격 원본의 공개·조직 범위가 다르다'))
  }
  return issues
}
