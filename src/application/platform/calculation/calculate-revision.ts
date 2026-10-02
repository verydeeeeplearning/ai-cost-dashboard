import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { DECISION_ENGINE_VERSION, engineVersionOf } from '@/application/engine-version'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { toResultDocument } from '@/application/mappers/result-document'
import type { Hasher } from '@/application/ports/hasher'
import type { ReferenceDataRepository } from '@/application/ports/reference-data-repository'
import type {
  CatalogMetadata,
  CatalogMetadataReader,
} from '@/application/platform/ports/catalog-metadata'
import type { RunInsert } from '@/application/platform/ports/project-repositories'
import type { HardwareSources } from '@/application/scenario/hardware-references'
import {
  prepareScenario,
  type PreparedScenario,
  type ScenarioDependencies,
} from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import type { ReportDto } from '@/application/dtos/report'
import { completenessOf } from '@/domain/platform/calculations/completeness'
import type { CalculationManifest } from '@/domain/platform/calculations/manifest'
import { comparisonBasisOf } from './comparison-basis'
import type { ResolvedReferences } from './resolve-calculation-references'
import { resultHashOf } from './result-hash'
import { resultSummaryOf } from './result-summary'

export interface CalculateRevisionRequest {
  readonly id: string
  readonly organizationId: string
  readonly revisionId: string
  readonly input: ScenarioInput
  /** 저장할 때 해석한 구체 참조다. 없으면 releaseId를 공개 버전으로 기록한다. */
  readonly references?: ResolvedReferences | null
  readonly requestedBy: string
  readonly requestId: string
  readonly createdAt: Date
}

/** 하드웨어 대안의 벤치마크 저장소는 브라우저 계산과 같은 번들 스냅숏을 사용해야 같은 결과를 만든다. */
export interface CalculateRevisionDependencies
  extends HardwareSources, Pick<ScenarioDependencies, 'modelPerformance' | 'performanceContext'> {
  readonly referenceData: ReferenceDataRepository
  readonly hasher: Hasher
  readonly catalogMetadata: CatalogMetadataReader
  /** 단조 증가하는 경과 시간이며, 테스트에서는 가짜 시계를 사용한다. */
  readonly timer: { nowMs(): number }
  readonly commitSha?: string | null
  readonly reportBuilder?: (prepared: PreparedScenario) => ReportDto
}

export type CalculatedRun = RunInsert & { readonly manifest: CalculationManifest }

/** DB 기준정보로 다시 계산하고, 성공과 실패를 모두 실행 기록으로 반환한다. */
export class CalculateRevision {
  constructor(private readonly dependencies: CalculateRevisionDependencies) {}

  async execute(request: CalculateRevisionRequest): Promise<CalculatedRun> {
    const started = this.dependencies.timer.nowMs()
    let metadata: CatalogMetadata | null = null
    let prepared: PreparedScenario | null = null
    try {
      metadata = await this.dependencies.catalogMetadata.get(request.input.releaseId)
      prepared = await prepareScenario(request.input, this.dependencies)
    } catch {
      return this.failed(request, 'PREPARE_ERROR', null, metadata, started)
    }

    try {
      const report = (this.dependencies.reportBuilder ?? reportOf)(prepared)
      const document = toResultDocument(report, request.input)
      const [resultHash, comparisonBasis] = await Promise.all([
        resultHashOf(document, this.dependencies.hasher),
        comparisonBasisOf(prepared, report, this.dependencies.hasher),
      ])
      return {
        ...this.base(request, prepared, metadata, started),
        status: 'completed',
        completeness: completenessOf(document.selected),
        resultDocument: document,
        resultSchemaVersion: document.version,
        resultHash,
        resultSummary: resultSummaryOf(document),
        comparisonBasis,
        resultSizeBytes: new TextEncoder().encode(canonicalJson(document)).byteLength,
        failureCode: null,
      }
    } catch {
      return this.failed(request, 'CALCULATION_ERROR', prepared, metadata, started)
    }
  }

  private failed(
    request: CalculateRevisionRequest,
    failureCode: 'PREPARE_ERROR' | 'CALCULATION_ERROR',
    prepared: PreparedScenario | null,
    metadata: CatalogMetadata | null,
    started: number,
  ): CalculatedRun {
    return {
      ...this.base(request, prepared, metadata, started),
      status: 'failed',
      completeness: null,
      resultDocument: null,
      resultSchemaVersion: null,
      resultHash: null,
      resultSummary: null,
      comparisonBasis: null,
      resultSizeBytes: null,
      failureCode,
    }
  }

  private base(
    request: CalculateRevisionRequest,
    prepared: PreparedScenario | null,
    metadata: CatalogMetadata | null,
    started: number,
  ) {
    const inputHash = prepared?.record.inputHash ?? null
    const manifest = manifestOf(request, prepared, metadata, this.dependencies.commitSha)
    return {
      id: request.id,
      organizationId: request.organizationId,
      revisionId: request.revisionId,
      calculationKey: prepared?.record.runId ?? null,
      manifest,
      engineVersion: prepared?.record.engineVersion ?? engineVersionOf(request.input),
      engineArtifactHash: manifest.engineArtifactHash,
      catalogReleaseId: request.input.releaseId,
      inputHash,
      durationMs: Math.max(0, Math.round(this.dependencies.timer.nowMs() - started)),
      requestedBy: request.requestedBy,
      createdAt: request.createdAt,
      requestId: request.requestId,
    } as const
  }
}

function manifestOf(
  request: CalculateRevisionRequest,
  prepared: PreparedScenario | null,
  metadata: CatalogMetadata | null,
  commitSha: string | null | undefined,
): CalculationManifest {
  const releaseId = request.input.releaseId
  return {
    scenarioRevisionId: request.revisionId,
    catalogReleaseId: releaseId,
    publicReleaseId: request.references?.publicReleaseId ?? releaseId,
    contractReleaseId: request.references?.contractReleaseId ?? null,
    resolvedReferenceRevisionIds:
      metadata === null ? [] : [`release:${releaseId}@${metadata.contentHash}`],
    engineVersion: prepared?.record.engineVersion ?? engineVersionOf(request.input),
    engineArtifactHash: commitSha?.trim() || 'development',
    exchangeRateRevisionId:
      prepared?.conversion === undefined || prepared === null
        ? null
        : (request.input.references?.exchangeRateRevisionId ??
          (request.input.exchangeRate === undefined
            ? `release:${releaseId}#${prepared.conversion.rate.to}`
            : 'user-input')),
    valuationDate:
      engineVersionOf(request.input) === DECISION_ENGINE_VERSION &&
      request.input.references !== undefined
        ? request.input.references.valuationDate
        : (prepared?.record.priceAsOf ?? 'unavailable'),
    projectionPolicy: 'constant_at_valuation',
    inputHash: prepared?.record.inputHash ?? null,
  }
}
