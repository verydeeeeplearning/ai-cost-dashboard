import { PlatformError } from '@/application/platform/platform-errors'
import type { PublicEconomicReferenceAccessReader } from '../ports/public-economic-references'
import type { PublicEconomicReferenceMetadata } from '@/domain/enterprise/public-economic-reference'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'

/** 공개 출처의 기존 권리·철회 개정을 사용합니다. 번들에 없는 권리 연결을 만들어내지 않습니다. */
export class ReadPublicEconomicAccess implements PublicEconomicReferenceAccessReader {
  constructor(private readonly unitOfWork: EnterpriseUnitOfWork) {}
  async readCurrent(reference: PublicEconomicReferenceMetadata) {
    if (reference.sourceRevisionId === null) return { state: 'unconfirmed' as const, rights: null }
    return this.unitOfWork.readSnapshot((tx) => this.readCurrentInSnapshot(reference, tx))
  }
  async readCurrentInSnapshot(reference: PublicEconomicReferenceMetadata, tx: EnterpriseReadPorts) {
    if (reference.sourceRevisionId === null) return { state: 'unconfirmed' as const, rights: null }
    const context = { scope: 'public' as const }
    const source = await tx.evidence.getSourceRevision(context, reference.sourceRevisionId!)
    if (!source) return { state: 'unconfirmed' as const, rights: null }
    if (
      source.sourceKind !== reference.sourceKind ||
      source.publisher !== reference.publisher ||
      source.sourceLocation !== reference.sourceLocation
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const control = await tx.evidence.getSourceControl(context, reference.sourceRevisionId!)
    if (!control) return { state: 'unconfirmed' as const, rights: null }
    const rights = control.currentRightsRevisionId
      ? await tx.evidence.getRightsRevision(context, control.currentRightsRevisionId)
      : null
    return { state: control.state, rights }
  }
}
