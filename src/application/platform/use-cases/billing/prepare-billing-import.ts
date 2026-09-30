import type { ByteHasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { BillingImportDetailDto } from '@/application/platform/dtos/billing'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  BillingColumnMap,
  BillingFileParser,
} from '@/application/platform/ports/billing-file-parser'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import { billingImportDetail } from './billing-import-detail'
import {
  draftBillingImport,
  requireRecordCapacity,
  storeBillingImport,
  type BillingImportDraft,
} from './billing-import-store'

export const BILLING_CSV_PARSER_VERSION = 'billing-csv/1'
const PROVIDER = /^[a-z0-9][a-z0-9-]{0,39}$/

export interface BillingImportRequest {
  readonly organizationId: string
  /** 공급업체 이름(예를 들어 openai, anthropic, aws)이다. 소문자·숫자·하이픈만 사용한다. */
  readonly provider: string
  readonly fileName: string
  readonly bytes: Uint8Array
  readonly columnMap?: BillingColumnMap
}

/** 트랜잭션 밖에서 해석하고 검증한 파일이다. */
export interface PreparedBillingImport {
  readonly request: BillingImportRequest
  readonly fileHash: string
  readonly safeName: string
  readonly draft: BillingImportDraft
}

function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? ''
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  return (cleaned === '' ? 'billing.csv' : cleaned).slice(0, 200)
}

/**
 * 실적 파일을 미리보기 배치로 등록한다(UC35, M5). 파일 해석·정규화·합계는 트랜잭션 밖에서 계산하고, 원문 바이트·근거·
 * 배치·행·감사 기록은 한 트랜잭션에서 저장한다. 이 단계는 현재 실적 포인터를 바꾸지 않는다. 같은 조직이 같은 원문을
 * 다시 올리면 기존 배치를 반환한다.
 */
export class PrepareBillingImport {
  constructor(
    private readonly dependencies: {
      readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>
      readonly parser: BillingFileParser
      readonly ids: IdGenerator
      readonly hasher: ByteHasher
    },
  ) {}

  async prepare(request: BillingImportRequest): Promise<PreparedBillingImport> {
    if (!PROVIDER.test(request.provider))
      throw new PlatformError('VALIDATION_FAILED', undefined, {
        fieldErrors: [
          {
            path: 'provider',
            code: 'INVALID_PROVIDER',
            message: '공급업체 이름은 소문자·숫자·하이픈 40자 이하다',
          },
        ],
      })
    const parsed = this.dependencies.parser.parse({
      bytes: request.bytes,
      ...(request.columnMap === undefined ? {} : { columnMap: request.columnMap }),
    })
    return {
      request,
      fileHash: await this.dependencies.hasher.sha256HexOfBytes(request.bytes),
      safeName: safeFileName(request.fileName),
      draft: draftBillingImport(parsed.rows, parsed.rowErrors),
    }
  }

  execute(
    context: RequestContext,
    prepared: PreparedBillingImport,
    transaction?: BillingTransactionalPorts | null,
  ): Promise<BillingImportDetailDto> {
    if (transaction) return this.register(context, prepared, transaction)
    return this.dependencies.unitOfWork.run((tx) => this.register(context, prepared, tx))
  }

  private async register(
    context: RequestContext,
    prepared: PreparedBillingImport,
    tx: BillingTransactionalPorts,
  ): Promise<BillingImportDetailDto> {
    const { organizationId } = prepared.request
    const { draft } = prepared
    await requireOrganization(tx, context, organizationId, 'billing.manage', true)
    if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
    const sourceId = await tx.billing.ensureCsvSource(organizationId, this.dependencies.ids.next())
    const scope = { kind: 'organization', organizationId } as const
    const dedupKey = `billing-upload:org:${organizationId}:${prepared.fileHash}`
    const existing = await tx.ingestion.findRunByDedupKey(dedupKey)
    if (existing !== null) {
      const stored = await tx.billing.findImportByRun(organizationId, existing.id)
      if (stored === null) throw new PlatformError('INTEGRITY_VIOLATION')
      return billingImportDetail(tx, stored, { duplicate: true })
    }
    await requireRecordCapacity(tx, organizationId, draft.records.length)

    const runId = this.dependencies.ids.next()
    await tx.ingestion.insertRun({
      id: runId,
      sourceId,
      scope,
      trigger: 'manual_import',
      dedupKey,
      parserVersion: BILLING_CSV_PARSER_VERSION,
      status: 'running',
      pageCount: 0,
      recordCount: 0,
      lastErrorCode: null,
      requestId: context.requestId,
      createdBy: context.actor.userId,
    })
    const evidence = await tx.ingestion.addEvidence({
      id: this.dependencies.ids.next(),
      sourceId,
      runId,
      scope,
      sourceUrl: `upload:${prepared.safeName}`,
      pageIndex: 0,
      rawHash: prepared.fileHash,
      byteLength: prepared.request.bytes.byteLength,
      contentType: 'text/csv',
      observedAt: context.now,
      parserVersion: BILLING_CSV_PARSER_VERSION,
      bytes: prepared.request.bytes,
      safeResponseMetadata: { contentType: 'text/csv' },
    })
    const importId = await storeBillingImport(tx, context, this.dependencies.ids, {
      organizationId,
      draft,
      sourceId,
      runId,
      evidenceId: evidence.id,
      connectionId: null,
      provider: prepared.request.provider,
      sourceKind: 'csv',
      fileHash: prepared.fileHash,
      fileName: prepared.safeName,
    })
    await tx.ingestion.finishRun(runId, {
      status: 'completed',
      pageCount: 1,
      recordCount: draft.records.length,
      lastErrorCode: null,
      finishedAt: context.now,
    })
    await recordAuditEvent(
      context,
      {
        organizationId,
        action: 'billing.import_created',
        targetId: importId,
        details: {
          rows: draft.records.length,
          errors: draft.errorCount,
          fileHash: prepared.fileHash,
        },
      },
      tx.audit,
    )
    const created = await tx.billing.findImport(organizationId, importId)
    if (created === null) throw new PlatformError('INTEGRITY_VIOLATION')
    return billingImportDetail(tx, created, { duplicate: false })
  }
}
