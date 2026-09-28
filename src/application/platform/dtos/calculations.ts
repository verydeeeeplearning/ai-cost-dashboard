import type { ResultDocumentDto } from '@/application/dtos/result-document'
import type { CalculationManifest } from '@/domain/platform/calculations/manifest'
import type { ProjectUserRef, RunSummaryDto } from './projects'

export interface CalculationRunDto extends RunSummaryDto {
  readonly revisionId: string
  readonly manifest: CalculationManifest
  readonly resultHash: string | null
  readonly durationMs: number
  readonly requestedBy: ProjectUserRef
}

export interface StoredReportDto {
  readonly run: CalculationRunDto
  readonly project: { readonly id: string; readonly name: string }
  readonly scenario: { readonly id: string; readonly name: string }
  readonly revision: { readonly id: string; readonly number: number; readonly createdAt: string }
  readonly resultDocument: ResultDocumentDto
}

export interface CalculationFailureDto {
  readonly run: RunSummaryDto
  readonly project: StoredReportDto['project']
  readonly scenario: StoredReportDto['scenario']
  readonly revision: { readonly id: string; readonly number: number }
}
