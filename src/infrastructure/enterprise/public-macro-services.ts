import 'server-only'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { PlatformError } from '@/application/platform/platform-errors'
import type { EnterpriseEvidenceCommandDependencies } from '@/application/enterprise/evidence-command'
import type { EnterpriseObservationUnitOfWork } from '@/application/enterprise/ports/observation-unit-of-work'
import type { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { PreparePublicMacroReference } from '@/application/enterprise/use-cases/prepare-public-macro-reference'
import { ReadDecisionMacroInvestment } from '@/application/enterprise/use-cases/read-decision-macro-investment'
import { PrepareSyntheticMacroDiscountPolicy } from '@/application/enterprise/use-cases/prepare-synthetic-macro-discount-policy'
import { syntheticCompanyMacroCashFlow } from './synthetic-company-macro-policy'
import { fixedMacroDiscountPolicyCodec } from '@/infrastructure/persistence/fixed-macro-discount-policy-schema'
import { ecosBaseRateDocument, prepareEcosBaseRateSource } from './ecos-base-rate-reference'

export function createPublicMacroServices(deps: {
  unitOfWork: EnterpriseObservationUnitOfWork
  evidence: EnterpriseEvidenceCommandDependencies
  decisions: EnterpriseDecisions
  requestNow?: () => Date
}) {
  const document = ecosBaseRateDocument(),
    sourcePlan = prepareEcosBaseRateSource()
  const reference = {
    fixed: {
      revisionId: document.revisionId,
      itemId: document.itemId,
      normalizedHash: document.normalizedHash,
    },
    sourceMarker: sourcePlan.source.fields.sourceSchemaVersion,
    rawBytesHash: document.rawBytesHash,
    sourceLocation: document.sourceLocation,
    reportedValue: document.reportedValue,
    sourcePeriod: {
      start: '2024-11-27T15:00:00.000Z',
      end: '2024-11-28T15:00:00.000Z',
      timeZone: 'Asia/Seoul',
    },
    observationDate: '2024-11-28' as const,
    publicationDate: '2024-11-28' as const,
  }
  const source = new PreparePublicMacroReference({
    evidence: deps.evidence,
    policy: reference,
    sourcePlan: { fields: sourcePlan.source.fields, rights: sourcePlan.rights },
    raw: {
      async read() {
        const bytes = await readFile(
          new URL(
            '../reference-data/public-economic/raw/ecos-base-rate-20241128.json',
            import.meta.url,
          ),
        )
        if (createHash('sha256').update(bytes).digest('hex') !== reference.rawBytesHash)
          throw new PlatformError('INTEGRITY_VIOLATION')
        return new Uint8Array(bytes)
      },
    },
  })
  const reader = new ReadDecisionMacroInvestment({
    ...deps,
    source,
    reference,
    hasher: deps.evidence.hasher,
    codec: fixedMacroDiscountPolicyCodec,
  })
  return {
    source,
    reader,
    company: new PrepareSyntheticMacroDiscountPolicy({
      ...deps,
      source,
      reader,
      cashFlow: syntheticCompanyMacroCashFlow,
    }),
  }
}
