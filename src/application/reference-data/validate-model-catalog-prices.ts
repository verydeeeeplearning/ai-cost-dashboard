import { ApplicationError } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { ModelCatalog } from './model-catalog'
import type { ReferenceRelease } from './reference-release'
import { ModelNameIndex } from '@/domain/services/model-catalog'
import {
  normalizePriceRevision,
  resolvePrice,
  validatePriceSelectionOwner,
  type PriceSelection,
} from '@/domain/platform/catalog/resolve-price'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type { ApiOptionTemplate } from './reference-release'
import { PlatformDomainError } from '@/domain/platform/platform-error'
import { hasUnsupportedApiConditions } from '@/domain/services/api-cost'

/** 목록에 계산 가격으로 표시한 행은 실제 대안의 불변 입력·출력 개정과 금액이 같아야 한다. */
export function validateModelCatalogPrices(release: ReferenceRelease, catalog: ModelCatalog): void {
  if (catalog.schemaVersion === undefined) return
  const index = ModelNameIndex.of(catalog.models, catalog.aliases)
  const identities = new Map<string, string>()
  const rawIdentities = new Map<string, string>()
  const remember = (
    id: string,
    modelId: string | null,
    dimension: string,
    amount: string | undefined,
    currency: string,
  ) => {
    const identity = JSON.stringify([modelId, dimension, amount, currency])
    const previous = identities.get(id)
    if (previous !== undefined && previous !== identity)
      throw new ApplicationError(
        'REFERENCE_DATA_INVALID',
        '같은 가격 개정 ID의 계산 항목이나 금액이 다르다.',
      )
    identities.set(id, identity)
  }
  for (const option of release.options) {
    if (option.priceSelection !== undefined) {
      const selection = option.priceSelection
      try {
        validatePriceSelectionOwner(selection, option.id)
      } catch (error) {
        if (!(error instanceof PlatformDomainError)) throw error
        throw new ApplicationError('REFERENCE_DATA_INVALID', error.message)
      }
      for (const price of selection.revisions) {
        const raw = canonicalJson(price)
        const previous = rawIdentities.get(price.id)
        if (previous !== undefined && previous !== raw)
          throw new ApplicationError(
            'REFERENCE_DATA_INVALID',
            '같은 가격 개정 ID의 불변 원문이 다르다.',
          )
        rawIdentities.set(price.id, raw)
      }
      if (
        (option.kind === 'api' || selection.query.modelId !== null) &&
        !option.model.split(', ').some((name) => index.resolve(name) === selection.query.modelId)
      )
        throw new ApplicationError(
          'REFERENCE_DATA_INVALID',
          '조건별 계산 가격의 모델이 대안의 모델과 다르다.',
        )
      for (const price of selection.revisions.filter((price) => allowedPrice(selection, price))) {
        const normalized = normalizePriceRevision(price, selection.query.conversionRates)
        if (normalized.status === 'resolved')
          remember(price.id, price.modelId, price.dimension, normalized.rateUsd.toString(), 'USD')
      }
      continue
    }
    if (option.kind !== 'api' || option.priceReferences === undefined) continue
    const refs = option.priceReferences
    if (!option.model.split(', ').some((name) => index.resolve(name) === refs.modelId))
      throw new ApplicationError(
        'REFERENCE_DATA_INVALID',
        '계산 가격 개정의 모델이 대안의 모델과 다르다.',
      )
    for (const [id, dimension, amount] of [
      [refs.inputPriceRevisionId, 'input_token', option.pricing.inputPerMillion],
      [refs.outputPriceRevisionId, 'output_token', option.pricing.outputPerMillion],
    ] as const) {
      remember(id, refs.modelId, dimension, amount?.toString(), release.currency)
    }
  }
  for (const record of catalog.priceRecords) {
    if (record.recordPurpose !== 'calculation') continue
    const option = release.options.find((item) => item.id === record.optionId)
    const refs = option?.kind === 'api' ? option.priceReferences : undefined
    if (option?.kind === 'api' && option.priceSelection !== undefined) {
      const pair = pinnedPrices(option, record.priceRevisionId, record.outputPriceRevisionId)
      if (
        index.resolve(record.modelName) !== record.modelId ||
        option.priceSelection.query.modelId !== record.modelId ||
        pair?.input.compare(record.inputPerMillion) !== 0 ||
        pair?.output.compare(record.outputPerMillion) !== 0
      )
        throw new ApplicationError(
          'REFERENCE_DATA_INVALID',
          '목록의 가격이 고정한 계산 개정의 단가와 다르다.',
        )
      continue
    }
    if (
      option?.kind !== 'api' ||
      refs === undefined ||
      index.resolve(record.modelName) !== record.modelId ||
      refs.modelId !== record.modelId ||
      !option.model.split(', ').some((name) => index.resolve(name) === record.modelId) ||
      refs.inputPriceRevisionId !== record.priceRevisionId ||
      refs.outputPriceRevisionId !== record.outputPriceRevisionId ||
      option.pricing.inputPerMillion?.compare(record.inputPerMillion) !== 0 ||
      option.pricing.outputPerMillion?.compare(record.outputPerMillion) !== 0
    )
      throw new ApplicationError(
        'REFERENCE_DATA_INVALID',
        '목록의 계산 가격이 실제 계산 가격 개정과 다르다.',
      )
  }
}

