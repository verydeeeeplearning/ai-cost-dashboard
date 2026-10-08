import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { BillingImportDetailDto } from '@/application/platform/dtos/billing'
import { PlatformError } from '@/application/platform/platform-errors'
import type { BillingCompleteness, BillingDatasetHead } from '@/application/platform/ports/billing'
import type {
  BillingTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { requireOrganization } from '@/application/platform/use-cases/organizations/require-organization'
import { planDatasetReplacement } from '@/domain/platform/billing/dataset-replacement'
import { billingImportDetail, datasetKeyOf, requireBillingImport } from './billing-import-detail'

export interface ConfirmBillingImportInput {
  /** 미리보기에서 확인한 파일 해시다. 다른 배치를 확정하지 않도록 비교한다. */
  readonly fileHash: string
  /** 미리보기에서 확인한, 겹치는 기간의 현재 배치 ID 목록이다. 없으면 빈 배열이다. */
  readonly expectedCurrentImportIds: readonly string[]
  /** 겹치는 기간의 현재 배치를 이 배치로 대체한다. 기본값은 대체하지 않음이다. */
  readonly replace?: boolean
  /** 확정에 포함할 행 번호다. 지정하면 부분 자료가 될 수 있다. */
  readonly selectedRows?: readonly number[]
}

const invalid = (path: string, code: string, message: string) =>
  new PlatformError('VALIDATION_FAILED', message, { fieldErrors: [{ path, code, message }] })

/**
 * 미리보기 배치를 확정하고 현재 실적 포인터를 전환한다(UC37, M7). 행 문제가 있으면 기본 확정은 거부하고, 사용자가 정상
 * 행만 선택하면 부분 자료로 확정한다. 포인터는 포함한 행이 있는 기간(일별은 UTC 날짜, 월별은 달)마다 만든다. 겹치는
 * 기간에 다른 배치가 있으면 대체를 명시해야 하고, 부분 자료는 완전한 자료를 대체하지 않는다. 이전 배치와 행은
 * 보존하므로, 같은 기간의 금액을 두 번 합산하지 않으면서 정정 이력을 유지한다.
 */
export class ConfirmBillingImport {
  constructor(private readonly unitOfWork: UnitOfWork<BillingTransactionalPorts>) {}

  execute(
    context: RequestContext,
    importId: string,
    input: ConfirmBillingImportInput,
    transaction?: BillingTransactionalPorts | null,
  ): Promise<BillingImportDetailDto> {
    const run = <T>(work: (tx: BillingTransactionalPorts) => Promise<T>) =>
      transaction ? work(transaction) : this.unitOfWork.run(work)
    return run(async (tx) => {
      const found = await requireBillingImport(tx, context, importId, 'billing.manage')
      await requireOrganization(tx, context, found.organizationId, 'billing.manage', true)
      const record = await tx.billing.lockImport(found.organizationId, importId)
      if (record === null) throw new PlatformError('NOT_FOUND')
      if (context.actor.kind !== 'user') throw new PlatformError('UNAUTHENTICATED')
      if (record.status !== 'previewed')
        throw new PlatformError('BILLING_IMPORT_CONFLICT', '이미 확정하거나 반려한 배치다.', {
          details: { status: record.status },
        })
      if (record.fileHash !== input.fileHash)
        throw invalid('fileHash', 'FILE_HASH_MISMATCH', '미리보기한 파일과 다른 배치다')

      const rows = await tx.billing.listAllRecords(record.organizationId, record.id)
      const validRows = new Set(rows.filter(({ valid }) => valid).map(({ rowNumber }) => rowNumber))
      let selected: readonly number[]
      if (input.selectedRows === undefined) {
        if (record.errorCount > 0)
          throw invalid(
            'selectedRows',
            'IMPORT_HAS_ERRORS',
            '행 오류가 있는 파일은 전체를 확정할 수 없다. 정상 행만 선택하면 부분 자료로 확정한다',
          )
        selected = [...validRows]
      } else {
        selected = [...new Set(input.selectedRows)]
        if (selected.length === 0 || selected.some((row) => !validRows.has(row)))
          throw invalid(
            'selectedRows',
            'SELECTED_ROW_INVALID',
            '문제가 없는 행만 1개 이상 선택한다',
          )
      }
      const completeness: BillingCompleteness =
        record.errorCount === 0 && selected.length === rows.length ? 'complete' : 'partial'
      const chosen = new Set(selected)
      const ranges = [
        ...new Map(
          rows
            .filter(({ rowNumber }) => chosen.has(rowNumber))
            .map(({ periodStart, periodEnd }) => [
              periodStart,
              { start: periodStart, end: periodEnd },
            ]),
        ).values(),
      ].sort((left, right) => left.start.localeCompare(right.start))

      const key = datasetKeyOf(record)
      const plan = planDatasetReplacement({
        ranges,
        heads: await tx.billing.lockOverlappingHeads(key, record.periodStart, record.periodEnd),
        completeness,
        replace: input.replace === true,
        expectedCurrentImportIds: input.expectedCurrentImportIds,
      })
      if (!plan.ok) throw replacementError(plan.reason, plan.currentImportIds)

      await tx.billing.setIncluded(record.id, selected)
      await tx.billing.markConfirmed(record.id, {
        completeness,
        by: context.actor.userId,
        at: context.now,
      })
      await tx.billing.deleteHeads(key, plan.removeRangeStarts)
      const heads = plan.create.map((range): BillingDatasetHead => ({
        ...key,
        rangeStart: range.start,
        rangeEnd: range.end,
        grain: record.grain,
        currentImportId: record.id,
        completeness,
        generation: range.generation,
      }))
      await tx.billing.insertHeads(heads)
      const confirmed = await tx.billing.findImport(record.organizationId, record.id)
      if (confirmed === null) throw new PlatformError('INTEGRITY_VIOLATION')
      if (tx.billingConfirmationSignals)
        await tx.billingConfirmationSignals.confirmed(context, {
          confirmedImport: confirmed,
          records: (await tx.billing.listAllRecords(record.organizationId, record.id)).filter(
            ({ included }) => included,
          ),
          heads,
          replacedImportIds: plan.replacedImportIds,
        })
      await recordAuditEvent(
        context,
        {
          organizationId: record.organizationId,
          action: 'billing.import_confirmed',
          targetId: record.id,
          details: {
            completeness,
            rows: selected.length,
            ranges: ranges.length,
            replacedImportIds: plan.replacedImportIds,
          },
        },
        tx.audit,
      )
      return billingImportDetail(tx, confirmed, { duplicate: false })
    })
  }
}

/** 대체 계획의 거부 사유를 API 오류로 바꾼다. 응답에는 겹치는 기간의 현재 배치 ID를 넣는다. */
function replacementError(
  reason: 'changed' | 'overlap' | 'partial_over_complete',
  currentImportIds: readonly string[],
): PlatformError {
  const details = { currentImportIds }
  if (reason === 'changed')
    return new PlatformError(
      'BILLING_IMPORT_CONFLICT',
      '미리보기 뒤 같은 기간의 현재 실적이 바뀌었다. 다시 확인한다.',
      { details },
    )
  return new PlatformError(
    'ACTUAL_SOURCE_OVERLAP',
    reason === 'overlap' ? undefined : '부분 자료는 같은 기간의 완전한 자료를 대체할 수 없다.',
    { details },
  )
}
