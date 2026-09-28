import { ApplicationError } from '@/application/errors'
import type { ModelCatalog } from './model-catalog'
import type { ReferenceRelease } from './reference-release'
import { ModelNameIndex } from '@/domain/services/model-catalog'

/** 목록에 계산 가격으로 표시한 행은 실제 대안의 불변 입력·출력 개정과 금액이 같아야 한다. */
export function validateModelCatalogPrices(release: ReferenceRelease, catalog: ModelCatalog): void {
  if (catalog.schemaVersion !== 2) return
  const index = ModelNameIndex.of(catalog.models, catalog.aliases)
  const identities = new Map<string, string>()
  for (const option of release.options) {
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
      const identity = JSON.stringify([
        refs.modelId,
        dimension,
        amount?.toString(),
        release.currency,
      ])
      const previous = identities.get(id)
      if (previous !== undefined && previous !== identity)
        throw new ApplicationError(
          'REFERENCE_DATA_INVALID',
          '같은 가격 개정 ID의 계산 항목이나 금액이 다르다.',
        )
      identities.set(id, identity)
    }
  }
  for (const record of catalog.priceRecords) {
    if (record.recordPurpose !== 'calculation') continue
    const option = release.options.find((item) => item.id === record.optionId)
    const refs = option?.kind === 'api' ? option.priceReferences : undefined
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
