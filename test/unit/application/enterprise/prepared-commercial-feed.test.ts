import { expect, it, vi } from 'vitest'
import {
  createPreparedSyntheticCommercialFeedResolver,
  type PreparedSyntheticCommercialFeed,
} from '@/application/enterprise/prepared-commercial-feed'
import type { ObservationReadPorts } from '@/application/enterprise/ports/observation-unit-of-work'
import type { RequestContext } from '@/application/platform/request-context'
import { canonicalJson } from '@/application/mappers/canonical-json'
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const prepared: PreparedSyntheticCommercialFeed = {
  organizationId: id(1),
  dataMode: 'demo',
  serviceId: id(2),
  definitionRevisionId: id(3),
  sourceRevisionId: id(4),
  mappingRevisionId: id(5),
  mappingHash: 'a'.repeat(64),
  unit: 'effective_completion',
  period: { start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z', timeZone: 'UTC' },
  mappingPurpose: 'commercial-revenue-json-identity/1',
}
it('명시 고정 mapping proof를 읽기만 하며 다른 service·조직과 tampered hash를 선택하지 않는다', async () => {
  const proof = {
    payloadHash: prepared.mappingHash,
    sourceRevisionId: prepared.sourceRevisionId,
    method: prepared.mappingPurpose,
    originalUnit: prepared.unit,
    population: prepared.serviceId,
    measurementBoundary: canonicalJson({
      definitionRevisionId: prepared.definitionRevisionId,
      period: prepared.period,
    }),
    provenance: { syntheticDependency: true },
  }
  const getEvidence = vi.fn(async () => proof),
    getOutcomeDefinition = vi.fn(async () => ({
      serviceId: prepared.serviceId,
      period: prepared.period,
    }))
  const tx = {
    evidence: { getEvidence },
    measurements: { getOutcomeDefinition },
  } as unknown as ObservationReadPorts
  const resolver = createPreparedSyntheticCommercialFeedResolver(prepared)
  const pin = {
    planRevisionId: id(8),
    definitionRevisionId: prepared.definitionRevisionId,
    unit: prepared.unit,
    period: prepared.period,
  }
  const context = { now: new Date() } as RequestContext
  const scope = { organizationId: prepared.organizationId, dataMode: 'demo' as const }
  expect(await resolver(context, scope, id(9), tx, pin)).toBeNull()
  expect(
    await resolver(context, { ...scope, organizationId: id(9) }, prepared.serviceId, tx, pin),
  ).toBeNull()
  expect(getEvidence).not.toHaveBeenCalled()
  expect(
    await resolver(context, scope, prepared.serviceId, tx, { ...pin, unit: 'credit' }),
  ).toBeNull()
  expect(
    await resolver(context, scope, prepared.serviceId, tx, { ...pin, definitionRevisionId: id(9) }),
  ).toBeNull()
  expect(getEvidence).not.toHaveBeenCalled()
  expect(await resolver(context, scope, prepared.serviceId, tx, pin)).toMatchObject({
    mappingRevisionId: prepared.mappingRevisionId,
    definitionRevisionId: prepared.definitionRevisionId,
    unit: prepared.unit,
  })
  getEvidence.mockResolvedValueOnce({ ...proof, payloadHash: 'b'.repeat(64) })
  expect(await resolver(context, scope, prepared.serviceId, tx, pin)).toBeNull()
  getEvidence.mockResolvedValueOnce({ ...proof, originalUnit: 'credit' })
  expect(await resolver(context, scope, prepared.serviceId, tx, pin)).toBeNull()
})
