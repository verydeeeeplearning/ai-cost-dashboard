import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { TransactionalPorts, UnitOfWork } from '@/application/platform/ports/unit-of-work'
import type { EnterpriseCurrentWriteAccessReader } from './current-access-reader'
import type { EnterpriseReviewReadPorts, EnterpriseReviewReader } from './enterprise-review-reader'
import type { EnterpriseReviewShareRepository } from './enterprise-review-share'
import type {
  EnterpriseReviewFixedRef,
  EnterpriseReviewReport,
  EnterpriseReviewReturnPosition,
} from '../dtos/enterprise-reviews'

export const ENTERPRISE_REVIEW_ARTIFACT_MAX_BYTES = 10 * 1024 * 1024
export type EnterpriseReviewArtifactFormat = 'csv' | 'pdf'

/** 서버가 완성한 출력의 불변 기록이다. 원문·금액·사용자 입력 hash는 받지 않는다. */
export interface EnterpriseReviewExportReceipt extends EnterpriseScope {
  readonly format: 'ai-cost-dashboard/enterprise-review-export'
  readonly version: 1
  readonly id: string
  readonly actorUserId: string
  readonly logicalCommandId: string
  readonly commandHash: string
  readonly fixed: EnterpriseReviewFixedRef
  readonly engineRefs: readonly EnterpriseReviewFixedRef[]
  readonly projectionHash: string
  readonly contentHash: string
  readonly outputPolicy: EnterpriseReviewReport['outputPolicy']
  readonly artifactFormat: EnterpriseReviewArtifactFormat
  readonly storageReference: string
  readonly returnPosition: EnterpriseReviewReturnPosition
  readonly syntheticDependency: boolean
  readonly createdAt: string
}

/** bytes는 기존 현재 권리와 projection을 다시 확인한 서버가 생성한다. */
export interface EnterpriseReviewExportArtifact {
  readonly mimeType: 'application/pdf' | 'text/csv; charset=utf-8'
  readonly bytes: Uint8Array
}
export interface StoredEnterpriseReviewExport {
  readonly receipt: EnterpriseReviewExportReceipt
  readonly artifact: EnterpriseReviewExportArtifact
}
export interface EnterpriseReviewArtifactHasher {
  sha256Bytes(bytes: Uint8Array): Promise<string>
}
export interface EnterpriseReviewExportRepository {
  /** 호출자의 write transaction 안에서 receipt와 artifact를 원자 저장한다. */
  insert(value: StoredEnterpriseReviewExport): Promise<void>
  /** 과거 원본 bytes를 복원하며 현재 권리 판단은 use case가 별도로 수행한다. */
  getById(scope: EnterpriseScope, id: string): Promise<StoredEnterpriseReviewExport | null>
  getByCommand(
    scope: EnterpriseScope,
    actorUserId: string,
    logicalCommandId: string,
  ): Promise<StoredEnterpriseReviewExport | null>
}
export interface EnterpriseReviewExportReadPorts extends EnterpriseReviewReadPorts {
  readonly reviewExports: Pick<EnterpriseReviewExportRepository, 'getById' | 'getByCommand'>
  readonly reviewShares: Pick<EnterpriseReviewShareRepository, 'getById' | 'getByCommand'>
}
export interface EnterpriseReviewExportWritePorts extends TransactionalPorts {
  readonly currentAccess: EnterpriseCurrentWriteAccessReader
  readonly enterpriseReviews: EnterpriseReviewReader
  readonly reviewExports: EnterpriseReviewExportRepository
  readonly reviewShares: EnterpriseReviewShareRepository
}
/** renderer는 transaction 밖에서 작업하고 저장 직전 같은 tx에서 고정·현재 권리를 재검사한다. */
export interface EnterpriseReviewExportUnitOfWork extends UnitOfWork<EnterpriseReviewExportWritePorts> {
  readSnapshot<T>(work: (ports: EnterpriseReviewExportReadPorts) => Promise<T>): Promise<T>
  writeSnapshot<T>(work: (ports: EnterpriseReviewExportWritePorts) => Promise<T>): Promise<T>
}
