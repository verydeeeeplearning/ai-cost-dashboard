import 'server-only'
import type { EnterpriseObservationUnitOfWork } from '@/application/enterprise/ports/observation-unit-of-work'
import type { EnterpriseEvidenceCommandDependencies } from '@/application/enterprise/evidence-command'
import type { DecisionRolePhaseBindingReader } from '@/application/enterprise/ports/decision-role-phase-bindings'
import { PrepareSyntheticRolePhaseBinding } from '@/application/enterprise/use-cases/prepare-synthetic-role-phase-binding'
import { syntheticRolePhaseBindingCodec } from '@/infrastructure/persistence/synthetic-role-phase-binding-schema'
import { syntheticCompanyDeclaredRolePolicy } from './synthetic-company-declared-role-policy'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'

export function createSyntheticCompanyRolePhaseSource(deps: {
  unitOfWork: EnterpriseObservationUnitOfWork
  evidence: EnterpriseEvidenceCommandDependencies
  requestNow?: () => Date
}) {
  const service = new PrepareSyntheticRolePhaseBinding({
    ...deps,
    codec: syntheticRolePhaseBindingCodec,
    policy: syntheticCompanyDeclaredRolePolicy,
  })
  const reader: DecisionRolePhaseBindingReader = {
    async read(c, scope, input, purpose) {
      const pin = { ...scope, ...input },
        first = await deps.unitOfWork.readSnapshot((tx) =>
          service.readInSnapshot(c, pin, tx, purpose),
        ),
        fresh = { ...c, now: deps.requestNow?.() ?? new Date() }
      const latest = await deps.unitOfWork.readSnapshot((tx) =>
        service.readInSnapshot(fresh, pin, tx, purpose),
      )
      if (canonicalJson(first) !== canonicalJson(latest)) throw new PlatformError('STALE_REVISION')
      return latest
    },
  }
  return {
    reader,
    prepare: service.prepare.bind(service),
    readInSnapshot: service.readInSnapshot.bind(service),
  }
}
