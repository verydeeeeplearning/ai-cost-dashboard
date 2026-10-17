import 'server-only'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { PublicGpuCostAccess } from '@/application/enterprise/ports/public-gpu-cost-access'
import { PrepareSyntheticCloudGpuProfile } from '@/application/enterprise/use-cases/prepare-synthetic-cloud-gpu-profile'
import { PreparePublicGpuReference } from '@/application/enterprise/use-cases/prepare-public-gpu-reference'
import { readPublicGpuProfileLineKey } from '@/application/enterprise/public-gpu-proof'
import { projectPublicGpuProfile } from '@/application/enterprise/project-public-gpu-profile'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { publicGpuProfileCodec } from '@/infrastructure/persistence/public-gpu-profile-schema'
import {
  awsPriceListGpuDocument,
  prepareAwsPriceListGpuSource,
} from './aws-price-list-gpu-registry'
import { syntheticCompanyCloudGpuCandidates } from './synthetic-company-cloud-gpu-policy'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'

export function createPublicGpuCostAccess(tx: EnterpriseReadPorts): PublicGpuCostAccess {
  const hasher = new NodeSha256Hasher(),
    document = awsPriceListGpuDocument(),
    plan = prepareAwsPriceListGpuSource()
  return {
    async requireAccess(c, boundary, lines, purpose) {
      for (const line of lines) {
        const pin = readPublicGpuProfileLineKey(line.sourceLineKey)
        if (!pin) continue
        const fixed = await PrepareSyntheticCloudGpuProfile.readByEvidence(
          c,
          boundary,
          pin,
          tx,
          {
            hasher,
            codec: publicGpuProfileCodec,
            profile: syntheticCompanyCloudGpuCandidates,
            readReference: (context, ports, use) =>
              PreparePublicGpuReference.readFixed(context, ports, { hasher, plan, document }, use),
          },
          purpose,
        )
        const body = fixed.body,
          row = document.configurations.find((v) => v.itemId === body.profile.reference.itemId)
        if (!row) throw new PlatformError('INTEGRITY_VIOLATION')
        const projected = projectPublicGpuProfile(body.profile, row.rawRate)
        if (
          boundary.target.type !== 'service' ||
          boundary.target.serviceId !== body.serviceId ||
          boundary.target.serviceRevisionId !== body.serviceRevisionId ||
          canonicalJson(boundary.period) !== canonicalJson(body.profile.period) ||
          line.categoryId !== 'compute' ||
          line.originalAmount.status !== 'calculated' ||
          line.originalAmount.value.amount.toString() !== projected.subtotal.amount.toString() ||
          line.originalAmount.value.currency !== 'USD' ||
          line.quantity?.value !== projected.quantity ||
          line.quantity.unit !== 'instance_hour' ||
          line.rate?.amount.toString() !== row.rawRate.replace(/0+$/, '').replace(/\.$/, '') ||
          line.rate.currency !== 'USD' ||
          line.inclusion !== 'separate' ||
          line.cashDate !== null ||
          boundary.categoryScope.some(
            (v) => v.categoryId === 'facility_energy' && v.status === 'included',
          )
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        if (boundary.reportingCurrency === 'USD') {
          if (line.fx !== null || boundary.fxPolicyRevisionId !== null)
            throw new PlatformError('INTEGRITY_VIOLATION')
        } else {
          const fx = await tx.publicFixedFx?.read(c, purpose)
          if (
            !fx ||
            boundary.reportingCurrency !== 'KRW' ||
            line.fx?.revisionId !== fx.revisionId ||
            boundary.fxPolicyRevisionId !== fx.revisionId ||
            line.fx.fromCurrency !== 'USD' ||
            line.fx.toCurrency !== 'KRW' ||
            line.fx.rate !== fx.rate
          )
            throw new PlatformError('VALIDATION_REQUIRED', 'FIXED_PUBLIC_FX_REFERENCE_NOT_READY')
        }
      }
    },
  }
}
