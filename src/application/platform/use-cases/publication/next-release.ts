import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { contentHash } from '@/application/platform/catalog/content-hash'
import type { ChangeSetRecord } from '@/application/platform/ports/change-sets'
import type { CatalogTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import {
  applyThroughputChanges,
  type ThroughputChange,
  type ThroughputRevision,
} from '@/domain/platform/benchmarks/throughput-revision'
import type { PriceRevision } from '@/domain/platform/catalog/price-revision'
import type {
  ModelUpsert,
  ProviderMappingRegistration,
} from '@/domain/platform/publication/catalog-changes'
import type {
  ModelIdentityReferences,
  PublishedModelAlias,
  PublishedModelRevision,
} from '@/application/platform/ports/catalog-publication-writer'
import { applyPriceChanges, type PriceChange } from '@/domain/platform/publication/price-changes'

/** 변경 세트가 편집한 같은 범위의 기반 버전이다. 공개는 기반 버전, 조직은 이어받은 계약 버전(없으면 null)이다. */
export function editBaseReleaseIdOf(header: ChangeSetRecord): string | null {
  return header.scope.kind === 'public' ? header.baseReleaseId : header.inheritedContractReleaseId
}

/** 편집 기반의 가격 항목, 성능 곡선 항목, 그대로 이어받는 그 밖의 항목이다. */
export interface EditBase {
  readonly prices: readonly PriceRevision[]
  readonly throughput: readonly ThroughputRevision[]
  readonly carried: readonly { readonly revisionId: string; readonly logicalKey: string }[]
}

export async function readEditBase(
  tx: CatalogTransactionalPorts,
  header: ChangeSetRecord,
): Promise<EditBase> {
  const releaseId = editBaseReleaseIdOf(header)
  if (releaseId === null) return { prices: [], throughput: [], carried: [] }
  const [prices, throughput, carried] = await Promise.all([
    tx.changeSets.releasePrices(releaseId),
    tx.changeSets.releaseThroughput(releaseId),
    tx.publications.releaseOtherItems(releaseId),
  ])
  return { prices, throughput, carried }
}

/** 다음 버전의 가격 항목이다. newRevisions는 아직 저장하지 않은 새 가격 개정이다. */
export interface NextPrices {
  readonly prices: readonly PriceRevision[]
  readonly newRevisions: readonly PriceRevision[]
}

/**
 * 기반 가격 항목에 변경을 적용한 다음 버전의 가격 항목을 만든다. 바꾸지 않은 항목은 기존 개정을 그대로 사용하고,
 * 같은 범위·논리 키·내용의 개정이 이미 있으면 그 ID를 재사용한다. 따라서 검증과 발행이 같은 문서를 만든다.
 */
export async function buildNextPrices(
  tx: CatalogTransactionalPorts,
  header: ChangeSetRecord,
  base: readonly PriceRevision[],
  changes: readonly PriceChange[],
  dependencies: { readonly ids: IdGenerator; readonly hasher: Hasher },
): Promise<NextPrices> {
  const byId = new Map(base.map((revision) => [revision.id, revision]))
  const prices: PriceRevision[] = []
  const newRevisions: PriceRevision[] = []
  for (const item of applyPriceChanges(base, changes)) {
    if (item.kind === 'kept' && item.baseRevisionId !== null) {
      prices.push(byId.get(item.baseRevisionId)!)
      continue
    }
    const payload = { ...item.value, scope: header.scope, logicalKey: item.logicalKey }
    const hash = await contentHash(payload, dependencies.hasher)
    const existing = await tx.publications.findPriceRevision(header.scope, item.logicalKey, hash)
    const revision = { ...payload, id: existing ?? dependencies.ids.next(), contentHash: hash }
    prices.push(revision)
    if (existing === null) newRevisions.push(revision)
  }
  return { prices, newRevisions }
}

/** 다음 버전의 성능 곡선 항목이다. newRevisions는 아직 저장하지 않은 새 성능 곡선 개정이다. */
export interface NextThroughput {
  readonly revisions: readonly ThroughputRevision[]
  readonly newRevisions: readonly ThroughputRevision[]
}

/**
 * 기반 성능 곡선에 변경을 적용한 다음 버전의 성능 곡선 항목을 만든다(2C 5-5). 가격 항목과 같이 바꾸지 않은 항목은 기존
 * 개정을 사용하고, 같은 범위·논리 키·내용의 개정이 있으면 그 ID를 재사용한다.
 */
export async function buildNextThroughput(
  tx: CatalogTransactionalPorts,
  header: ChangeSetRecord,
  base: readonly ThroughputRevision[],
  changes: readonly ThroughputChange[],
  dependencies: { readonly ids: IdGenerator; readonly hasher: Hasher },
): Promise<NextThroughput> {
  const byId = new Map(base.map((revision) => [revision.id, revision]))
  const revisions: ThroughputRevision[] = []
  const newRevisions: ThroughputRevision[] = []
  for (const item of applyThroughputChanges(base, changes)) {
    if (item.kind === 'kept' && item.baseRevisionId !== null) {
      revisions.push(byId.get(item.baseRevisionId)!)
      continue
    }
    const payload = { ...item.value, scope: header.scope, logicalKey: item.logicalKey }
    const hash = await contentHash(payload, dependencies.hasher)
    const existing = await tx.publications.findThroughputRevision(
      header.scope,
      item.logicalKey,
      hash,
    )
    const revision = { ...payload, id: existing ?? dependencies.ids.next(), contentHash: hash }
    revisions.push(revision)
    if (existing === null) newRevisions.push(revision)
  }
  return { revisions, newRevisions }
}

export interface NextModelIdentities extends ModelIdentityReferences {
  readonly newModels: readonly PublishedModelRevision[]
  readonly newAliases: readonly PublishedModelAlias[]
}

/** 다음 발행의 모델·대응만 선택한다. 과거 개정·대응은 변경하지 않고 새 ID로 교체한다. */
export async function buildNextModelIdentities(
  tx: CatalogTransactionalPorts,
  header: ChangeSetRecord,
  changes: readonly ModelUpsert[],
  dependencies: { readonly ids: IdGenerator; readonly hasher: Hasher },
): Promise<NextModelIdentities> {
  const base = await tx.publications.releaseModelIdentities(
    header.inheritedContractReleaseId ?? header.baseReleaseId,
  )
  const models = new Map(base.models.map((model) => [model.model.id, model]))
  const newModels: PublishedModelRevision[] = []
  const newAliases: PublishedModelAlias[] = []
  for (const change of changes) {
    const hash = await contentHash(change.model, dependencies.hasher)
    const previous = models.get(change.model.id)
    if (previous?.contentHash === hash) continue
    const existing = await tx.publications.findModelRevision(header.scope, change.logicalKey, hash)
    const model = {
      id: existing ?? dependencies.ids.next(),
      scope: header.scope,
      logicalKey: change.logicalKey,
      model: change.model,
      contentHash: hash,
      evidenceIds: change.evidenceIds,
    }
    models.set(change.model.id, model)
    if (existing === null) newModels.push(model)
  }
  const identityKey = (mapping: ProviderMappingRegistration) =>
    JSON.stringify([mapping.sourceId, mapping.providerModelId, mapping.channel, mapping.region])
  const aliases = new Map<string, PublishedModelAlias>()
  const bind = async (
    mapping: ProviderMappingRegistration,
    model: PublishedModelRevision,
    scope: PublishedModelAlias['scope'],
  ) => {
    if (aliases.get(identityKey(mapping))?.modelRevisionId === model.id) return
    const existing = await tx.publications.findModelAlias(mapping, model.id)
    const payload = {
      sourceId: mapping.sourceId,
      providerModelId: mapping.providerModelId,
      channel: mapping.channel,
      region: mapping.region,
      modelRevisionId: model.id,
      evidenceIds: mapping.evidenceIds,
    }
    const alias: PublishedModelAlias = existing ?? {
      ...payload,
      id: dependencies.ids.next(),
      scope,
      contentHash: await contentHash(payload, dependencies.hasher),
    }
    aliases.set(identityKey(mapping), alias)
    if (existing === null) newAliases.push(alias)
  }
  for (const alias of base.aliases) {
    const previous = base.models.find((model) => model.id === alias.modelRevisionId)
    const current = previous === undefined ? undefined : models.get(previous.model.id)
    if (current === undefined) continue
    if (current.id === alias.modelRevisionId) aliases.set(identityKey(alias), alias)
    else if (alias.scope.kind === 'organization' || current.scope.kind === 'public')
      await bind(alias, current, alias.scope)
  }
  for (const change of changes) {
    const model = models.get(change.model.id)!
    for (const mapping of change.providerMappings ?? []) await bind(mapping, model, header.scope)
  }
  return { models: [...models.values()], aliases: [...aliases.values()], newModels, newAliases }
}
