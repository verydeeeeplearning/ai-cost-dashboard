import type { SupplyChainEvidenceSelection } from './supply-chain-evidence-selection'
import type { RegisteredPublicSelection } from '../ports/registered-public-selection-reader'
import type { DecisionCaseViewDto } from './decisions'
import type { WorkloadEligibilityCheck } from '@/domain/enterprise/workload-requirement'

export interface EvidenceTransferInputDto {
  readonly format: 'token-supply-chain/1'
  readonly version: 1
  readonly expectedCaseRevisionId: string
  readonly requirementRevisionId: string | null
  readonly selection: SupplyChainEvidenceSelection
}
export interface EvidenceTransferSaveInputDto extends EvidenceTransferInputDto {
  readonly expectedGeneration: number
  readonly expectedPreviewHash: string
}
export interface EvidenceTransferPreviewDto extends RegisteredPublicSelection {
  readonly caseId: string
  readonly caseRevisionId: string
  readonly generation: number
  readonly requirementRevisionId: string | null
  readonly selectionHash: string
  readonly previewHash: string
  readonly syntheticDependency: boolean
  readonly selectionStatus: 'draft_reference'
  readonly eligibilityStatus: 'pending_validation'
  readonly executionEligible: false
  readonly checks: readonly WorkloadEligibilityCheck[]
  readonly allowedActions: readonly ['save_alternative_draft']
}
export interface EvidenceTransferReceiptDto {
  readonly previewHash: string
  readonly selectionHash: string
  readonly caseView: DecisionCaseViewDto
}
