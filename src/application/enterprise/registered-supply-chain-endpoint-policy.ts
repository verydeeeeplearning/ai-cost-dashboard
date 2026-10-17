import { assertSameEnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceRevision } from '@/domain/enterprise/evidence-source'
import type {
  WorkloadEligibilityCheck,
  WorkloadRequirementRevision,
} from '@/domain/enterprise/workload-requirement'

/** 고정 조직 scenario 원문의 endpoint 조건입니다. 공개 가격·성능 점수로 만들지 않습니다. */
export interface RegisteredEndpointPolicy {
  readonly processingRegions: readonly string[] | null
  readonly storageRegions: readonly string[] | null
  readonly maximumRetentionDays: number | null
  readonly allowsTraining: boolean | null
  readonly tenantIsolation: boolean | null
  readonly license: string | null
}
export function evaluateRegisteredEndpointPolicy(
  requirement: WorkloadRequirementRevision,
  policy: RegisteredEndpointPolicy | null,
  evidence: EnterpriseEvidenceRevision,
): WorkloadEligibilityCheck {
  const unknown = (): WorkloadEligibilityCheck => ({
    condition: 'policy',
    state: 'unknown',
    basis: 'unknown',
    reason: '같은 고정 구성의 endpoint 문서와 회사 policy 확인이 필요합니다.',
  })
  if (
    !policy ||
    !requirement.supplyChain ||
    evidence.context.scope !== 'organization' ||
    evidence.completeness !== 'complete' ||
    !['synthetic_fixture', 'commercial_contract'].includes(evidence.provenance.sourceKind)
  )
    return unknown()
  assertSameEnterpriseScope(requirement, evidence.context)
  const basis =
    evidence.provenance.syntheticDependency || requirement.dataMode === 'demo'
      ? ('synthetic' as const)
      : ('documented' as const)
  const requested = requirement.supplyChain.policy,
    violated: string[] = [],
    missing: string[] = []
  const regions = (required: readonly string[], actual: readonly string[] | null, name: string) => {
    if (!required.length) return
    if (!actual?.length) missing.push(name)
    else if (actual.some((region) => !required.includes(region))) violated.push(name)
  }
  regions(requested.processingRegions, policy.processingRegions, 'processingRegions')
  regions(requested.storageRegions, policy.storageRegions, 'storageRegions')
  if (requested.maximumRetentionDays !== null) {
    if (policy.maximumRetentionDays === null) missing.push('maximumRetentionDays')
    else if (policy.maximumRetentionDays > requested.maximumRetentionDays)
      violated.push('maximumRetentionDays')
  }
  if (requested.allowsTraining === false) {
    if (policy.allowsTraining === null) missing.push('allowsTraining')
    else if (policy.allowsTraining) violated.push('allowsTraining')
  }
  if (requested.requiresTenantIsolation) {
    if (policy.tenantIsolation === null) missing.push('tenantIsolation')
    else if (!policy.tenantIsolation) violated.push('tenantIsolation')
  }
  if (requested.allowedLicenses.length) {
    if (policy.license === null) missing.push('license')
    else if (!requested.allowedLicenses.includes(policy.license)) violated.push('license')
  }
  return {
    condition: 'policy',
    state: violated.length ? 'fail' : missing.length ? 'unknown' : 'pass',
    basis,
    reason: violated.length
      ? '등록 endpoint가 회사 요구를 위반합니다: ' + violated.join(', ')
      : missing.length
        ? '등록 endpoint의 요구 조건이 미확인입니다: ' + missing.join(', ')
        : '고정 endpoint 문서가 명시한 회사 policy 요구를 충족합니다. 실제 고객 적용을 뜻하지 않습니다.',
  }
}
