import type {
  PipelineExecution,
  PublishedDataAsset,
  PublishedDataManifest,
} from '@/domain/reference-data/published-data-manifest'
import type { SourcePipelinePolicy } from '@/domain/reference-data/pipeline-policy'
import type { FxObservation } from '@/domain/reference-data/fx-observations'

export interface PipelineStateStore {
  find(runId: string): Promise<PipelineExecution | null>
  pending(): Promise<readonly string[]>
  latest(sourceId: string): Promise<PipelineExecution | null>
  fxObservations(sourceId: string): Promise<readonly FxObservation[]>
  reviewedModels(
    sourceId: string,
    runId: string,
  ): Promise<
    readonly { readonly logicalKey: string; readonly payload: Readonly<Record<string, unknown>> }[]
  >
  previousRun(
    sourceId: string,
    runId: string,
  ): Promise<{
    readonly recordCount: number
    readonly priceCount: number
    readonly logicalKeys: readonly string[]
    readonly rawHashes: readonly string[]
  } | null>
  claim(runId: string, token: string, now: Date, until: Date): Promise<boolean>
  save(execution: PipelineExecution, token?: string): Promise<void>
  event(
    runId: string,
    requestId: string,
    code: string,
    details: Readonly<Record<string, unknown>>,
    now: Date,
  ): Promise<void>
  policy(sourceKey: string): Promise<SourcePipelinePolicy | null>
  savePolicy(policy: SourcePipelinePolicy, actorUserId: string, now: Date): Promise<void>
}

export interface PublishedManifestStore {
  head(): Promise<{ readonly manifest: PublishedDataManifest | null; readonly generation: number }>
  generation(): Promise<number>
  current(): Promise<PublishedDataManifest | null>
  find(snapshotId: string): Promise<PublishedDataManifest | null>
  /** 불변 자료 저장과 current의 generation 비교를 같은 transaction에서 수행합니다. */
  publish(manifest: PublishedDataManifest, expectedGeneration: number): Promise<boolean>
  select(
    snapshotId: string,
    expectedGeneration: number,
    actorUserId: string,
    now: Date,
  ): Promise<boolean>
  assertReadable(asset: PublishedDataAsset, now: Date): Promise<PublishedDataAsset['rights']>
}

export interface PublicAssetReader {
  read(): Promise<readonly PublishedDataAsset[]>
}
