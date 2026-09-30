import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type {
  BillingImportDetailDto,
  BillingImportListDto,
} from '@/application/platform/dtos/billing'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import {
  billingImportDetail,
  billingImportSummary,
  requireBillingImport,
} from './billing-import-detail'

const MAX_IMPORTS = 50

/** 조직의 실적 배치 목록이다(UC36). 청구 관리 권한이 필요하며, 최근 배치부터 반환한다. */
export class ListBillingImports {
  constructor(private readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>) {}

  execute(
    context: RequestContext,
    organizationId: string,
    query: { readonly cursor: string | null; readonly limit?: number },
  ): Promise<BillingImportListDto> {
    return this.unitOfWork.run(async (tx) => {
      await requireOrganization(tx, context, organizationId, 'billing.manage')
      const page = await tx.billing.listImports(organizationId, {
        cursor: query.cursor,
        limit: Math.min(Math.max(query.limit ?? 20, 1), MAX_IMPORTS),
      })
      return { items: page.items.map(billingImportSummary), nextCursor: page.nextCursor }
    })
  }
}

/**
 * 실적 배치의 상세를 읽는다(UC36, M6). 같은 조직의 청구 관리자만 읽을 수 있고, 가격 발행자나 다른 조직 사용자는 배치의
 * 존재를 알 수 없다. 행은 cursor(마지막 행 번호) 다음부터 1쪽씩 읽는다.
 */
export class ReadBillingImport {
  constructor(private readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>) {}

  execute(
    context: RequestContext,
    importId: string,
    query: { readonly afterRow: number | null },
  ): Promise<BillingImportDetailDto> {
    return this.unitOfWork.run(async (tx) => {
      const record = await requireBillingImport(tx, context, importId, 'billing.manage')
      return billingImportDetail(tx, record, { duplicate: false, afterRow: query.afterRow })
    })
  }
}

/**
 * 미리보기 배치를 반려한다(UC38, M8). 사유(1~500자)를 기록하고, 행과 원문 근거는 삭제하지 않는다. 확정한 배치는 반려할
 * 수 없으며, 정정은 새 배치의 확정으로 한다.
 */
export class RejectBillingImport {
  constructor(private readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>) {}

  execute(
    context: RequestContext,
    importId: string,
    input: { readonly reason: string },
    transaction?: BillingTransactionalPorts | null,
  ): Promise<BillingImportDetailDto> {
    const run = <T>(work: (tx: BillingTransactionalPorts) => Promise<T>) =>
      transaction ? work(transaction) : this.unitOfWork.run(work)
    return run(async (tx) => {
      const reason = input.reason.trim()
      if (reason.length === 0 || reason.length > 500)
        throw new PlatformError('VALIDATION_FAILED', undefined, {
          fieldErrors: [{ path: 'reason', code: 'REQUIRED', message: '1~500자의 사유를 입력한다' }],
        })
      const found = await requireBillingImport(tx, context, importId, 'billing.manage')
      const record = await tx.billing.lockImport(found.organizationId, importId)
      if (record === null) throw new PlatformError('NOT_FOUND')
      if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
      if (record.status !== 'previewed')
        throw new PlatformError('BILLING_IMPORT_CONFLICT', '이미 확정하거나 반려한 배치다.', {
          details: { status: record.status },
        })
      await tx.billing.markRejected(record.id, {
        reason,
        by: context.actor.userId,
        at: context.now,
      })
      await recordAuditEvent(
        context,
        {
          organizationId: record.organizationId,
          action: 'billing.import_rejected',
          targetId: record.id,
          reason,
          details: { rows: record.rowCount },
        },
        tx.audit,
      )
      const rejected = await tx.billing.findImport(record.organizationId, record.id)
      if (rejected === null) throw new PlatformError('INTEGRITY_VIOLATION')
      return billingImportDetail(tx, rejected, { duplicate: false })
    })
  }
}
