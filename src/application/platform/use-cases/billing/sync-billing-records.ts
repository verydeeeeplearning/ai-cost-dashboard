import type { ByteHasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { BillingImportDetailDto } from '@/application/platform/dtos/billing'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  BillingApiConnector,
  BillingApiPage,
  BillingApiProvider,
  BillingConnectionRecord,
  BillingConnectionRegistry,
} from '@/application/platform/ports/billing-connections'
import type { RawBillingRow } from '@/application/platform/ports/billing-file-parser'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireBillingConnection } from './billing-connections'
import { billingImportDetail } from './billing-import-detail'
import {
  draftBillingImport,
  requireRecordCapacity,
  storeBillingImport,
} from './billing-import-store'

/** 1회 동기화의 최대 기간(일)이다. */
export const MAX_SYNC_DAYS = 31
/** 1회 동기화의 최대 쪽 수다. */
export const MAX_SYNC_PAGES = 100
const DAY_MS = 86_400_000
const DATE = /^\d{4}-\d{2}-\d{2}$/

export interface SyncBillingRecordsInput {
  readonly start: string
  readonly end: string
  readonly recordKind: 'cost' | 'usage'
  /** 요청할 때 확인한 연결 버전이다. 활성·차원이 그 뒤에 바뀌었으면 수집하지 않는다. */
  readonly expectedVersion: number
}

const invalid = (path: string, code: string, message: string) =>
  new PlatformError('VALIDATION_FAILED', message, { fieldErrors: [{ path, code, message }] })

function dayOf(text: string): number | null {
  if (!DATE.test(text)) return null
  const time = Date.parse(`${text}T00:00:00.000Z`)
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== text ? null : time
}

/** 기간은 [start, end) UTC 날짜이고 31일 이하이며, 종료일은 요청일 다음 날까지다. */
function validateRange(input: SyncBillingRecordsInput, now: Date): void {
  const start = dayOf(input.start)
  const end = dayOf(input.end)
  if (start === null || end === null || end <= start)
    throw invalid('start', 'INVALID_RANGE', '시작일이 종료일보다 앞선 YYYY-MM-DD 기간이어야 한다')
  if ((end - start) / DAY_MS > MAX_SYNC_DAYS)
    throw invalid('end', 'RANGE_TOO_LONG', `한 번에 ${MAX_SYNC_DAYS}일까지 수집한다`)
  const tomorrow = Math.floor(now.getTime() / DAY_MS) * DAY_MS + DAY_MS
  if (end > tomorrow) throw invalid('end', 'FUTURE_DATE', '종료일은 요청일 다음 날까지다')
}

/** 수집할 수 있는 연결인지 확인한다. */
function requireSyncable(
  connection: BillingConnectionRecord,
  input: SyncBillingRecordsInput,
): void {
  if (connection.version !== input.expectedVersion)
    throw new PlatformError('BILLING_CONNECTION_CONFLICT', undefined, {
      details: { version: connection.version },
    })
  if (!connection.enabled)
    throw invalid('connectionId', 'CONNECTION_DISABLED', '꺼진 연결은 수집하지 않는다')
}

/**
 * 청구 연결의 비용 또는 사용량을 공급업체 API에서 읽어 미리보기 배치로 저장한다(UC34, M4). 먼저 권한·버전·활성
 * 여부를 확인하고, 공급업체 요청은 DB 트랜잭션 밖에서 모든 쪽을 읽는다. 다음으로 한 트랜잭션에서 쪽별 원문 근거,
 * 수집 실행, 배치, 행, 감사 기록을 저장한다. 중간 쪽이 실패하면 아무것도 저장하지 않고 연결에 오류 코드만 기록한다.
 * 저장한 배치는 CSV 배치와 같이 M7로 확정해야 현재 실적이 되며, 같은 원문을 다시 수집하면 기존 배치를 반환한다.
 */
