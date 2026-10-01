import {
  isThroughputKey,
  validateThroughputChanges,
  type ThroughputChange,
  type ThroughputChangeItem,
  type ThroughputRevision,
  type ThroughputUpsert,
} from '@/domain/platform/benchmarks/throughput-revision'
import {
  MAX_PRICE_CHANGES,
  PRICE_VALIDATION_RULES_VERSION,
  validatePriceChanges,
  type PriceChange,
  type PriceValidation,
  type PriceValidationInput,
  type ValidationIssue,
} from './price-changes'
import { DomainError, InvalidArgumentError } from '@/domain/errors/domain-error'
import { requireIdentifier, requireText, requireOneOf } from '@/domain/shared/input-guards'
import { parseQualityTier, type QualityTier } from '@/domain/value-objects/quality-tier'
import { priceMarketOf, type PriceMarketInput } from '@/domain/value-objects/vendor-price-key'
import { isCatalogDate } from '@/domain/platform/catalog/price-revision'
import type { ProviderModelIdentity } from '@/domain/platform/catalog/model-mapping'

export interface ProviderMappingRegistration extends ProviderModelIdentity {
  readonly evidenceIds: readonly string[]
}

/** 검토한 모델의 정체성과 탐색용 정보다. 미확인 값은 null이며 계산 등급을 생성하지 않는다. */
export interface ModelRegistration {
  readonly id: string
  readonly name: string
  readonly company: string
  readonly weights: 'open' | 'closed' | null
  readonly qualityTier: QualityTier | null
  readonly sourceRef: string
  readonly useCase?: string
  readonly capabilities?: string
  readonly releasedAt?: string | null
  readonly firstObservedAt?: string
  readonly lastVerifiedAt?: string
}

/** 실제 가격 원본을 소유하는 API 공급 경로다. 표시 모델 이름으로 가격을 추정하지 않는다. */
export interface ApiOptionRegistration {
  readonly id: string
  readonly name: string
  readonly modelId: string
  readonly provider: string
  readonly channel: string
  readonly region: string | null
  readonly market?: PriceMarketInput
}

interface DefinitionUpsertBase {
  readonly logicalKey: string
  readonly candidateId: string | null
  readonly reason: string | null
  readonly evidenceIds: readonly string[]
}
export interface ModelUpsert extends DefinitionUpsertBase {
  readonly action: 'upsert_model'
  readonly model: ModelRegistration
  readonly providerMappings?: readonly ProviderMappingRegistration[]
}
export interface ApiOptionUpsert extends DefinitionUpsertBase {
  readonly action: 'upsert_api_option'
  readonly option: ApiOptionRegistration
}
export type CatalogDefinitionChange = ModelUpsert | ApiOptionUpsert

export function definitionChangesOf(changes: readonly CatalogChange[]): CatalogDefinitionChange[] {
  return changes.filter(
    (change): change is CatalogDefinitionChange =>
      change.action === 'upsert_model' || change.action === 'upsert_api_option',
  )
}

/** 변경 세트의 변경이다. 가격 변경과 성능 곡선 변경을 한 개정에 함께 담는다(2C 5-5). */
export type CatalogChange = PriceChange | ThroughputUpsert | CatalogDefinitionChange

/** 가격 항목의 변경이다. 성능 논리 키의 제외는 포함하지 않는다. */
export function priceChangesOf(changes: readonly CatalogChange[]): PriceChange[] {
  return changes.filter(
    (change): change is PriceChange =>
      (change.action === 'upsert' || change.action === 'remove') &&
      !isThroughputKey(change.logicalKey),
  )
}

/** 성능 곡선의 변경이다. 성능 논리 키의 제외를 포함한다. */
export function throughputChangesOf(changes: readonly CatalogChange[]): ThroughputChange[] {
  return changes.filter(
    (change): change is ThroughputChange =>
      change.action === 'upsert_throughput' ||
      (change.action === 'remove' && isThroughputKey(change.logicalKey)),
  )
}

export interface CatalogValidation extends PriceValidation {
  /** 성능 곡선 변경의 요약이다. 성능 변경이 없으면 빈 목록이다. */
  readonly throughputItems: readonly ThroughputChangeItem[]
}

