import { describe, it, expect } from 'vitest'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { providerHarness } from '../../../support/provider-offering'
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
describe('Provider offering independent channels and fixed inputs (memory mock)', () => {
  it('technical exact keeps public unknown, score/grade/rank null', async () => {
    const h = providerHarness(),
      o = await h.create()
    const publicApp = await h.app(o, 'public_assessment', 'public-unknown'),
      proof = h.addProof(o.offering.id, o.revision.id, 'technical_measurement')
    await h.app(o, 'technical_measurement', 'technical-exact', null, proof.link, 'exact')
    const view = await h.service.read(h.ctx, h.scope, o.offering.id)
    expect(view.publicAssessment?.id).toBe(publicApp.id)
    expect(view.technicalMeasurement?.status).toBe('exact')
    expect(view.rating).toEqual({ status: 'unknown', score: null, grade: null, rank: null })
  })
  it('public update keeps technical unknown at its own revision', async () => {
    const h = providerHarness(),
      o = await h.create()
    const technical = await h.app(o, 'technical_measurement', 'technical-unknown'),
      proof = h.addProof(o.offering.id, o.revision.id, 'public_assessment')
    await h.app(o, 'public_assessment', 'public-exact', null, proof.link, 'exact')
    const view = await h.service.read(h.ctx, h.scope, o.offering.id)
    expect(view.technicalMeasurement?.id).toBe(technical.id)
    expect(view.technicalMeasurement?.status).toBe('unknown')
    expect(view.rating.score).toBe('8')
    expect(view.rating.rank).toBeNull()
  })
  it('missing public assessment remains unknown after price is recorded', async () => {
    const h = providerHarness(),
      o = await h.create(),
      proof = h.addProof(o.offering.id, o.revision.id, 'price')
    await h.price(o, proof.link)
    expect((await h.service.read(h.ctx, h.scope, o.offering.id)).rating).toEqual({
      status: 'unknown',
      score: null,
      grade: null,
      rank: null,
    })
  })
  it('later price and assessment leave approval input, old hashes and subtotal unchanged', async () => {
    const h = providerHarness(),
      o = await h.create(),
      pp = h.addProof(o.offering.id, o.revision.id, 'price'),
      ap = h.addProof(o.offering.id, o.revision.id, 'public_assessment'),
      p = await h.price(o, pp.link),
      a = await h.app(o, 'public_assessment', 'a1', null, ap.link, 'exact'),
      f = await h.freeze(o, p, a),
      before = canonicalJson(f)
    const ap2 = h.addProof(o.offering.id, o.revision.id, 'public_assessment'),
      a2 = await h.app(o, 'public_assessment', 'a2', a, ap2.link, 'exact')
    await h.price(o, pp.link, '9.99', 'p2', p.id)
    const restored = await h.service.readFrozen(h.ctx, h.scope, o.offering.id, f.input.id)
    expect(canonicalJson(restored)).toBe(before)
    expect(restored.input.priceSubtotal.amount).toBe('321433.6')
    const newer = await h.freeze(o, p, a2, 'f2')
    expect(newer.input.inputManifest.publicAssessment?.id).toBe(a2.id)
    expect(
      newer.input.inputManifest.evidenceBindings.find((b) => b.role === 'public_assessment')
        ?.evidence.id,
    ).toBe(ap2.link.evidenceRevisionId)
    expect(newer.input.payloadHash).not.toBe(f.input.payloadHash)
  })
  it('selected unknown application stays explicitly fixed with no invented evidence', async () => {
    const h = providerHarness(),
      o = await h.create(),
      pp = h.addProof(o.offering.id, o.revision.id, 'price'),
      p = await h.price(o, pp.link),
      a = await h.app(o, 'public_assessment', 'unknown'),
      f = await h.freeze(o, p, a)
    expect(f.input.inputManifest.publicAssessment?.id).toBe(a.id)
    expect(f.input.inputManifest.evidenceBindings.map((b) => b.role)).toEqual(['price'])
    expect(await h.service.readFrozen(h.ctx, h.scope, o.offering.id, f.input.id)).toEqual(f)
  })
  it('renewed allowed rights preserve old fixed rights and use new processing rights only for a new freeze', async () => {
    const h = providerHarness(),
      o = await h.create(),
      proof = h.addProof(o.offering.id, o.revision.id, 'price'),
      p = await h.price(o, proof.link),
      old = await h.freeze(o, p)
    const renewed = h.reviseRights(proof)
    expect(await h.service.readFrozen(h.ctx, h.scope, o.offering.id, old.input.id)).toEqual(old)
    const next = await h.freeze(o, p, null, 'renewed-rights')
    expect(next.input.inputManifest.evidenceBindings[0]?.captureRights.id).toBe(
      proof.binding.rights.id,
    )
    expect(next.input.inputManifest.evidenceBindings[0]?.processingRights.id).toBe(renewed.id)
    expect(old.input.inputManifest.evidenceBindings[0]?.processingRights.id).toBe(
      proof.binding.rights.id,
    )
  })
  it('stale channel update fails without changing either head or app count', async () => {
    const h = providerHarness(),
      o = await h.create()
    await h.app(o, 'public_assessment', 'first')
    await expect(h.app(o, 'public_assessment', 'stale')).rejects.toMatchObject({
      code: 'REVISION_CONFLICT',
    })
    expect(h.state.apps.size).toBe(1)
    expect(h.state.heads.size).toBe(1)
  })
  it('audit failure rolls back all offering writes', async () => {
    const h = providerHarness()
    h.failAudit = true
    await expect(h.create()).rejects.toThrow('mock audit failure')
    expect(h.state.offerings.size).toBe(0)
    expect(h.state.revisions.size).toBe(0)
    expect(h.state.audits).toEqual([])
  })
  it('wrong target entity is rejected before price insertion', async () => {
    const h = providerHarness(),
      o = await h.create(),
      proof = h.addProof(id(999), o.revision.id, 'price')
    await expect(h.price(o, proof.link)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(h.state.prices.size).toBe(0)
  })
  it('source withdrawal prevents new frozen inputs but preserves old authorized reads', async () => {
    const h = providerHarness(),
      o = await h.create(),
      proof = h.addProof(o.offering.id, o.revision.id, 'price'),
      p = await h.price(o, proof.link),
      f = await h.freeze(o, p)
    h.controls.set(proof.binding.source.id, 'withdrawn')
    await expect(h.freeze(o, p, null, 'after-withdrawal')).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    expect(await h.service.readFrozen(h.ctx, h.scope, o.offering.id, f.input.id)).toEqual(f)
    expect(h.state.frozen.size).toBe(1)
  })
  it('current rights revocation blocks old read and same-key replay without rewriting fixed input', async () => {
    const h = providerHarness(),
      o = await h.create(),
      proof = h.addProof(o.offering.id, o.revision.id, 'price'),
      p = await h.price(o, proof.link),
      f = await h.freeze(o, p),
      before = canonicalJson(f)
    h.reviseRights(proof, true)
    await expect(
      h.service.readFrozen(h.ctx, h.scope, o.offering.id, f.input.id),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    await expect(
      h.service.authorizeReplay(
        h.ctx,
        h.scope,
        o.offering.id,
        o.revision.id,
        [{ link: proof.link, role: 'price' }],
        h.tx,
      ),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(
      canonicalJson({ input: h.state.frozen.get(f.input.id), approvalTarget: f.approvalTarget }),
    ).toBe(before)
  })
  it('membership revoked at second read is rechecked before returning', async () => {
    const h = providerHarness(),
      o = await h.create()
    h.revokeOnRead = 2
    await expect(h.service.read(h.ctx, h.scope, o.offering.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })
  it('cross-mode read and forged frozen subtotal fail', async () => {
    const h = providerHarness(),
      o = await h.create()
    await expect(
      h.service.read(h.ctx, { ...h.scope, dataMode: 'customer' }, o.offering.id),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const proof = h.addProof(o.offering.id, o.revision.id, 'price'),
      p = await h.price(o, proof.link),
      f = await h.freeze(o, p)
    h.state.frozen.set(f.input.id, { ...f.input, priceSubtotal: { amount: '0', currency: 'USD' } })
    await expect(
      h.service.readFrozen(h.ctx, h.scope, o.offering.id, f.input.id),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
})
