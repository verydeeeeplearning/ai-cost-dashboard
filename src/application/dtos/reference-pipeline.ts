export type {
  PublishedDataManifest,
  PublishedDataAsset,
  PipelineExecution,
} from '@/domain/reference-data/published-data-manifest'
export type { SourcePipelinePolicy } from '@/domain/reference-data/pipeline-policy'
import type { PipelineExecution } from '@/domain/reference-data/published-data-manifest'
import type { SourcePipelinePolicy } from '@/domain/reference-data/pipeline-policy'
import type { IngestionRunStatus } from '@/application/platform/ports/ingestion'
export interface SourcePipelineStatusDto {
  readonly sourceId: string | null
  readonly sourceKey: string
  readonly name: string
  readonly sourceUrls?: readonly string[]
  readonly policy: SourcePipelinePolicy | null
  readonly configured: boolean
  readonly lastCollectedAt: string | null
  readonly execution: PipelineExecution | null
  readonly collection?: {
    readonly runId: string
    readonly status: IngestionRunStatus
    readonly lastErrorCode: string | null
  } | null
  readonly holdReason?: string | null
  readonly freshness: {
    readonly status: 'current' | 'delayed' | 'never_checked'
    readonly nextCheckAt: string | null
  }
}
export interface InitialFxReviewDto {
  readonly digest: string
  readonly observations: readonly {
    readonly asOf: string
    readonly from: string
    readonly to: string
    readonly rate: string
    readonly provider: string
  }[]
  readonly evidence: readonly {
    readonly sourceUrl: string
    readonly rawHash: string
    readonly parserVersion: string
  }[]
  readonly rightsEvidence: string | null
}
