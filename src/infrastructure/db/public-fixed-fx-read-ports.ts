import 'server-only'
import type { EnterpriseReadPorts } from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { PublicFixedFxReader } from '@/application/enterprise/ports/public-fixed-fx'
import type { PlatformDatabase } from './repositories/platform-database'
import { PreparePublicFxReference } from '@/application/enterprise/use-cases/prepare-public-fx-reference'
import { preparePublishedPublicEconomicSources } from '@/infrastructure/enterprise/published-public-economic-registry'
import {
  fixedPublicEcbBody,
  fixedPublicEcbPayload,
} from '@/infrastructure/ingestion/fx/fixed-public-ecb-connector'
import { NodeSha256Hasher } from '@/infrastructure/hashing/node-sha256-hasher'
import { contentHash } from '@/application/platform/catalog/content-hash'
import { DrizzleFxRevisionStore } from './repositories/fx-revision-store'
import { PlatformError } from '@/application/platform/platform-errors'

export function createPublicFixedFxReadPorts(
  native: EnterpriseReadPorts,
  db: PlatformDatabase,
): PublicFixedFxReader {
  const hasher = new NodeSha256Hasher(),
    plan = preparePublishedPublicEconomicSources().find((v) => v.revisionId === 'ecb-fx-2026-10-09')
  if (!plan) throw new PlatformError('INTEGRITY_VIOLATION')
  return {
    async read(c, purpose) {
      const referenceEvidence = await PreparePublicFxReference.readFixed(
        c,
        native,
        { hasher, plan, body: fixedPublicEcbBody() },
        purpose,
      )
      if (!referenceEvidence) return null
      const hash = await contentHash(fixedPublicEcbPayload(), hasher),
        fx = await new DrizzleFxRevisionStore(db).findByContent(
          { kind: 'public' },
          'fx:USD:KRW',
          hash,
        )
      if (!fx) return null
      if (fx.createdAt.getTime() > c.now.getTime())
        throw new PlatformError('VALIDATION_BLOCKED', 'FIXED_PUBLIC_FX_CREATED_IN_FUTURE')
      return {
        revisionId: fx.revisionId,
        contentHash: hash,
        rate: fx.rate,
        asOf: fx.asOf,
        createdAt: fx.createdAt.toISOString(),
        referenceEvidence,
      }
    },
  }
}
