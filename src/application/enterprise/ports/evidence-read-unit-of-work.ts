import type { EnterpriseCurrentReadAccessReader } from './current-access-reader'
import type { EnterpriseEvidenceRepository } from './evidence-repository'

export interface EnterpriseEvidenceReadContext {
  readonly evidence: Pick<
    EnterpriseEvidenceRepository,
    | 'getSourceRevision'
    | 'getSourceControl'
    | 'getRightsRevision'
    | 'getSourceState'
    | 'readFixedEvidenceBinding'
  >
  readonly currentAccess: EnterpriseCurrentReadAccessReader
}
export interface EnterpriseEvidenceReadUnitOfWork {
  readSnapshot<T>(work: (context: EnterpriseEvidenceReadContext) => Promise<T>): Promise<T>
}
