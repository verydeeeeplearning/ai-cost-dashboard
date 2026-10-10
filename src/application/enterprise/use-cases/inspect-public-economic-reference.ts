import type { Clock } from '@/application/ports/clock'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseTimestamp } from '@/domain/enterprise/context'
import {
  PUBLIC_ECONOMIC_KINDS,
  assertPublicEconomicReferenceMetadata,
  assessPublicEconomicReference,
  type PublicEconomicReferenceUse,
} from '@/domain/enterprise/public-economic-reference'
import type {
  PublicEconomicReferenceMetadataReader,
  PublicEconomicReferenceAccessReader,
  PublicEconomicReferenceRequest,
} from '../ports/public-economic-references'

export class InspectPublicEconomicReference {
  constructor(
    private readonly deps: {
      readonly reader: PublicEconomicReferenceMetadataReader
      readonly access: PublicEconomicReferenceAccessReader
      readonly clock: Clock
    },
  ) {}
  async execute(input: PublicEconomicReferenceRequest, usage: PublicEconomicReferenceUse) {
    const request = structuredClone(input),
      fixedUse = structuredClone(usage)
    if (
      !PUBLIC_ECONOMIC_KINDS.includes(request.kind) ||
      !request.revisionId?.trim() ||
      !request.itemId?.trim() ||
      request.revisionId.length > 4000 ||
      request.itemId.length > 4000 ||
      /^(latest|current|head)$/i.test(request.revisionId) ||
      (request.expectedNormalizedHash !== undefined &&
        !/^[a-f0-9]{64}$/.test(request.expectedNormalizedHash))
    )
      throw new PlatformError('MALFORMED_REQUEST')
    const firstAt = this.deps.clock.now()
    assertEnterpriseTimestamp(firstAt, 'at')
    const metadata = await this.deps.reader.readFixed(request)
    if (
      metadata &&
      (metadata.kind !== request.kind ||
        metadata.revisionId !== request.revisionId ||
        metadata.itemId !== request.itemId ||
        (request.expectedNormalizedHash !== undefined &&
          request.expectedNormalizedHash !== metadata.normalizedHash))
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (!metadata)
      return {
        metadata: null,
        checkedAt: firstAt,
        assessment: assessPublicEconomicReference(null, fixedUse, {
          at: firstAt,
          state: 'unconfirmed',
          rights: null,
        }),
      }
    const fixed = structuredClone(metadata)
    assertPublicEconomicReferenceMetadata(fixed)
    const first = await this.deps.access.readCurrent(fixed)
    assessPublicEconomicReference(fixed, fixedUse, { ...first, at: firstAt })
    const current = await this.deps.access.readCurrent(fixed)
    const checkedAt = this.deps.clock.now()
    assertEnterpriseTimestamp(checkedAt, 'checkedAt')
    if (Date.parse(checkedAt) < Date.parse(firstAt)) throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      metadata: fixed,
      checkedAt,
      assessment: assessPublicEconomicReference(fixed, fixedUse, { ...current, at: checkedAt }),
    }
  }
}
