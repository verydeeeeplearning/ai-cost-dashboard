import type { RevenueDatasetFields } from '@/domain/enterprise/revenue-dataset'
import type { EnterpriseScope } from '@/domain/enterprise/context'
export interface RevenueImport
  extends EnterpriseScope, Omit<RevenueDatasetFields, 'sourceImportId'> {
  readonly id: string
  readonly sourceRevisionId: string
  readonly parserVersion: string
  readonly createdBy: string
  readonly createdAt: string
  readonly state: 'preview' | 'validated' | 'confirmed' | 'rejected'
  readonly generation: number
  readonly validationHash: string | null
  readonly errors: readonly { readonly sourceRecordKey: string; readonly code: string }[]
}
export interface RevenueImportRepository {
  previewRevenue(
    value: RevenueImport,
    raw: Uint8Array,
  ): Promise<{ readonly importId: string; readonly created: boolean }>
  getRevenueImport(scope: EnterpriseScope, id: string): Promise<RevenueImport | null>
  validateRevenue(scope: EnterpriseScope, id: string, generation: number): Promise<boolean>
  rejectRevenue(scope: EnterpriseScope, id: string, generation: number): Promise<boolean>
}
