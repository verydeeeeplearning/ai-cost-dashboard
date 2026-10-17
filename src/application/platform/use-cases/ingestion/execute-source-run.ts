import type { ByteHasher, Hasher } from '@/application/ports/hasher'
import type { Clock } from '@/application/ports/clock'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { normalizeBenchmarkRows } from '@/application/platform/catalog/normalize-benchmark-rows'
import { normalizeFxRows } from '@/application/platform/catalog/normalize-fx-rows'
import { normalizeModelRows } from '@/application/platform/catalog/normalize-model-rows'
import { normalizeModelPerformanceRows } from '@/application/platform/catalog/normalize-model-performance-rows'
import {
  normalizeMappedPriceRow,
  MODEL_PRICE_DIMENSIONS,
} from '@/application/platform/catalog/normalize-price-record'
import type { IngestionRunDto } from '@/application/platform/dtos/ingestion-run'
import type {
  FxRevisionCreator,
  FxRevisionPayload,
} from '@/application/platform/ports/fx-revisions'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  CandidateRecord,
  IngestionRunRecord,
  RunCheckpoint,
  RunLease,
  PublishedModelMapping,
} from '@/application/platform/ports/ingestion'
import {
  SourceConnectorError,
  type SourceConnectorResolver,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type {
  IngestionTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { allowsZipEvidence, sourceEvidenceLimit } from '@/domain/platform/catalog/source-evidence'

/** 요청 1건이 수집에 사용하는 시간 예산(240초)이다. Vercel 함수 제한(300초) 안에서 상태 저장 시간을 남긴다. */
export const INGESTION_TIME_BUDGET_MS = 240_000
/** lease의 유효 시간이다. 페이지를 확정할 때마다 연장하며, 프로세스가 종료되면 이 시간 뒤에 재개할 수 있다. */
export const INGESTION_LEASE_MS = 60_000
/** 다음 페이지를 시작하려면 남아 있어야 하는 시간이다. 요청 제한 20초와 정규화·저장 시간을 포함한다. */
export const INGESTION_PAGE_RESERVE_MS = 30_000

export interface ExecuteSourceRunDependencies {
  readonly unitOfWork: UnitOfWork<IngestionTransactionalPorts>
  readonly connectors: SourceConnectorResolver
  readonly ids: IdGenerator
  readonly hasher: Hasher & ByteHasher
  readonly clock: Clock
  /** 시간 예산이다. 시험은 짧은 값을 사용한다. */
  readonly budgetMs?: number
}

type FinishStatus = 'completed' | 'partial' | 'failed'

interface PreparedCandidate {
  readonly kind: CandidateRecord['kind']
  readonly logicalKey: string
  readonly contentHash: string
  readonly payload: Readonly<Record<string, unknown>>
  readonly issues: CandidateRecord['issues']
  readonly rowLocation: string
  /** 차단 문제가 없는 fx 후보의 개정 내용 해시다. 다른 후보는 undefined다. */
  readonly fxRevisionHash?: string
}

export function ingestionRunDto(run: IngestionRunRecord): IngestionRunDto {
  return {
    runId: run.id,
    sourceId: run.sourceId,
    status: run.status,
    pageCount: run.pageCount,
    recordCount: run.recordCount,
    lastErrorCode: run.lastErrorCode,
  }
}

/**
 * 수집 실행 1개를 lease와 체크포인트로 진행한다(UC17). 외부 페이지 조회와 정규화는 DB 트랜잭션 밖에서 수행하고, 페이지의
 * 원문 근거, 후보, 다음 커서는 한 트랜잭션에서 확정한다. 시간 예산이 부족하면 확정한 페이지까지 partial로 종료하고,
 * 재개는 저장한 커서부터 진행한다. 수집 실패는 현재 가격 포인터를 바꾸지 않는다.
 */
export class ExecuteSourceRun {
  constructor(private readonly dependencies: ExecuteSourceRunDependencies) {}

  /** deadline을 주면 시간 예산과 deadline 중 이른 시각까지만 진행한다. 일일 수집은 요청 전체의 마감 시각을 전달한다. */
  async execute(
    context: RequestContext,
    runId: string,
    options: { readonly deadline?: Date } = {},
  ): Promise<IngestionRunDto> {
    const { unitOfWork, connectors, ids } = this.dependencies
    const deadline = Math.min(
      this.now().getTime() + (this.dependencies.budgetMs ?? INGESTION_TIME_BUDGET_MS),
      options.deadline?.getTime() ?? Number.POSITIVE_INFINITY,
    )
    let lease: RunLease = { token: ids.next(), until: this.leaseUntil() }
    const started = await unitOfWork.run(async (tx) => {
      const run = await tx.ingestion.findRun(runId)
      if (run === null) throw new PlatformError('NOT_FOUND')
      if (run.status === 'completed') return { run, checkpoint: null, source: null }
      const source = await tx.ingestion.findSource(run.sourceId)
      if (source === null) throw new PlatformError('INTEGRITY_VIOLATION')
      if (
        run.scope.kind === 'organization' &&
        context.actor.kind !== 'user' &&
        !(
          context.actor.kind === 'system' &&
          context.actor.source === 'catalog_cron' &&
          run.trigger === 'schedule' &&
          source.enabled &&
          source.kind === 'model_performance' &&
          source.connectorType === 'artificial-analysis-free'
        )
      )
        throw new PlatformError('FORBIDDEN')
      const checkpoint = await tx.ingestion.acquireLease(runId, lease, this.now())
      if (checkpoint === null)
        throw new PlatformError('INGESTION_RUN_IN_PROGRESS', undefined, {
          details: { runId },
        })
      return { run, checkpoint, source }
    })
    const { run, source } = started
    if (started.checkpoint === null || source === null) return ingestionRunDto(run)

    let checkpoint: RunCheckpoint = started.checkpoint
    const connector = connectors.connectorFor(source)
    if (connector === null || connector.parserVersion !== run.parserVersion)
      return this.finish(context, run, lease, checkpoint, 'failed', 'PARSER_CHANGED')
    const scheduledPrivate =
      run.scope.kind === 'organization' &&
      context.actor.kind === 'system' &&
      context.actor.source === 'catalog_cron'
    const readContext =
      run.scope.kind === 'public'
        ? { kind: 'public' as const }
        : {
            kind: 'organization' as const,
            organizationId: run.scope.organizationId,
            actorUserId: context.actor.kind === 'user' ? context.actor.userId : '',
          }
    let mappings: readonly PublishedModelMapping[] | undefined

    for (;;) {
      if (this.now().getTime() + INGESTION_PAGE_RESERVE_MS > deadline)
        return this.finish(context, run, lease, checkpoint, 'partial', 'TIME_BUDGET_EXCEEDED')
      let page: SourcePage
      try {
        page = await connector.fetchPage(checkpoint.cursor)
        if (
          page.evidence.bytes.byteLength >
          sourceEvidenceLimit(
            source.kind,
            source.connectorType,
            page.evidence.sourceUrl,
            page.evidence.contentType,
          )
        )
          throw new SourceConnectorError(
            'SOURCE_RESPONSE_TOO_LARGE',
            '원문 보관 크기 한도를 초과했다.',
            false,
          )
        if (
          page.evidence.contentType === 'application/zip' &&
          !allowsZipEvidence(source.kind, source.connectorType, page.evidence.sourceUrl)
        )
          throw new SourceConnectorError(
            'SOURCE_ZIP_NOT_ALLOWED',
            '허용하지 않은 출처의 ZIP 원문이다.',
            false,
          )
      } catch (error) {
        const code =
          error instanceof SourceConnectorError
            ? error.code === 'SOURCE_HTTP_ERROR' && !error.retryable
              ? 'SOURCE_HTTP_PERMANENT'
              : error.code
            : 'SOURCE_UNEXPECTED_ERROR'
        return this.finish(
          context,
          run,
          lease,
          checkpoint,
          checkpoint.pageCount > 0 ? 'partial' : 'failed',
          code,
        )
      }
      if (
        mappings === undefined &&
        ((page.modelRows?.length ?? 0) > 0 ||
          (page.modelPerformanceRows?.length ?? 0) > 0 ||
          page.rows.some(({ values }) => MODEL_PRICE_DIMENSIONS.includes(values.dimension)))
      )
        mappings = await unitOfWork.run((tx) =>
          scheduledPrivate
            ? tx.ingestion.scheduledModelMappings(run.id)
            : tx.ingestion.modelMappings(
                run.sourceId,
                run.modelMappingReleaseId ?? null,
                readContext,
                run.modelMappingAliasIds,
              ),
        )
      const rawHash = await this.dependencies.hasher.sha256HexOfBytes(page.evidence.bytes)
      const prepared = await this.prepare(page, run, mappings ?? [], rawHash)
      const next: RunCheckpoint = {
        cursor: page.nextCursor,
        pageCount: checkpoint.pageCount + 1,
        recordCount: checkpoint.recordCount + prepared.length,
      }
      const renewed: RunLease = { token: lease.token, until: this.leaseUntil() }
      const committed = await unitOfWork.run(async (tx) => {
        if (!(await tx.ingestion.commitCheckpoint(runId, renewed, next, this.now()))) return false
        const evidence = await tx.ingestion.addEvidence({
          id: ids.next(),
          sourceId: run.sourceId,
          runId,
          scope: run.scope,
          sourceUrl: page.evidence.sourceUrl,
          pageIndex: checkpoint.pageCount,
          rawHash,
          byteLength: page.evidence.bytes.byteLength,
          contentType: page.evidence.contentType,
          observedAt: page.evidence.observedAt,
          parserVersion: run.parserVersion,
          bytes: page.evidence.bytes,
          safeResponseMetadata: page.evidence.metadata,
        })
        await tx.ingestion.addCandidates(
          prepared.map((candidate) => ({
            id: ids.next(),
            sourceId: run.sourceId,
            runId,
            evidenceId: evidence.id,
            scope: run.scope,
            kind: candidate.kind,
            logicalKey: candidate.logicalKey,
            contentHash: candidate.contentHash,
            payload: candidate.payload,
            issues: candidate.issues,
            rowLocation: candidate.rowLocation,
          })),
        )
        await this.addFxRevisions(context, run, evidence.id, prepared, tx)
        return true
      })
      if (!committed)
        throw new PlatformError('INGESTION_RUN_IN_PROGRESS', undefined, { details: { runId } })
      lease = renewed
      checkpoint = next
      if (page.listComplete === false)
        return this.finish(context, run, lease, checkpoint, 'partial', 'SOURCE_LIST_INCOMPLETE')
      if (next.cursor === null)
        return this.finish(context, run, lease, checkpoint, 'completed', null)
    }
  }

  private now(): Date {
    return new Date(this.dependencies.clock.now())
  }

  private leaseUntil(): Date {
    return new Date(this.now().getTime() + INGESTION_LEASE_MS)
  }

  /**
   * 검증한 fx 후보를 참고 fx 개정으로 추가한다(UC28). 가격 현재 포인터는 바꾸지 않고, 같은 기준일·값의 개정이 이미
   * 있으면 추가하지 않는다. 새 개정이 있으면 같은 트랜잭션에 감사 기록을 남긴다.
   */
  private async addFxRevisions(
    context: RequestContext,
    run: IngestionRunRecord,
    evidenceId: string,
    prepared: readonly PreparedCandidate[],
    tx: IngestionTransactionalPorts,
  ): Promise<void> {
    const verified = prepared.filter(({ fxRevisionHash }) => fxRevisionHash !== undefined)
    if (verified.length === 0) return
    const createdBy: FxRevisionCreator =
      context.actor.kind === 'user'
        ? { kind: 'user', userId: context.actor.userId }
        : { kind: 'system', source: 'catalog_cron' }
    const createdAt = this.now()
    const created = await tx.fxRevisions.addVerified(
      verified.map((candidate) => ({
        id: this.dependencies.ids.next(),
        scope: run.scope,
        logicalKey: candidate.logicalKey,
        payload: candidate.payload as unknown as FxRevisionPayload,
        contentHash: candidate.fxRevisionHash!,
        evidenceIds: [evidenceId],
        createdBy,
        createdAt,
      })),
    )
    if (created === 0) return
    await recordAuditEvent(
      { ...context, now: createdAt },
      {
        organizationId: run.scope.kind === 'public' ? null : run.scope.organizationId,
        action: 'fx.revisions_created',
        targetId: run.id,
        details: { sourceId: run.sourceId, created },
      },
      tx.audit,
    )
  }

  /**
   * 가격 행(UC46), 벤치마크 측정 행(UC27), 환율 행(UC28)을 정규화하고 내용 해시를 계산한다. 원문 위치가 없는 가격 행은
   * 행 번호를 위치로 사용한다. 환율 행의 기준일은 원문을 받은 날짜(UTC)보다 뒤일 수 없다.
   */
  private async prepare(
    page: SourcePage,
    run: IngestionRunRecord,
    mappings: readonly PublishedModelMapping[],
    rawHash: string,
  ): Promise<readonly PreparedCandidate[]> {
    const normalized = [
      ...normalizeModelPerformanceRows(page.modelPerformanceRows ?? [], run, mappings, rawHash),
      ...normalizeModelRows(
        page.modelRows ?? [],
        run.sourceId,
        mappings,
        run.modelMappingReleaseId ?? null,
      ),
      ...page.rows.map((row) => {
        const candidate = normalizeMappedPriceRow(
          row,
          run.sourceId,
          mappings,
          run.modelMappingReleaseId ?? null,
        )
        return {
          kind: 'price' as const,
          logicalKey: candidate.logicalKey,
          payload: candidate.payload as unknown as Readonly<Record<string, unknown>>,
          issues: candidate.issues,
          rowLocation: row.location ?? `행 ${row.rowNumber}`,
        }
      }),
      ...normalizeBenchmarkRows(page.benchmarkRows ?? []).candidates.map((candidate) => ({
        kind: 'throughput' as const,
        logicalKey: candidate.logicalKey,
        payload: candidate.payload as unknown as Readonly<Record<string, unknown>>,
        issues: candidate.issues,
        rowLocation: candidate.rowLocation,
      })),
      ...normalizeFxRows(page.fxRows ?? [], {
        today: page.evidence.observedAt.toISOString().slice(0, 10),
      }).map((candidate) => ({
        kind: 'fx' as const,
        logicalKey: candidate.logicalKey,
        payload: candidate.payload as unknown as Readonly<Record<string, unknown>>,
        issues: candidate.issues,
        rowLocation: candidate.rowLocation,
      })),
    ]
    const prepared: PreparedCandidate[] = []
    for (const candidate of normalized) {
      const verifiedFx =
        candidate.kind === 'fx' && candidate.issues.every(({ severity }) => severity !== 'blocking')
      prepared.push({
        ...candidate,
        ...(candidate.kind === 'model' || candidate.kind === 'model_performance'
          ? {
              logicalKey:
                candidate.kind +
                ':' +
                (await contentHash({ identity: candidate.logicalKey }, this.dependencies.hasher)),
            }
          : {}),
        contentHash: await contentHash(
          { payload: candidate.payload, issues: candidate.issues },
          this.dependencies.hasher,
        ),
        ...(verifiedFx
          ? { fxRevisionHash: await contentHash(candidate.payload, this.dependencies.hasher) }
          : {}),
      })
    }
    return prepared
  }

  private async finish(
    context: RequestContext,
    run: IngestionRunRecord,
    lease: RunLease,
    checkpoint: RunCheckpoint,
    status: FinishStatus,
    errorCode: string | null,
  ): Promise<IngestionRunDto> {
    const finishedAt = this.now()
    return this.dependencies.unitOfWork.run(async (tx) => {
      const finished = await tx.ingestion.finishRun(run.id, {
        status,
        pageCount: checkpoint.pageCount,
        recordCount: checkpoint.recordCount,
        lastErrorCode: errorCode,
        finishedAt,
        leaseToken: lease.token,
      })
      if (!finished)
        throw new PlatformError('INGESTION_RUN_IN_PROGRESS', undefined, {
          details: { runId: run.id },
        })
      const common = {
        sourceId: run.sourceId,
        pages: checkpoint.pageCount,
        records: checkpoint.recordCount,
      }
      await recordAuditEvent(
        { ...context, now: finishedAt },
        {
          organizationId: run.scope.kind === 'public' ? null : run.scope.organizationId,
          action: `ingestion.${status}`,
          targetId: run.id,
          details: status === 'completed' ? common : { ...common, errorCode: errorCode ?? '' },
        },
        tx.audit,
      )
      return {
        runId: run.id,
        sourceId: run.sourceId,
        status,
        pageCount: checkpoint.pageCount,
        recordCount: checkpoint.recordCount,
        lastErrorCode: errorCode,
      }
    })
  }
}
