import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  EvidenceRetentionPolicy,
  EvidenceRawExpiry,
} from '@/domain/enterprise/evidence-retention'
import type { EnterpriseEvidenceWriteContext } from './evidence-unit-of-work'
import type { EnterpriseCurrentReadAccessReader } from './current-access-reader'
import type { EnterpriseEvidenceRepository } from './evidence-repository'
import type { TransactionalPorts, UnitOfWork } from '@/application/platform/ports/unit-of-work'

export interface EvidenceRetentionRepository {
  currentPolicy(
    scope: EnterpriseScope,
    captureRevisionId: string,
  ): Promise<EvidenceRetentionPolicy | null>
  getPolicy(scope: EnterpriseScope, revisionId: string): Promise<EvidenceRetentionPolicy | null>
  savePolicy(policy: EvidenceRetentionPolicy, expectedGeneration: number): Promise<void>
  captureMetadata(
    scope: EnterpriseScope,
    captureRevisionId: string,
  ): Promise<{
    blobId: string
    captureHash: string
    rawBytesHash: string
    byteLength: number
    expired: boolean
  }>
  expire(
    scope: EnterpriseScope,
    blobId: string,
    id: string,
    at: string,
    actorId: string,
  ): Promise<EvidenceRawExpiry>
  getExpiry(scope: EnterpriseScope, blobId: string): Promise<EvidenceRawExpiry | null>
}
export interface EvidenceRetentionReadPorts {
  readonly retention: Pick<EvidenceRetentionRepository, 'currentPolicy' | 'getPolicy' | 'getExpiry'>
  readonly currentAccess: EnterpriseCurrentReadAccessReader
  readonly evidence: Pick<
    EnterpriseEvidenceRepository,
    'getCapture' | 'getSourceRevision' | 'requireCurrentRights'
  >
}
export interface EvidenceRetentionWritePorts
  extends TransactionalPorts, EnterpriseEvidenceWriteContext {
  readonly retention: EvidenceRetentionRepository
}
export interface EvidenceRetentionUnitOfWork extends UnitOfWork<EvidenceRetentionWritePorts> {
  readSnapshot<T>(work: (ports: EvidenceRetentionReadPorts) => Promise<T>): Promise<T>
}