function allowedPrice(selection: PriceSelection, price: PriceRevision): boolean {
  const query = selection.query
  return (
    price.modelId === query.modelId &&
    price.optionId === query.optionId &&
    price.provider === query.provider &&
    price.channel === query.channel &&
    price.region === query.region &&
    ((price.scope.kind === query.scope.kind &&
      (price.scope.kind === 'public' ||
        (query.scope.kind === 'organization' &&
          price.scope.organizationId === query.scope.organizationId))) ||
      (price.scope.kind === 'public' && query.contractPolicy === 'contract_then_public'))
  )
}

/**
 * 대안의 계산 가격 선택에서 고정한 입력·출력 개정의 백만 토큰당 계산 단가(USD)다. 목록의 계산 가격 행과 실제 계산이
 * 같은 정규화를 사용하도록, 목록 검사와 다음 버전 컴파일이 이 함수를 공유한다. 특정할 수 없으면 undefined다.
 */
export function pinnedPrices(
  option: ApiOptionTemplate,
  inputId: string | null | undefined,
  outputId: string | null | undefined,
) {
  const selection = option.priceSelection!
  const input = selection.revisions.find(
    (price) => price.id === inputId && price.dimension === 'input_token',
  )
  const output = selection.revisions.find(
    (price) => price.id === outputId && price.dimension === 'output_token',
  )
  if (input === undefined || output === undefined) return undefined
  const conditions = [input.conditions, output.conditions]
  if ((input.conditions.batch ?? false) !== (output.conditions.batch ?? false)) return undefined
  const ttls = [...new Set(conditions.flatMap((item) => item.cacheTtlSeconds ?? []))]
  if (ttls.length > 1) return undefined
  const ranges = conditions.flatMap((item) => item.contextTokens ?? [])
  const contextTokens = Math.max(0, ...ranges.map(({ from }) => from))
  const ends = ranges.flatMap(({ until }) => (until === null ? [] : [until]))
  if (ends.some((until) => contextTokens >= until)) return undefined
  const query = {
    ...selection.query,
    batch: input.conditions.batch ?? false,
    ...(ranges.length === 0 ? {} : { contextTokens }),
    ...(ttls.length === 0 ? {} : { cacheTtlSeconds: ttls[0] }),
  }
  const selectedInput = resolvePrice({ ...query, dimension: 'input_token' }, selection.revisions)
  const selectedOutput = resolvePrice({ ...query, dimension: 'output_token' }, selection.revisions)
  if (
    selectedInput.status !== 'resolved' ||
    selectedOutput.status !== 'resolved' ||
    hasUnsupportedApiConditions(selectedInput.price) ||
    hasUnsupportedApiConditions(selectedOutput.price) ||
    selectedInput.price.id !== inputId ||
    selectedOutput.price.id !== outputId
  )
    return undefined
  return { input: selectedInput.rateUsd, output: selectedOutput.rateUsd }
}
