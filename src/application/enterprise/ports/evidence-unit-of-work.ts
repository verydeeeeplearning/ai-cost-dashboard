import type { EnterpriseEvidenceRepository } from './evidence-repository'
import type { EnterpriseEvidenceWriteAccessReader } from './evidence-write-access-reader'
export interface EnterpriseEvidenceWriteContext {
  readonly evidence: EnterpriseEvidenceRepository
  readonly evidenceAccess: EnterpriseEvidenceWriteAccessReader
}
/** 기존 서버 UoW는 현재 actor 잠금부터 고정 권리·head CAS까지 같은 transaction으로 연결한다. */
export interface EnterpriseEvidenceUnitOfWork {
  run<T>(work: (context: EnterpriseEvidenceWriteContext) => Promise<T>): Promise<T>
}
