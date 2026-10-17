import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceContext } from '@/domain/enterprise/evidence-source'
import type { EnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseDataReference } from '../access'
import type { EnterpriseCurrentReadAccessReader } from './current-access-reader'
import type { EnterpriseReadPorts } from './enterprise-unit-of-work'
import type { EnterpriseObservationRepository } from './observation-repository'
import type {
  EnterpriseReviewCandidate,
  EnterpriseReviewFilter,
  EnterpriseReviewSeek,
  EnterpriseReviewStatus,
  EnterpriseReviewFixedRef,
  EnterpriseReviewFixedDocument,
  EnterpriseReviewReport,
  EnterpriseReviewReportKind,
} from '../dtos/enterprise-reviews'

export interface EnterpriseReviewPacket {
  readonly scope?: EnterpriseScope
  readonly candidate: EnterpriseReviewCandidate
  readonly status: EnterpriseReviewStatus
  readonly fixed: EnterpriseReviewFixedRef | null
  readonly engineRefs: readonly EnterpriseReviewFixedRef[]
  readonly document: EnterpriseReviewFixedDocument | null
  readonly syntheticDependency: boolean
  readonly references: readonly EnterpriseDataReference[]
  readonly sources: readonly {
    readonly context: EnterpriseEvidenceContext
    readonly sourceRevisionId: string
    readonly captureRevisionId?: string
  }[]
}
export interface EnterpriseReviewReader {
  listCandidates(
    scope: EnterpriseScope,
    filter: EnterpriseReviewFilter,
    after: EnterpriseReviewSeek | null,
    asOf: string,
    limit: number,
  ): Promise<readonly EnterpriseReviewCandidate[]>
  getCandidate(scope: EnterpriseScope, key: string): Promise<EnterpriseReviewPacket | null>
  getFixed(
    scope: EnterpriseScope,
    kind: EnterpriseReviewReportKind,
    runId: string,
  ): Promise<EnterpriseReviewPacket | null>
  requireSourceUses(
    packet: EnterpriseReviewPacket,
    uses: readonly EnterpriseSourceUse[],
    at: string,
    context?: RequestContext,
  ): Promise<void>
}
export type EnterpriseReviewSources = EnterpriseReadPorts
export type EnterpriseReviewObservationSources = Pick<
  EnterpriseObservationRepository,
  'getRevision' | 'current'
>
export interface EnterpriseReviewReadPorts {
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly enterpriseReviews: EnterpriseReviewReader
}
export interface EnterpriseReviewUnitOfWork {
  readSnapshot<T>(work: (ports: EnterpriseReviewReadPorts) => Promise<T>): Promise<T>
}
export interface EnterpriseReviewCursorSigner {
  sign(payload: string): Promise<string>
  verify(token: string): Promise<string | null>
}
/** renderer가 실제 PDF bytes를 반환할 때만 PDF 완료로 판정한다. HTML print는 별도다. */
export interface EnterpriseReviewPdfRenderer {
  render(
    report: EnterpriseReviewReport,
  ): Promise<{ readonly mimeType: 'application/pdf'; readonly bytes: Uint8Array }>
}
export interface EnterpriseReviewReportRequest {
  readonly scope: EnterpriseScope
  readonly kind: EnterpriseReviewReportKind
  readonly runId: string
  readonly expectedFingerprint: string
  readonly projection: 'permitted' | 'full' | 'restricted'
  readonly returnPath?: string
  readonly returnFilter?: EnterpriseReviewFilter
  readonly returnPeriod?: EnterprisePeriod
}
