import 'server-only'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { PlatformError } from '@/application/platform/platform-errors'
import { PrepareSyntheticElectricityProfile } from '@/application/enterprise/use-cases/prepare-synthetic-electricity-profile'
import { PublicElectricityCosts } from '@/application/enterprise/use-cases/public-electricity-costs'
import type { EnterpriseEvidenceCommandDependencies } from '@/application/enterprise/evidence-command'
import type { EnterpriseObservationUnitOfWork } from '@/application/enterprise/ports/observation-unit-of-work'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import type { EnterpriseCapabilities } from '@/application/enterprise/capabilities'
import { publicElectricityProfileCodec } from '@/infrastructure/persistence/public-electricity-profile-schema'
import { historicalElectricityReferencePolicy } from './public-electricity-cost-access'
import { syntheticCompanyElectricityProfile } from './synthetic-company-electricity-policy'

export function createPublicElectricityServices(deps: {
  unitOfWork: EnterpriseObservationUnitOfWork
  evidence: EnterpriseEvidenceCommandDependencies
  decisions: EnterpriseDecisions
  capabilities: EnterpriseCapabilities
  requestNow?: () => Date
}) {
  const reference = historicalElectricityReferencePolicy()
  const source = new PrepareSyntheticElectricityProfile({
    ...deps,
    reference,
    profile: syntheticCompanyElectricityProfile,
    codec: publicElectricityProfileCodec,
    raw: {
      async read() {
        const bytes = await readFile(
          new URL(
            '../reference-data/public-economic/raw/kepco-tariff-20240701.hwpx',
            import.meta.url,
          ),
        )
        if (createHash('sha256').update(bytes).digest('hex') !== reference.rawBytesHash)
          throw new PlatformError('INTEGRITY_VIOLATION')
        return new Uint8Array(bytes)
      },
    },
  })
  return {
    source,
    costs: new PublicElectricityCosts({
      ...deps,
      source,
      hasher: deps.evidence.hasher,
      ids: deps.evidence.ids,
    }),
  }
}
