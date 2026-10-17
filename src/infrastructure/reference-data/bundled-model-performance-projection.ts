import { ApplicationError } from '@/application/errors'
import type { ModelPerformanceSnapshot } from '@/application/reference-data/model-performance-snapshot'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { loadBundledModelPerformanceDocument } from './bundled-model-performance-documents'
import { legacyModelPerformanceSnapshotSchema } from './model-performance-snapshot-schema'
import { parseModelPerformanceSnapshot } from './json-model-performance-repository'

export interface BundledModelPerformanceProjectionMetadata {
  readonly sourceKey: 'epoch'
  readonly contentHash: string
  readonly hashBasis: 'normalized_document/1'
  readonly originalRequestHash: string
}
/** 알려진 번들만 투영합니다. v1 원문과 원수집 request hash는 수정하지 않습니다. */
export async function readBundledModelPerformanceProjection(snapshotId: string): Promise<{
  readonly snapshot: ModelPerformanceSnapshot
  readonly referenceProjection: BundledModelPerformanceProjectionMetadata
} | null> {
  if (!/^epoch-\d{4}-\d{2}-\d{2}$/.test(snapshotId)) return null
  const document = await loadBundledModelPerformanceDocument(snapshotId)
  if (document === null) return null
  const parsed = legacyModelPerformanceSnapshotSchema.safeParse(document)
  if (
    !parsed.success ||
    parsed.data.snapshotId !== snapshotId ||
    parsed.data.source.name !== 'Epoch AI' ||
    parsed.data.source.url !== 'https://epoch.ai/benchmarks' ||
    parsed.data.source.license !== 'CC BY 4.0' ||
    parsed.data.source.licenseUrl !== 'https://creativecommons.org/licenses/by/4.0/' ||
    canonicalJson(document) !== canonicalJson(parsed.data)
  )
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      '고정 Epoch bundle의 형식·공개 출처·권리 조건이 다릅니다.',
    )
  const contentHash = await new Sha256Hasher().sha256Hex(canonicalJson(document))
  const referenceProjection: BundledModelPerformanceProjectionMetadata = {
    sourceKey: 'epoch',
    contentHash,
    hashBasis: 'normalized_document/1',
    originalRequestHash: parsed.data.source.request.sha256,
  }
  const original = await parseModelPerformanceSnapshot(snapshotId, document)
  if (original.schemaVersion === 3)
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      '구형 Epoch bundle은 형식3으로 변환하지 않습니다.',
    )
  return deepFreeze({
    snapshot: {
      ...original,
      contentHash,
      source: {
        ...original.source,
        key: 'epoch',
        scope: { kind: 'public' as const },
        referenceProjection: {
          hashBasis: referenceProjection.hashBasis,
          originalRequestHash: referenceProjection.originalRequestHash,
        },
      },
    },
    referenceProjection,
  })
}
/** 공개 status만 신뢰하지 않고 고정 bundle·받은 원문·status의 hash를 각각 대사합니다. */
export async function applyBundledModelPerformanceProjection(
  snapshotId: string,
  document: unknown,
  metadata: BundledModelPerformanceProjectionMetadata,
): Promise<ModelPerformanceSnapshot> {
  const known = await readBundledModelPerformanceProjection(snapshotId)
  if (
    !known ||
    canonicalJson(metadata) !== canonicalJson(known.referenceProjection) ||
    (await new Sha256Hasher().sha256Hex(canonicalJson(document))) !==
      known.referenceProjection.contentHash
  )
    throw new ApplicationError(
      'REFERENCE_DATA_INVALID',
      '고정 bundle·원문·투영 상태의 hash가 다릅니다.',
    )
  return known.snapshot
}
