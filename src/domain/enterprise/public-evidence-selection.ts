import { InvalidInputError } from '@/domain/errors/domain-error'

/** 공개 분석의 고정 참조이며 가격·점수·기업 업무 결과를 담지 않습니다. */
export type SupplyChainEvidenceSelection =
  | {
      readonly kind: 'model_endpoint'
      readonly performance: {
        readonly sourceKey: 'epoch' | 'artificial-analysis'
        readonly snapshotId: string
        readonly snapshotHash: string
      }
      readonly catalog: {
        readonly releaseId: string
        readonly modelId: string
        readonly sourceOptionId: string
        readonly priceRevisionId: string
      }
    }
  | {
      readonly kind: 'gpu_recipe'
      readonly benchmark: {
        readonly snapshotId: string
        readonly contentHash: string
        readonly modelKey: string
        readonly scenarioId: string
        readonly precision: string
        readonly hardwareId: string
        readonly curveId: string
      }
      readonly price: { readonly catalogId: string; readonly entryId: string } | null
    }

export interface PublicEvidenceTransfer {
  readonly format: 'token-supply-chain-evidence-transfer'
  readonly version: 1
  readonly selection: SupplyChainEvidenceSelection
  readonly selectionHash: string
  readonly previewHash: string
  readonly referenceManifestHash: string
}

function object(value: unknown, keys: readonly string[]): asserts value is Record<string, unknown> {
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    throw new InvalidInputError('publicEvidenceTransfer', '허용한 고정 참조 필드만 필요합니다.')
}
function text(value: unknown) {
  if (
    typeof value !== 'string' ||
    value.length < 1 ||
    value.length > 500 ||
    /[\u0000-\u001f]/.test(value)
  )
    throw new InvalidInputError(
      'publicEvidenceTransfer',
      '고정 참조는 제어 문자가 없는 문자열이어야 합니다.',
    )
}
function hash(value: unknown) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))
    throw new InvalidInputError('publicEvidenceTransfer', 'SHA-256 고정 해시가 필요합니다.')
}
export function assertPublicEvidenceTransfer(value: PublicEvidenceTransfer): void {
  object(value, [
    'format',
    'version',
    'selection',
    'selectionHash',
    'previewHash',
    'referenceManifestHash',
  ])
  if (value.format !== 'token-supply-chain-evidence-transfer' || value.version !== 1)
    throw new InvalidInputError('publicEvidenceTransfer', '지원하는 전달 형식과 버전이 필요합니다.')
  hash(value.selectionHash)
  hash(value.previewHash)
  hash(value.referenceManifestHash)
  const selection = value.selection
  if (selection.kind === 'model_endpoint') {
    object(selection, ['kind', 'performance', 'catalog'])
    object(selection.performance, ['sourceKey', 'snapshotId', 'snapshotHash'])
    object(selection.catalog, ['releaseId', 'modelId', 'sourceOptionId', 'priceRevisionId'])
    if (!['epoch', 'artificial-analysis'].includes(selection.performance.sourceKey))
      throw new InvalidInputError('sourceKey', '지원하는 공개 성능 출처가 필요합니다.')
    hash(selection.performance.snapshotHash)
    text(selection.performance.snapshotId)
    Object.values(selection.catalog).forEach(text)
  } else if (selection.kind === 'gpu_recipe') {
    object(selection, ['kind', 'benchmark', 'price'])
    object(selection.benchmark, [
      'snapshotId',
      'contentHash',
      'modelKey',
      'scenarioId',
      'precision',
      'hardwareId',
      'curveId',
    ])
    hash(selection.benchmark.contentHash)
    Object.values(selection.benchmark).forEach(text)
    if (selection.price !== null) {
      object(selection.price, ['catalogId', 'entryId'])
      Object.values(selection.price).forEach(text)
    }
  } else
    throw new InvalidInputError(
      'selection.kind',
      '공개 모델 endpoint 또는 GPU recipe가 필요합니다.',
    )
}
