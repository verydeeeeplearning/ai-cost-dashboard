import { canonicalJson } from '@/application/mappers/canonical-json'
import type { CandidateIssue, PublishedModelMapping } from '@/application/platform/ports/ingestion'
import type { SourcePage } from '@/application/platform/ports/source-connector'
import { isCatalogDate } from '@/domain/platform/catalog/price-revision'
import { resolveProviderModel } from '@/domain/platform/catalog/model-mapping'
import { PlatformDomainError } from '@/domain/platform/platform-error'

/** 발견한 원문을 검토 후보로 만든다. 없는 사양·등급·가격을 다른 모델에서 보충하지 않는다. */
export function normalizeModelRows(
  rows: NonNullable<SourcePage['modelRows']>,
  sourceId: string,
  mappings: readonly PublishedModelMapping[],
  lookupReleaseId: string | null,
) {
  const keyOf = (row: (typeof rows)[number]) =>
    JSON.stringify([row.providerModelId, row.channel, row.region])
  const signatures = new Map<string, Set<string>>()
  for (const row of rows) {
    const values = signatures.get(keyOf(row)) ?? new Set<string>()
    values.add(canonicalJson(row.payload))
    signatures.set(keyOf(row), values)
  }
  const seen = new Set<string>()
  return rows.flatMap((row) => {
    const signature = keyOf(row) + canonicalJson(row.payload)
    if (seen.has(signature)) return []
    seen.add(signature)
    const issues: CandidateIssue[] = []
    const identityFields = [
      row.providerModelId,
      row.channel,
      ...(row.region === null ? [] : [row.region]),
    ]
    if (
      identityFields.some(
        (value) => value.length === 0 || value.length > 200 || value.trim() !== value,
      )
    )
      issues.push({
        code: 'MODEL_IDENTITY_INVALID',
        severity: 'blocking',
        field: 'providerModelId',
      })
    const invalid = (field: string) =>
      issues.push({ code: 'MODEL_METADATA_INVALID', severity: 'warning', field })
    const text = (field: string) =>
      typeof row.payload[field] === 'string' && row.payload[field].trim() !== ''
        ? row.payload[field]
        : null
    const specification = (field: string) => {
      const value = text(field)
      if (value === null && row.payload[field] == null) return null
      if (value !== null && value.length <= 20 && /^\d+$/.test(value) && BigInt(value) > 0n)
        return value
      invalid(field)
      return null
    }
    const releasedAt = text('releasedAt')
    if (row.payload.releasedAt != null && (releasedAt === null || !isCatalogDate(releasedAt)))
      invalid('releasedAt')
    const name = text('name')
    if (name === null)
      issues.push({ code: 'MODEL_NAME_MISSING', severity: 'blocking', field: 'name' })
    if (signatures.get(keyOf(row))!.size > 1)
      issues.push({ code: 'SOURCE_DUPLICATE_ROW', severity: 'blocking', field: 'providerModelId' })
    let modelId: string | null = null
    let modelRevisionId: string | null = null
    let aliasId: string | null = null
    let mappingStatus = 'resolved'
    try {
      modelId = resolveProviderModel({ sourceId, ...row }, mappings)
      const mapping = mappings.find(
        (item) =>
          item.sourceId === sourceId &&
          item.providerModelId === row.providerModelId &&
          item.channel === row.channel &&
          item.region === row.region,
      )!
      modelRevisionId = mapping.modelRevisionId
      aliasId = mapping.aliasId
    } catch (error) {
      if (!(error instanceof PlatformDomainError)) throw error
      mappingStatus = error.code === 'MODEL_AMBIGUOUS' ? 'ambiguous' : 'unresolved'
      issues.push({
        code: error.code,
        severity: mappingStatus === 'ambiguous' ? 'blocking' : 'warning',
        field: 'providerModelId',
      })
    }
    const weights =
      row.payload.weights === 'open' || row.payload.weights === 'closed'
        ? row.payload.weights
        : null
    if (row.payload.weights != null && weights === null) invalid('weights')
    return [
      {
        kind: 'model' as const,
        logicalKey: keyOf(row),
        payload: {
          ...row.payload,
          providerModelId: row.providerModelId,
          channel: row.channel,
          region: row.region,
          name,
          qualityTier: null,
          weights,
          contextWindow: specification('contextWindow'),
          maxOutput: specification('maxOutput'),
          releasedAt: releasedAt !== null && isCatalogDate(releasedAt) ? releasedAt : null,
          modelId,
          modelRevisionId,
          modelAliasId: aliasId,
          mappingStatus,
          modelMappingReleaseId: lookupReleaseId,
        },
        issues,
        rowLocation: row.location,
      },
    ]
  })
}