export class SyncBillingRecords {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>
      readonly registry: BillingConnectionRegistry
      readonly connectors: Readonly<Record<BillingApiProvider, BillingApiConnector>>
      readonly ids: IdGenerator
      readonly hasher: ByteHasher
    },
  ) {}

  async execute(
    context: RequestContext,
    connectionId: string,
    input: SyncBillingRecordsInput,
  ): Promise<BillingImportDetailDto> {
    validateRange(input, context.now)
    const { unitOfWork } = this.dependencies
    const connection = await unitOfWork.run(async (tx) => {
      const record = await requireBillingConnection(tx, context, connectionId, 'billing.manage')
      requireSyncable(record, input)
      return record
    })
    if (!this.dependencies.registry.liveSyncAllowed())
      throw new PlatformError(
        'PLATFORM_NOT_CONFIGURED',
        '이 배포에서는 공급업체 비용 API를 수집하지 않는다.',
      )
    let pages: readonly BillingApiPage[]
    try {
      pages = await this.fetchAll(connection, input)
    } catch (error) {
      if (!(error instanceof SourceConnectorError)) throw error
      await unitOfWork.run((tx) =>
        tx.billingConnections.recordCheck(connection.id, {
          at: context.now,
          success: false,
          errorCode: error.code,
        }),
      )
      throw new PlatformError('BILLING_SOURCE_UNAVAILABLE', undefined, {
        details: { sourceCode: error.code, retryable: error.retryable },
      })
    }
    const rows = pages
      .flatMap((page) => page.rows)
      .map((row, index): RawBillingRow => ({ ...row, rowNumber: index + 1 }))
    const draft = draftBillingImport(rows)
    const pageHashes = await Promise.all(
      pages.map((page) => this.dependencies.hasher.sha256HexOfBytes(page.bytes)),
    )
    const fileHash = await this.dependencies.hasher.sha256HexOfBytes(
      new TextEncoder().encode(pageHashes.join('\n')),
    )
    return unitOfWork.run((tx) =>
      this.store(tx, context, { connectionId, input, pages, pageHashes, fileHash, draft }),
    )
  }

  private async fetchAll(
    connection: BillingConnectionRecord,
    input: SyncBillingRecordsInput,
  ): Promise<readonly BillingApiPage[]> {
    const connector = this.dependencies.connectors[connection.provider]
    const pages: BillingApiPage[] = []
    let page: string | null = null
    do {
      if (pages.length >= MAX_SYNC_PAGES)
        throw new SourceConnectorError(
          'SOURCE_PAGE_LIMIT',
          `한 번에 ${MAX_SYNC_PAGES}쪽까지 수집한다. 기간을 줄인다.`,
          false,
        )
      const fetched: BillingApiPage = await connector.fetchPage({
        alias: connection.alias,
        provider: connection.provider,
        externalAccountId: connection.externalAccountId,
        recordKind: input.recordKind,
        start: input.start,
        end: input.end,
        dimensions: connection.allowedDimensions,
        page,
      })
      pages.push(fetched)
      page = fetched.nextPage
    } while (page !== null)
    return pages
  }

  private async store(
    tx: BillingTransactionalPorts,
    context: RequestContext,
    fetched: {
      readonly connectionId: string
      readonly input: SyncBillingRecordsInput
      readonly pages: readonly BillingApiPage[]
      readonly pageHashes: readonly string[]
      readonly fileHash: string
      readonly draft: ReturnType<typeof draftBillingImport>
    },
  ): Promise<BillingImportDetailDto> {
    // 수집하는 동안 연결이 바뀌었을 수 있으므로, 권한과 버전을 같은 트랜잭션에서 다시 확인한다.
    const connection = await requireBillingConnection(
      tx,
      context,
      fetched.connectionId,
      'billing.manage',
      true,
    )
    requireSyncable(connection, fetched.input)
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const { organizationId } = connection
    const { input, draft } = fetched
    const scope = { kind: 'organization', organizationId } as const
    const dedupKey = `billing-sync:${connection.id}:${input.recordKind}:${input.start}:${input.end}:${fetched.fileHash}`
    const existing = await tx.ingestion.findRunByDedupKey(dedupKey)
    if (existing !== null) {
      const stored = await tx.billing.findImportByRun(organizationId, existing.id)
      if (stored === null) throw new PlatformError('INTEGRITY_VIOLATION')
      return billingImportDetail(tx, stored, { duplicate: true })
    }
    await requireRecordCapacity(tx, organizationId, draft.records.length)
    const parserVersion = `${connection.provider}-billing/1`
    const runId = this.dependencies.ids.next()
    await tx.ingestion.insertRun({
      id: runId,
      sourceId: connection.sourceId,
      scope,
      trigger: 'manual',
      dedupKey,
      parserVersion,
      status: 'running',
      pageCount: 0,
      recordCount: 0,
      lastErrorCode: null,
      requestId: context.requestId,
      createdBy: context.actor.userId,
    })
    const evidenceIds: string[] = []
    for (const [index, page] of fetched.pages.entries()) {
      const evidence = await tx.ingestion.addEvidence({
        id: this.dependencies.ids.next(),
        sourceId: connection.sourceId,
        runId,
        scope,
        sourceUrl: page.evidenceUrl,
        pageIndex: index,
        rawHash: fetched.pageHashes[index]!,
        byteLength: page.bytes.byteLength,
        contentType: 'application/json',
        observedAt: page.observedAt,
        parserVersion,
        bytes: page.bytes,
        safeResponseMetadata: page.metadata,
      })
      evidenceIds.push(evidence.id)
    }
    const importId = await storeBillingImport(tx, context, this.dependencies.ids, {
      organizationId,
      draft,
      sourceId: connection.sourceId,
      runId,
      evidenceId: evidenceIds[0]!,
      connectionId: connection.id,
      provider: connection.provider,
      sourceKind: 'api',
      fileHash: fetched.fileHash,
      fileName: null,
    })
    await tx.ingestion.finishRun(runId, {
      status: 'completed',
      pageCount: fetched.pages.length,
      recordCount: draft.records.length,
      lastErrorCode: null,
      finishedAt: context.now,
    })
    await tx.billingConnections.recordCheck(connection.id, {
      at: context.now,
      success: true,
      errorCode: null,
    })
    await recordAuditEvent(
      context,
      {
        organizationId,
        action: 'billing.sync_completed',
        targetId: importId,
        details: {
          connectionId: connection.id,
          recordKind: input.recordKind,
          pages: fetched.pages.length,
          rows: draft.records.length,
        },
      },
      tx.audit,
    )
    const created = await tx.billing.findImport(organizationId, importId)
    if (created === null) throw new PlatformError('INTEGRITY_VIOLATION')
    return billingImportDetail(tx, created, { duplicate: false })
  }
}
