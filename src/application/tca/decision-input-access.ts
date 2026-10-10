import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { EnterpriseDataReference } from '@/application/enterprise/access'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'

/** 비용에서 제외된 입력도 지문과 합성 의존에 참여하므로 현재 자료 권한에 포함합니다. */
export async function tcaDecisionInputReferences(
  tx: EnterpriseReadPorts,
  boundary: CostBoundaryRevision,
  lines: readonly CostLineRevision[],
): Promise<readonly EnterpriseDataReference[]> {
  const native = lines.filter((line) => line.sourceDecisionFact !== undefined)
  if (native.length === 0) return []
  if (!tx.costLedgers.validateDecisionFactInputs || !tx.inputSnapshots?.getByBoundary)
    throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  const references = await tx.costLedgers.validateDecisionFactInputs(boundary, lines)
  const snapshot = await tx.inputSnapshots.getByBoundary(boundary, boundary.id)
  // 전체 snapshot 도입 전에 고정한 원장은 실제 저장소에서 부재를 확인한 뒤 호환합니다.
  if (snapshot === null) {
    if (native.some((line) => line.sourceDecisionFact!.policyVersion === 'decision-fact-costs/2'))
      throw new PlatformError('INTEGRITY_VIOLATION')
    return references
  }
  if (
    snapshot.organizationId !== boundary.organizationId ||
    snapshot.dataMode !== boundary.dataMode ||
    snapshot.boundaryRevisionId !== boundary.id ||
    native.some((line) => line.sourceDecisionFact!.inputFingerprint !== snapshot.sourceFingerprint)
  )
    throw new PlatformError('INTEGRITY_VIOLATION')
  return [...references, ...(await tx.inputSnapshots.requiredReferences(snapshot))]
}
