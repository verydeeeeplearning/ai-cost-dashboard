import type {
  ActualComponent,
  ActualCostKind,
  ActualGrain,
  ActualRecordIssue,
  ActualRecordKind,
} from '@/domain/platform/billing/actual-record'

export type BillingSourceKind = 'csv' | 'api'
export type BillingImportStatus = 'previewed' | 'confirmed' | 'rejected'
export type BillingCompleteness = 'complete' | 'partial'

/** 배치의 합계다. 비용은 구성 요소·통화별 금액, 사용량은 단위별 수량이다. 문제가 없는 행만 합산한다. */
export interface BillingTotals {
  readonly costs: readonly {
    readonly component: ActualComponent
    readonly currency: string
    readonly amount: string
  }[]
  readonly usage: readonly { readonly unit: string; readonly quantity: string }[]
}

/** 미리보기 검증 결과다. 파일 문제가 있거나 행 문제가 있으면 기본 확정은 거부한다. */
export interface BillingValidation {
  readonly fileIssues: readonly string[]
  readonly validRowCount: number
  readonly totals: BillingTotals
}

export interface BillingImportRecord {
  readonly id: string
  readonly organizationId: string
  readonly sourceId: string
  readonly runId: string
  readonly evidenceId: string | null
  readonly connectionId: string | null
  readonly provider: string
  readonly externalAccountId: string
  readonly sourceKind: BillingSourceKind
  readonly recordKind: ActualRecordKind
  readonly costKind: ActualCostKind | null
  readonly grain: ActualGrain
  readonly periodStart: string
  readonly periodEnd: string
  readonly fileHash: string
  readonly fileName: string | null
  readonly status: BillingImportStatus
  readonly completeness: BillingCompleteness
  readonly rowCount: number
  readonly errorCount: number
  readonly validation: BillingValidation
  readonly confirmedBy: string | null
  readonly confirmedAt: Date | null
  readonly rejectedBy: string | null
  readonly rejectedAt: Date | null
  readonly rejectReason: string | null
  readonly createdBy: string
  readonly createdAt: Date
}

export type NewBillingImport = Omit<
  BillingImportRecord,
  'status' | 'confirmedBy' | 'confirmedAt' | 'rejectedBy' | 'rejectedAt' | 'rejectReason'
> & { readonly requestId: string }

/** 저장한 실적 행이다. valid는 행 문제가 없는지, included는 확정 집계에 포함하는지다. */
export interface BillingRecordRow {
  readonly id: string
  readonly importId: string
  readonly organizationId: string
  readonly rowNumber: number
  readonly recordKey: string
  readonly recordKind: ActualRecordKind | null
  readonly costKind: ActualCostKind | null
  readonly component: ActualComponent | null
  readonly sourceRecordId: string
  readonly periodStart: string
  readonly periodEnd: string
  readonly externalProjectId: string | null
  readonly workspaceId: string | null
  readonly modelId: string | null
  readonly dimension: string | null
  readonly amount: string | null
  readonly currency: string | null
  readonly quantity: string | null
  readonly unit: string | null
  readonly taxIncluded: boolean | null
  readonly creditsIncluded: boolean | null
  readonly finalized: boolean | null
  readonly note: string | null
  readonly issues: readonly ActualRecordIssue[]
  readonly valid: boolean
  readonly included: boolean
}

/** 실적 자료의 식별 키다. 같은 키의 기간마다 현재 배치 1개가 있다. */
export interface BillingDatasetKey {
  readonly organizationId: string
  readonly provider: string
  readonly externalAccountId: string
  readonly recordKind: ActualRecordKind
  /** 사용량은 빈 문자열이다. */
  readonly costKind: string
}

export interface BillingDatasetHead extends BillingDatasetKey {
  readonly rangeStart: string
  readonly rangeEnd: string
  readonly grain: ActualGrain
  readonly currentImportId: string
  readonly completeness: BillingCompleteness
  readonly generation: number
}

export interface BillingImportPage {
  readonly items: readonly BillingImportRecord[]
  readonly nextCursor: string | null
}

export interface BillingRecordPage {
  readonly items: readonly BillingRecordRow[]
  readonly nextCursor: number | null
}

/** 조직 실적의 저장소다. 모든 조회는 조직 ID를 함께 받아 다른 조직의 자료를 읽지 않는다. */
export interface BillingRepository {
  /**
   * 조직의 청구 CSV 출처(billing_csv)를 찾고, 없으면 newId로 만든다. 호출하기 전에 조직 행을 잠가, 같은 조직의 동시 요청이
   * 출처를 두 개 만들지 않게 한다.
   */
  ensureCsvSource(organizationId: string, newId: string): Promise<string>
  insertImport(record: NewBillingImport): Promise<void>
  insertRecords(rows: readonly BillingRecordRow[]): Promise<void>
  findImport(organizationId: string, id: string): Promise<BillingImportRecord | null>
  /** 배치의 조직 ID다. 권한 확인 전에 배치의 조직을 찾는 데만 사용한다. */
  findImportOrganization(id: string): Promise<string | null>
  findImportByRun(organizationId: string, runId: string): Promise<BillingImportRecord | null>
  /** 확정·반려와 포인터 전환 전에 배치 행을 잠근다. */
  lockImport(organizationId: string, id: string): Promise<BillingImportRecord | null>
  listImports(
    organizationId: string,
    query: { readonly limit: number; readonly cursor: string | null },
  ): Promise<BillingImportPage>
  listRecords(
    organizationId: string,
    importId: string,
    query: { readonly afterRow: number | null; readonly limit: number },
  ): Promise<BillingRecordPage>
  /** 배치의 모든 행이다. 확정 검사와 포인터 계산에 사용하며, 파일 한도(5,000행) 안의 배치만 읽는다. */
  listAllRecords(organizationId: string, importId: string): Promise<readonly BillingRecordRow[]>
  /** previewed 배치에서 확정에 포함할 행을 정한다. 목록에 없는 행은 제외한다. */
  setIncluded(importId: string, rowNumbers: readonly number[]): Promise<void>
  markConfirmed(
    id: string,
    input: { readonly completeness: BillingCompleteness; readonly by: string; readonly at: Date },
  ): Promise<void>
  markRejected(
    id: string,
    input: { readonly reason: string; readonly by: string; readonly at: Date },
  ): Promise<void>
  /** 같은 자료 키의 포인터를 잠그고, [start, end)와 겹치는 포인터를 반환한다. */
  lockOverlappingHeads(
    key: BillingDatasetKey,
    start: string,
    end: string,
  ): Promise<readonly BillingDatasetHead[]>
  /** 잠그지 않고 겹치는 포인터를 읽는다. 미리보기의 겹침 안내에 사용한다. */
  findOverlappingHeads(
    key: BillingDatasetKey,
    start: string,
    end: string,
  ): Promise<readonly BillingDatasetHead[]>
  deleteHeads(key: BillingDatasetKey, rangeStarts: readonly string[]): Promise<void>
  insertHeads(heads: readonly BillingDatasetHead[]): Promise<void>
  /** 조직이 저장한 실적 행 수다. 조직당 한도를 확인한다. */
  countRecords(organizationId: string): Promise<number>
}
