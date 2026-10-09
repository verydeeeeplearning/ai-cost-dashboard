import { createHash } from 'node:crypto'
import { describe, it, expect, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import type { SQL } from 'drizzle-orm'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { providerPayload } from '@/application/providers/provider-offerings'
import {
  decodeProviderRevision,
  DrizzleProviderOfferingRepository,
} from '@/infrastructure/db/repositories/provider-offering-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import {
  providerOfferingRevisionSchema,
  providerFrozenInputSchema,
} from '@/infrastructure/persistence/provider-offering-schema'
import { providerHarness } from '../../../support/provider-offering'
const row = (
  v: import('@/domain/enterprise/revision').EnterpriseRevision &
    import('@/domain/enterprise/context').EnterpriseScope,
) => ({
  id: v.id,
  entity_id: v.entityId,
  organization_id: v.organizationId,
  data_mode: v.dataMode,
  revision_no: v.revisionNo,
  parent_revision_id: v.parentRevisionId,
  schema_version: v.schemaVersion,
  payload_hash: v.payloadHash,
  created_at: new Date(v.createdAt),
  created_by: v.createdBy,
  payload: v,
})
const hash = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
const mockDb = (answer: (q: string) => Record<string, unknown>[] = () => []) => {
  const queries: string[] = [],
    execute = vi.fn(async (s: SQL) => {
      const q = new PgDialect().sqlToQuery(s).sql
      queries.push(q)
      return { rows: answer(q) }
    })
  return { database: { execute } as unknown as PlatformDatabase, queries, execute }
}
describe('Provider strict persistence and repository guards (query mock, no DB)', () => {
  it('roundtrips strict payload and rejects unknown fields, row drift and self-consistent forged hash', async () => {
    const h = providerHarness(),
      o = await h.create(),
      r = row(o.revision)
    expect(decodeProviderRevision(r, providerOfferingRevisionSchema, h.scope)).toEqual(o.revision)
    expect(() =>
      decodeProviderRevision(
        { ...r, payload: { ...o.revision, score: 0 } },
        providerOfferingRevisionSchema,
        h.scope,
      ),
    ).toThrow()
    expect(() =>
      decodeProviderRevision(
        { ...r, data_mode: 'customer' },
        providerOfferingRevisionSchema,
        h.scope,
      ),
    ).toThrow()
    const bad = { ...o.revision, payloadHash: 'f'.repeat(64) }
    expect(() =>
      decodeProviderRevision({ ...row(bad) }, providerOfferingRevisionSchema, h.scope),
    ).toThrow()
  })
  it('rejects price payload when stored offering columns disagree despite a valid payload hash', async () => {
    const h = providerHarness(),
      o = await h.create(),
      proof = h.addProof(o.offering.id, o.revision.id, 'price'),
      p = await h.price(o, proof.link),
      db = mockDb(() => [
        {
          ...row(p),
          offering_id: '00000000-0000-4000-8000-000000000999',
          offering_revision_id: p.offeringRevisionId,
        },
      ]),
      repo = new DrizzleProviderOfferingRepository(db.database)
    await expect(repo.getPrice(h.scope, p.id)).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })
  it('rejects duplicate channels and hidden synthetic dependency in immutable manifest', async () => {
    const h = providerHarness(),
      o = await h.create(),
      proof = h.addProof(o.offering.id, o.revision.id, 'price'),
      p = await h.price(o, proof.link),
      f = await h.freeze(o, p),
      v = f.input
    expect(providerFrozenInputSchema.safeParse(v).success).toBe(true)
    expect(
      providerFrozenInputSchema.safeParse({
        ...v,
        inputManifest: {
          ...v.inputManifest,
          evidenceBindings: [
            ...v.inputManifest.evidenceBindings,
            ...v.inputManifest.evidenceBindings,
          ],
        },
      }).success,
    ).toBe(false)
    expect(providerFrozenInputSchema.safeParse({ ...v, syntheticDependency: false }).success).toBe(
      false,
    )
    expect(
      providerFrozenInputSchema.safeParse({
        ...v,
        inputManifest: { ...v.inputManifest, currentAssessment: 'latest' },
      }).success,
    ).toBe(false)
  })
  it('readonly adapter rejects writes without sending SQL', async () => {
    const h = providerHarness(),
      o = await h.create(),
      db = mockDb(),
      repo = new DrizzleProviderOfferingRepository(db.database)
    await expect(repo.insertOffering(o.offering, o.revision)).rejects.toMatchObject({
      code: 'ENGINE_VERSION_UNAVAILABLE',
    })
    expect(db.queries).toEqual([])
  })
  it('readonly head queries never acquire row locks', async () => {
    const h = providerHarness(),
      db = mockDb(),
      repo = new DrizzleProviderOfferingRepository(db.database)
    await repo.getOffering(h.scope, '00000000-0000-4000-8000-000000000999')
    await repo.getApplicationHead(
      h.scope,
      '00000000-0000-4000-8000-000000000998',
      'public_assessment',
    )
    expect(db.queries).toHaveLength(2)
    expect(db.queries.join(' ')).not.toMatch(/for update/i)
  })
  it('lost optimistic update does not insert a new offering revision', async () => {
    const h = providerHarness(),
      o = await h.create(),
      next = {
        ...o.revision,
        id: '00000000-0000-4000-8000-000000000990',
        parentRevisionId: o.revision.id,
        revisionNo: 2,
        providerName: 'Next fixture name',
      }
    next.payloadHash = hash(providerPayload(next))
    const db = mockDb((q) =>
        q.startsWith('select * from "provider_offering_revisions"') ? [row(o.revision)] : [],
      ),
      repo = new DrizzleProviderOfferingRepository(db.database, true)
    expect(await repo.appendRevision(next, o.revision.id, 1)).toBe(false)
    expect(db.queries.some((q) => /^insert/i.test(q))).toBe(false)
    expect(db.queries.some((q) => /^update provider_offerings/.test(q))).toBe(true)
  })
  it('writes verify canonical payload hash before any SQL', async () => {
    const h = providerHarness(),
      o = await h.create(),
      db = mockDb(),
      repo = new DrizzleProviderOfferingRepository(db.database, true)
    await expect(
      repo.insertOffering(o.offering, { ...o.revision, providerName: 'Forged without rehash' }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(db.queries).toEqual([])
  })
})
