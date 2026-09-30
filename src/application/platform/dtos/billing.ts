import type {
  BillingCompleteness,
  BillingImportStatus,
  BillingSourceKind,
  BillingTotals,
} from '@/application/platform/ports/billing'

/** 실적 배치의 요약이다. 원문 바이트와 키 원문은 포함하지 않는다. */
export interface BillingImportSummaryDto {
  readonly id: string
  readonly provider: string
  readonly externalAccountId: string
  readonly sourceKind: BillingSourceKind
  readonly recordKind: 'cost' | 'usage'
  readonly costKind: string | null
  readonly grain: 'day' | 'month'
  readonly periodStart: string
  readonly periodEnd: string
  readonly fileName: string | null
  readonly fileHash: string
  readonly status: BillingImportStatus
  readonly completeness: BillingCompleteness
  readonly rowCount: number
  readonly errorCount: number
  readonly validRowCount: number
  readonly totals: BillingTotals
  readonly createdAt: string
  readonly confirmedAt: string | null
  readonly rejectedAt: string | null
  readonly rejectReason: string | null
}

/** 미리보기의 행이다. 문제 코드와 행 번호를 함께 표시한다. */
export interface BillingRecordDto {
  readonly rowNumber: number
  readonly sourceRecordId: string
  readonly periodStart: string
  readonly periodEnd: string
  readonly component: string | null
  readonly amount: string | null
  readonly currency: string | null
  readonly quantity: string | null
  readonly unit: string | null
  readonly externalProjectId: string | null
  readonly workspaceId: string | null
  readonly modelId: string | null
  readonly dimension: string | null
  readonly issues: readonly { readonly field: string; readonly code: string }[]
  readonly included: boolean
}

export interface BillingImportDetailDto {
  readonly import: BillingImportSummaryDto
  /** 같은 원문을 다시 올려 기존 배치를 반환했으면 true다. */
  readonly duplicate: boolean
  readonly records: readonly BillingRecordDto[]
  readonly nextCursor: number | null
  /**
   * 미리보기 배치와 기간이 겹치는 현재 배치다. 확정 요청의 expectedCurrentImportIds로 그대로 전달하고, 목록이 비어 있지
   * 않으면 대체(replace)를 명시해야 한다.
   */
  readonly overlap: {
    readonly currentImportIds: readonly string[]
    readonly includesComplete: boolean
  }
  /** 전체 확정(complete)과 정상 행만의 부분 확정(partial)이 가능한지다. */
  readonly confirmable: { readonly complete: boolean; readonly partial: boolean }
}

export interface BillingImportListDto {
  readonly items: readonly BillingImportSummaryDto[]
  readonly nextCursor: string | null
}
