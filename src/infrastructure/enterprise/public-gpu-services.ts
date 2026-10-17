import 'server-only'
import type { EnterpriseEvidenceCommandDependencies } from '@/application/enterprise/evidence-command'
import type { EnterpriseObservationUnitOfWork } from '@/application/enterprise/ports/observation-unit-of-work'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { PreparePublicGpuReference } from '@/application/enterprise/use-cases/prepare-public-gpu-reference'
import { PrepareSyntheticCloudGpuAlternative } from '@/application/enterprise/use-cases/prepare-synthetic-cloud-gpu-alternative'
import { ReadPublicGpuProfiles } from '@/application/enterprise/use-cases/read-public-gpu-profiles'
import {
  awsPriceListGpuDocument,
  prepareAwsPriceListGpuSource,
} from './aws-price-list-gpu-registry'
import { syntheticCompanyCloudGpuCandidates } from './synthetic-company-cloud-gpu-policy'
import { PrepareSyntheticCloudGpuProfile } from '@/application/enterprise/use-cases/prepare-synthetic-cloud-gpu-profile'
import { publicGpuProfileCodec } from '@/infrastructure/persistence/public-gpu-profile-schema'
import type { EnterpriseCapabilities } from '@/application/enterprise/capabilities'
import { ProviderOfferings } from '@/application/providers/provider-offerings'
import { recordProviderAudit } from '@/application/providers/provider-audit-recorder'
import { PlatformError } from '@/application/platform/platform-errors'
import { PreparePublicGpuProviderInput } from '@/application/enterprise/use-cases/prepare-public-gpu-provider-input'
import { PublicGpuCosts } from '@/application/enterprise/use-cases/public-gpu-costs'
import { ProviderInputConsumers } from '@/application/providers/provider-input-consumers'
import { EnterpriseMeasurementParser } from './measurement-parser'
import { EnterpriseRevenueParser } from './revenue-parser'
import { recordEnterpriseObservationAudit } from './observation-audit-recorder'

export function createPublicGpuServices(deps: {
  unitOfWork: EnterpriseObservationUnitOfWork
  evidence: EnterpriseEvidenceCommandDependencies
  decisions: EnterpriseDecisions
  capabilities: EnterpriseCapabilities
  requestNow?: () => Date
}) {
  const document = awsPriceListGpuDocument()
  const source = new PreparePublicGpuReference({
    evidence: deps.evidence,
    plan: prepareAwsPriceListGpuSource(),
    document,
    itemId: document.configurations[0]!.itemId,
  })
  const reader = new ReadPublicGpuProfiles({
    ...deps,
    source,
    hasher: deps.evidence.hasher,
    codec: publicGpuProfileCodec,
    profile: syntheticCompanyCloudGpuCandidates,
  })
  const profiles = new PrepareSyntheticCloudGpuProfile({
    evidence: deps.evidence,
    reader,
    source,
    codec: publicGpuProfileCodec,
    profile: syntheticCompanyCloudGpuCandidates,
  })
  const providers = new ProviderOfferings({
    hasher: deps.evidence.hasher,
    writerEnabled: deps.capabilities.provider_offerings,
    recordProviderAudit,
    unitOfWork: {
      readSnapshot: (work) =>
        deps.unitOfWork.readSnapshot((tx) => {
          if (!tx.providerOfferings) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
          return work({ ...tx, providerOfferings: tx.providerOfferings })
        }),
      writeSnapshot: (work) =>
        deps.unitOfWork.writeSnapshot((tx) => {
          if (!tx.providerOfferings) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
          return work({ ...tx, providerOfferings: tx.providerOfferings })
        }),
      run: (work) =>
        deps.unitOfWork.run((tx) => {
          if (!tx.providerOfferings) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
          return work({ ...tx, providerOfferings: tx.providerOfferings })
        }),
    },
  })
  const provider = new PreparePublicGpuProviderInput({
    profiles,
    providers,
    evidence: deps.evidence,
    price: (itemId) => {
      const row = document.configurations.find((v) => v.itemId === itemId)
      return row
        ? { sku: row.sku, region: row.region, gpuModel: row.gpuModel, unitPrice: row.rawRate }
        : null
    },
  })
  const consumer = new ProviderInputConsumers({
    unitOfWork: deps.unitOfWork,
    hasher: deps.evidence.hasher,
    ids: deps.evidence.ids,
    capabilities: deps.capabilities,
    measurementParser: new EnterpriseMeasurementParser(),
    revenueParser: new EnterpriseRevenueParser(),
    recordObservationAudit: recordEnterpriseObservationAudit,
  })
  return {
    source,
    company: new PrepareSyntheticCloudGpuAlternative(deps),
    reader,
    profiles,
    provider,
    costs: new PublicGpuCosts({
      ...deps,
      profiles,
      provider,
      consumer,
      hasher: deps.evidence.hasher,
      ids: deps.evidence.ids,
    }),
  }
}