function validateDefinitions(
  changes: readonly CatalogDefinitionChange[],
  knownModelIds: ReadonlySet<string>,
) {
  const issues: ValidationIssue[] = []
  const models = new Map<string, ModelRegistration>()
  const optionIds = new Set<string>()
  const modelIds = new Set(knownModelIds)
  const identities = new Map<string, string>()
  const block = (code: string, logicalKey: string, detail?: string) =>
    issues.push({
      code,
      severity: 'blocking',
      logicalKey,
      ...(detail === undefined ? {} : { detail }),
    })
  for (const change of changes.filter(
    (item): item is ModelUpsert => item.action === 'upsert_model',
  )) {
    const model = change.model
    if (models.has(model.id)) block('MODEL_DUPLICATE', change.logicalKey)
    models.set(model.id, model)
    try {
      requireIdentifier(model.id, 'model.id')
      for (const field of ['name', 'company', 'sourceRef'] as const)
        requireText(model[field], `model.${field}`)
      if (model.qualityTier !== null) parseQualityTier(model.qualityTier)
      if (model.weights !== null) requireOneOf(model.weights, ['open', 'closed'], 'model.weights')
      for (const field of ['releasedAt', 'firstObservedAt', 'lastVerifiedAt'] as const) {
        const date = model[field]
        if (date !== undefined && date !== null && !isCatalogDate(date))
          throw new InvalidArgumentError(`model.${field} 날짜를 확인한다.`)
      }
      if (change.logicalKey !== `model:${model.id}` || change.evidenceIds.length === 0) {
        block(
          change.evidenceIds.length === 0 ? 'EVIDENCE_MISSING' : 'MODEL_KEY_MISMATCH',
          change.logicalKey,
        )
      } else modelIds.add(model.id)
      for (const mapping of change.providerMappings ?? []) {
        for (const field of ['sourceId', 'providerModelId', 'channel'] as const)
          requireText(mapping[field], `mapping.${field}`)
        if (mapping.region !== null) requireText(mapping.region, 'mapping.region')
        if (mapping.evidenceIds.length === 0) block('EVIDENCE_MISSING', change.logicalKey)
        const key = JSON.stringify([
          mapping.sourceId,
          mapping.providerModelId,
          mapping.channel,
          mapping.region,
        ])
        const owner = identities.get(key)
        if (owner !== undefined)
          block(
            owner === model.id ? 'MODEL_MAPPING_DUPLICATE' : 'MODEL_MAPPING_AMBIGUOUS',
            change.logicalKey,
          )
        identities.set(key, model.id)
      }
    } catch (error) {
      if (!(error instanceof DomainError)) throw error
      block('MODEL_INVALID', change.logicalKey, error.message)
    }
  }
  for (const change of changes.filter(
    (item): item is ApiOptionUpsert => item.action === 'upsert_api_option',
  )) {
    const option = change.option
    if (optionIds.has(option.id)) block('OPTION_DUPLICATE', change.logicalKey)
    optionIds.add(option.id)
    try {
      requireIdentifier(option.id, 'option.id')
      requireText(option.name, 'option.name')
      requireText(option.provider, 'option.provider')
      requireText(option.channel, 'option.channel')
      if (option.region !== null) requireText(option.region, 'option.region')
      priceMarketOf(option.market)
      if (change.logicalKey !== `api_option:${option.id}`)
        block('OPTION_KEY_MISMATCH', change.logicalKey)
      if (change.evidenceIds.length === 0) block('EVIDENCE_MISSING', change.logicalKey)
      if (!modelIds.has(option.modelId)) block('MODEL_UNKNOWN', change.logicalKey)
      const model = models.get(option.modelId)
      if (model !== undefined && (model.qualityTier === null || model.weights === null))
        block('MODEL_UNCLASSIFIED', change.logicalKey)
    } catch (error) {
      if (!(error instanceof DomainError)) throw error
      block('OPTION_INVALID', change.logicalKey, error.message)
    }
  }
  return { issues, modelIds }
}

/**
 * 가격 변경과 성능 곡선 변경을 함께 검증한다. 각 규칙은 자기 종류의 변경만 검사하고, 변경 수 한도와 '변경 없음'은
 * 두 종류를 합쳐 판단한다. 따라서 성능 곡선만 바꾸는 변경 세트도 검증할 수 있다.
 */
export function validateCatalogChanges(
  input: Omit<PriceValidationInput, 'changes'> & {
    readonly changes: readonly CatalogChange[]
    readonly throughputBase: readonly ThroughputRevision[]
  },
): CatalogValidation {
  const priceChanges = priceChangesOf(input.changes)
  if (input.changes.length > MAX_PRICE_CHANGES)
    return {
      rulesVersion: PRICE_VALIDATION_RULES_VERSION,
      issues: [{ code: 'TOO_MANY_CHANGES', severity: 'blocking', logicalKey: null }],
      items: [],
      counts: { added: 0, changed: 0, removed: 0, unchanged: 0 },
      throughputItems: [],
    }
  const definitions = definitionChangesOf(input.changes)
  const checked = validateDefinitions(definitions, input.knownModelIds)
  const price = validatePriceChanges({
    ...input,
    changes: priceChanges,
    knownModelIds: checked.modelIds,
  })
  const throughput = validateThroughputChanges({
    base: input.throughputBase,
    changes: throughputChangesOf(input.changes),
  })
  const issues: ValidationIssue[] = [
    ...price.issues.filter((issue) => issue.code !== 'NO_CHANGES'),
    ...throughput.issues,
    ...checked.issues,
  ]
  const owners = new Map(
    definitions
      .filter((change) => change.action === 'upsert_api_option')
      .map(({ option }) => [option.id, option]),
  )
  for (const change of priceChanges) {
    if (change.action !== 'upsert') continue
    const owner = owners.get(change.price.optionId)
    if (owner !== undefined && owner.modelId !== change.price.modelId)
      issues.push({
        code: 'PRICE_OWNER_MISMATCH',
        severity: 'blocking',
        logicalKey: change.logicalKey,
      })
  }
  const counts = {
    added:
      price.counts.added +
      throughput.counts.added +
      definitions.filter(
        (change) =>
          change.action === 'upsert_api_option' || !input.knownModelIds.has(change.model.id),
      ).length,
    changed:
      price.counts.changed +
      throughput.counts.changed +
      definitions.filter(
        (change) => change.action === 'upsert_model' && input.knownModelIds.has(change.model.id),
      ).length,
    removed: price.counts.removed + throughput.counts.removed,
    unchanged: price.counts.unchanged + throughput.counts.unchanged,
  }
  if (
    counts.added + counts.changed + counts.removed === 0 &&
    !issues.some((issue) => issue.severity === 'blocking')
  )
    issues.push({ code: 'NO_CHANGES', severity: 'blocking', logicalKey: null })
  return {
    rulesVersion: definitions.length === 0 ? price.rulesVersion : 'catalog-validation/3',
    issues,
    items: price.items,
    counts,
    throughputItems: throughput.items,
  }
}
