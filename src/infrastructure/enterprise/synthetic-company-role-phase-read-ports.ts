import 'server-only'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { Hasher } from '@/application/ports/hasher'
import type { DecisionRolePhaseBindingReader } from '@/application/enterprise/ports/decision-role-phase-bindings'
import { PrepareSyntheticRolePhaseBinding } from '@/application/enterprise/use-cases/prepare-synthetic-role-phase-binding'
import { syntheticRolePhaseBindingCodec } from '@/infrastructure/persistence/synthetic-role-phase-binding-schema'
import { syntheticCompanyDeclaredRolePolicy } from './synthetic-company-declared-role-policy'
/** 부모 read snapshot의 native 포트만 사용합니다. UoW·writer·새 snapshot은 제공하지 않습니다. */
export function createSyntheticCompanyRolePhaseReadPorts(
  native: EnterpriseReadPorts,
  hasher: Hasher,
): DecisionRolePhaseBindingReader {
  const service = new PrepareSyntheticRolePhaseBinding({
    hasher,
    codec: syntheticRolePhaseBindingCodec,
    policy: syntheticCompanyDeclaredRolePolicy,
  })
  return {
    read: (c, scope, input, purpose) =>
      service.readInSnapshot(c, { ...scope, ...input }, native, purpose),
  }
}
