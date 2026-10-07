import type { AlternativeRevisionDto } from '../dtos/decisions'
import type { PortfolioScreenDto, DemoPortfolioCode } from '../dtos/portfolio-screen'
import type { EnterpriseDemoScopeKey } from '../dtos/screen-context'
import type { PortfolioRevision } from '@/domain/enterprise/portfolio'
import type { PortfolioConstraintManifest } from '@/domain/enterprise/portfolio-evaluation'
import type {
  PortfolioEvaluationDocument,
  EvaluatePortfolioInput,
} from '../dtos/portfolio-evaluation'

export interface DemoReviewScope {
  readonly dataMode: 'demo'
  readonly dataset: EnterpriseDemoScopeKey
}
export interface DemoReviewInputSnapshot {
  readonly fixtureVersion: 'PF-Q4-r1'
  readonly selectedCodes: readonly DemoPortfolioCode[]
  readonly portfolio: Omit<PortfolioRevision, 'constraints'> & {
    readonly constraints: readonly PortfolioConstraintManifest[]
  }
  readonly alternatives: readonly AlternativeRevisionDto[]
  readonly decisionDocuments: EvaluatePortfolioInput['decisionDocuments']
}
export interface DemoReviewDocument {
  readonly format: 'ai-cost-dashboard/browser-demo-review'
  readonly version: 1
  readonly scope: DemoReviewScope
  readonly id: string
  readonly operationId: string
  readonly savedAt: string
  readonly input: DemoReviewInputSnapshot
  readonly evaluation: PortfolioEvaluationDocument
  readonly screen: PortfolioScreenDto
  readonly fingerprint: string
  readonly documentHash: string
}
export interface DemoSelectionRecord {
  readonly format: 'ai-cost-dashboard/browser-demo-selection'
  readonly version: 1
  readonly scope: DemoReviewScope
  readonly id: string
  readonly operationId: string
  readonly reviewId: string
  readonly reviewFingerprint: string
  readonly reason: string
  readonly reconsiderConditions: readonly string[]
  readonly recordedAt: string
  readonly fingerprint: string
  readonly documentHash: string
}
export interface DemoEditorDraft {
  readonly selectedCodes: readonly DemoPortfolioCode[]
  readonly query: string
}
export interface DemoReviewState {
  readonly format: 'ai-cost-dashboard/browser-demo-store'
  readonly version: 1
  readonly scope: DemoReviewScope
  readonly generation: number
  readonly draft: DemoEditorDraft | null
  readonly reviews: readonly DemoReviewDocument[]
  readonly selections: readonly DemoSelectionRecord[]
}
export type DemoStoreErrorCode =
  | 'CORRUPT_FORMAT'
  | 'STORAGE_UNAVAILABLE'
  | 'STALE_GENERATION'
  | 'IDEMPOTENCY_MISMATCH'
  | 'UNSUPPORTED_SCOPE'
  | 'LIMIT_EXCEEDED'
export class DemoStoreError extends Error {
  constructor(
    readonly code: DemoStoreErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'DemoStoreError'
  }
}
/** 실제 조직 API와 별개인 브라우저 합성 시연 저장소입니다. 저장·선택 기록은 각 범위의 lock 안에서 세대를 확인합니다. */
export interface DemoReviewRepository {
  read(scope: DemoReviewScope): Promise<DemoReviewState>
  saveDraft(scope: DemoReviewScope, draft: DemoEditorDraft): Promise<DemoReviewState>
  saveReview(document: DemoReviewDocument, expectedGeneration: number): Promise<DemoReviewState>
  saveSelection(record: DemoSelectionRecord, expectedGeneration: number): Promise<DemoReviewState>
  recover(scope: DemoReviewScope): Promise<DemoReviewState>
}
