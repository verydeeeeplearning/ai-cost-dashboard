import type {
  BillingImportDetailDto,
  BillingImportSummaryDto,
  BillingRecordDto,
} from '@/application/platform/dtos/billing'
import { PlatformError } from '@/application/platform/platform-errors'
import type {
  BillingDatasetKey,
  BillingImportRecord,
  BillingRecordRow,
} from '@/application/platform/ports/billing'
import type { BillingTransactionalPorts } from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import type { PlatformAction } from '@/domain/platform/access/required-permission'

/** 미리보기 1쪽의 행 수다. */
export const BILLING_RECORD_PAGE_SIZE = 100

export function billingImportSummary(record: BillingImportRecord): BillingImportSummaryDto {
  return {
    id: record.id,
    provider: record.provider,
    externalAccountId: record.externalAccountId,
    sourceKind: record.sourceKind,
    recordKind: record.recordKind,
    costKind: record.costKind,
    grain: record.grain,
    periodStart: record.periodStart,
    periodEnd: record.periodEnd,
    fileName: record.fileName,
    fileHash: record.fileHash,
    status: record.status,
    completeness: record.completeness,
    rowCount: record.rowCount,
    errorCount: record.errorCount,
    validRowCount: record.validation.validRowCount,
    totals: record.validation.totals,
    createdAt: record.createdAt.toISOString(),
    confirmedAt: record.confirmedAt?.toISOString() ?? null,
    rejectedAt: record.rejectedAt?.toISOString() ?? null,
    rejectReason: record.rejectReason,
  }
}

export function billingRecordDto(row: BillingRecordRow): BillingRecordDto {
  return {
    rowNumber: row.rowNumber,
    sourceRecordId: row.sourceRecordId,
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    component: row.component,
    amount: row.amount,
    currency: row.currency,
    quantity: row.quantity,
    unit: row.unit,
    externalProjectId: row.externalProjectId,
    workspaceId: row.workspaceId,
    modelId: row.modelId,
    dimension: row.dimension,
    issues: row.issues,
    included: row.included,
  }
}

/** 배치의 자료 키다. 사용량은 비용 종류가 빈 문자열이다. */
export function datasetKeyOf(record: BillingImportRecord): BillingDatasetKey {
  return {
    organizationId: record.organizationId,
    provider: record.provider,
    externalAccountId: record.externalAccountId,
    recordKind: record.recordKind,
    costKind: record.costKind ?? '',
  }
}

/**
 * 실적 배치를 찾고 권한을 확인한다. 배치가 없거나 구성원이 아닌 조직의 배치는 존재를 알리지 않으므로 404다. 같은 조직의
 * 권한 부족은 403이다.
 */
export async function requireBillingImport(
  tx: BillingTransactionalPorts,
  context: RequestContext,
  importId: string,
  action: PlatformAction,
): Promise<BillingImportRecord> {
  const organizationId = await tx.billing.findImportOrganization(importId)
  if (organizationId === null) throw new PlatformError('NOT_FOUND')
  await requireOrganization(tx, context, organizationId, action)
  const record = await tx.billing.findImport(organizationId, importId)
  if (record === null) throw new PlatformError('NOT_FOUND')
  return record
}

/** 배치의 상세다. 행은 afterRow 다음부터 1쪽을 읽고, 미리보기 배치는 겹치는 현재 배치를 함께 반환한다. */
export async function billingImportDetail(
  tx: BillingTransactionalPorts,
  record: BillingImportRecord,
  options: { readonly duplicate: boolean; readonly afterRow?: number | null },
): Promise<BillingImportDetailDto> {
  const page = await tx.billing.listRecords(record.organizationId, record.id, {
    afterRow: options.afterRow ?? null,
    limit: BILLING_RECORD_PAGE_SIZE,
  })
  const heads =
    record.status === 'previewed'
      ? await tx.billing.findOverlappingHeads(
          datasetKeyOf(record),
          record.periodStart,
          record.periodEnd,
        )
      : []
  const previewed = record.status === 'previewed'
  return {
    import: billingImportSummary(record),
    duplicate: options.duplicate,
    records: page.items.map(billingRecordDto),
    nextCursor: page.nextCursor,
    overlap: {
      currentImportIds: [...new Set(heads.map(({ currentImportId }) => currentImportId))].sort(),
      includesComplete: heads.some(({ completeness }) => completeness === 'complete'),
    },
    confirmable: {
      complete: previewed && record.errorCount === 0,
      partial: previewed && record.validation.validRowCount > 0,
    },
  }
}
