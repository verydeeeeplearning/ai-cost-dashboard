import { createHash } from 'node:crypto'
import { describe, it, expect, vi } from 'vitest'
import { createProviderOfferingRoutes } from '@/infrastructure/http/routes/provider-offerings-api'
import type {
  IdempotencyRecord,
  IdempotencyStore,
} from '@/application/platform/ports/idempotency-store'
import { providerHarness, providerTestFields } from '../../../support/provider-offering'
function setup() {
  const h = providerHarness(),
    records = new Map<string, IdempotencyRecord>(),
    hasher = { sha256Hex: async (v: string) => createHash('sha256').update(v).digest('hex') }
  const store: IdempotencyStore = {
    reserve: async (r) => {
      const old = records.get(r.key)
      if (old) return old
      records.set(r.key, r)
      return null
    },
    takeOver: async () => false,
    complete: async (_actor, key, _claimed, status, body) => {
      const r = records.get(key)
      if (!r) return false
      records.set(key, { ...r, status: 'completed', responseStatus: status, responseBody: body })
      return true
    },
    release: async (_a, key) => {
      records.delete(key)
    },
  }
  h.tx.idempotency.complete = store.complete
  const deps = {
    unitOfWork: h.uow,
    hasher,
    writerEnabled: true,
    recordProviderAudit: async (
      _tx: unknown,
      _ctx: unknown,
      e: Parameters<typeof h.state.audits.push>[0],
    ) => {
      h.state.audits.push(e)
    },
    currentActor: { current: async () => h.ctx.actor },
    requestNow: () => h.ctx.now,
    requestId: () => h.ctx.requestId,
    now: () => 0,
    log: vi.fn(),
    config: {
      database: {
        url: 'postgresql://fixture.invalid/provider',
        unpooledUrl: null,
        host: 'fixture.invalid',
        poolMax: 1,
      },
      auth: {
        publishableKey: 'fixture-only',
        secretKey: 'fixture-only',
        webhookSigningSecret: null,
      },
      required: [],
      platformAdminEmails: [],
    },
    idempotency: { store, hasher, unitOfWork: h.uow },
  }
  const routes = createProviderOfferingRoutes(deps),
    params = (extra: Record<string, string> = {}) => ({
      params: Promise.resolve({ organizationId: h.scope.organizationId, ...extra }),
    })
  const post = (path: string, body: unknown, key = 'provider-command-001') =>
    new Request('http://fixture.local' + path, {
      method: 'POST',
      headers: {
        origin: 'http://fixture.local',
        'content-type': 'application/json',
        'idempotency-key': key,
        authorization: 'Bearer synthetic-test-token',
      },
      body: JSON.stringify(body),
    })
  return { h, routes, params, post, records }
}
describe('Provider offering typed HTTP factory (memory, no TCP)', () => {
  it('rejects extra server-owned fields without a write', async () => {
    const t = setup(),
      r = await t.routes.create(
        t.post('/api/provider', {
          dataMode: 'demo',
          ...providerTestFields,
          payloadHash: 'a'.repeat(64),
        }),
        t.params(),
      )
    expect(r.status).toBe(400)
    expect(t.h.state.offerings.size).toBe(0)
  })
  it('rejects repeated query mode before reading', async () => {
    const t = setup(),
      r = await t.routes.list(
        new Request('http://fixture.local/api/provider?dataMode=demo&dataMode=customer'),
        t.params(),
      )
    expect(r.status).toBe(400)
    expect(t.h.access.requireReadAccess).not.toHaveBeenCalled()
  })
  it('rechecks current membership on completed create replay', async () => {
    const t = setup(),
      body = { dataMode: 'demo', ...providerTestFields }
    const r = await t.routes.create(t.post('/api/provider', body), t.params())
    expect(r.status).toBe(201)
    expect(r.headers.get('cache-control')).toContain('no-store')
    t.h.revoked = true
    const replay = await t.routes.create(t.post('/api/provider', body), t.params())
    expect(replay.status).toBe(403)
    expect(t.h.state.offerings.size).toBe(1)
  })
  it('rechecks actual selected evidence rights on completed frozen-input replay', async () => {
    const t = setup(),
      o = await t.h.create(),
      proof = t.h.addProof(o.offering.id, o.revision.id, 'price'),
      p = await t.h.price(o, proof.link),
      body = {
        dataMode: 'demo',
        offeringRevisionId: o.revision.id,
        priceRevisionId: p.id,
        publicAssessmentRevisionId: null,
        technicalMeasurementRevisionId: null,
        quantity: '2',
        purpose: 'approval_input',
      },
      par = t.params({ offeringId: o.offering.id })
    const first = await t.routes.freeze(t.post('/api/provider/frozen-inputs', body), par)
    expect(first.status).toBe(201)
    const stored = JSON.stringify([...t.h.state.frozen.values()])
    t.h.reviseRights(proof, true)
    const replay = await t.routes.freeze(t.post('/api/provider/frozen-inputs', body), par)
    expect(replay.status).toBe(403)
    expect(JSON.stringify([...t.h.state.frozen.values()])).toBe(stored)
    expect(t.h.state.frozen.size).toBe(1)
  })
})
