import { PlatformError } from '@/application/platform/platform-errors'
import type { Clock } from '@/application/ports/clock'
import { assertEnterpriseTimestamp } from '@/domain/enterprise/context'
import {
  PUBLIC_ECONOMIC_KINDS,
  assessPublicEconomicReference,
  type PublicEconomicKind,
  type PublicEconomicReferenceUse,
} from '@/domain/enterprise/public-economic-reference'
import type {
  PublicEconomicInputReader,
  PublicEconomicReferenceAccessReader,
} from '../ports/public-economic-references'
import { InspectPublicEconomicReference } from './inspect-public-economic-reference'

/** 사용자에게 원천 ID 입력을 요구하지 않고 고정 등록부에서 조건에 맞는 계산 후보를 조립합니다. */
export class ReadPublicEconomicInputs {
  constructor(
    private readonly deps: {
      readonly reader: PublicEconomicInputReader
      readonly access: PublicEconomicReferenceAccessReader
      readonly clock: Clock
    },
  ) {}
  async execute(input: PublicEconomicReferenceUse & { readonly kind: PublicEconomicKind }) {
    const { kind, ...usage } = structuredClone(input)
    if (!PUBLIC_ECONOMIC_KINDS.includes(kind)) throw new PlatformError('MALFORMED_REQUEST')
    const firstAt = this.deps.clock.now()
    assessPublicEconomicReference(null, usage, { at: firstAt, state: 'unconfirmed', rights: null })
    const inventory = (await this.deps.reader.list()).find((row) => row.kind === kind)
    if (!inventory) throw new PlatformError('INTEGRITY_VIOLATION')
    const inspector = new InspectPublicEconomicReference(this.deps)
    const candidates = []
    const seen = new Set<string>()
    for (const revision of inventory.revisions) {
      const requests = await this.deps.reader.listFixedItems({
        kind,
        revisionId: revision.revisionId,
        conditions: usage.conditions,
        limit: 201,
      })
      if (requests.length + candidates.length > 200) throw new PlatformError('PAYLOAD_TOO_LARGE')
      for (const request of requests) {
        const key = `${request.revisionId}:${request.itemId}`
        if (
          seen.has(key) ||
          request.kind !== kind ||
          request.revisionId !== revision.revisionId ||
          request.expectedNormalizedHash !== revision.normalizedHash
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        seen.add(key)
        const inspected = await inspector.execute(request, usage)
        if (!inspected.metadata) throw new PlatformError('INTEGRITY_VIOLATION')
        const value = inspected.assessment.canEstimate
          ? await this.deps.reader.readInput(request)
          : null
        if (
          value &&
          (value.kind !== kind ||
            value.fixed.revisionId !== request.revisionId ||
            value.fixed.itemId !== request.itemId ||
            value.fixed.normalizedHash !== revision.normalizedHash)
        )
          throw new PlatformError('INTEGRITY_VIOLATION')
        candidates.push({ metadata: inspected.metadata, input: value })
      }
    }
    const current: Awaited<ReturnType<PublicEconomicReferenceAccessReader['readCurrent']>>[] = []
    for (const candidate of candidates)
      current.push(await this.deps.access.readCurrent(candidate.metadata))
    const checkedAt = this.deps.clock.now()
    assertEnterpriseTimestamp(checkedAt, 'checkedAt')
    if (Date.parse(checkedAt) < Date.parse(firstAt)) throw new PlatformError('INTEGRITY_VIOLATION')
    const items = candidates.map((candidate, index) => {
      const assessment = assessPublicEconomicReference(candidate.metadata, usage, {
        ...current[index]!,
        at: checkedAt,
      })
      return {
        metadata: candidate.metadata,
        assessment,
        input: assessment.canEstimate ? candidate.input : null,
        inputStatus: !assessment.canEstimate
          ? ('restricted' as const)
          : candidate.input === null
            ? ('not_available' as const)
            : ('available' as const),
      }
    })
    return {
      policyVersion: 'public-economic-inputs/1' as const,
      kind,
      usage,
      checkedAt,
      availability: inventory.availability,
      items,
      selection: 'candidates_only' as const,
      limitations: inventory.limitations,
      reasons:
        items.length === 0
          ? [
              inventory.availability === 'not_captured'
                ? 'REFERENCE_NOT_CAPTURED'
                : 'NO_MATCHING_REFERENCE',
            ]
          : [],
    }
  }
}
