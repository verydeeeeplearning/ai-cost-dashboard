import { createHash } from 'node:crypto'
import { vi } from 'vitest'
import {
  ProviderOfferings,
  type ProviderAuditEvent,
} from '@/application/providers/provider-offerings'
import type {
  ProviderOfferingRepository,
  ProviderOfferingWritePorts,
  ProviderOfferingUnitOfWork,
} from '@/application/providers/ports/provider-offering-repository'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseFixedEvidenceBinding } from '@/domain/enterprise/evidence-source'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type {
  ProviderOffering,
  ProviderOfferingRevision,
  ProviderPriceRevision,
  ProviderFrozenInput,
  ProviderEvidenceLink,
} from '@/domain/providers/provider-offering'
import type {
  ProviderApplicationHead,
  ProviderApplicationRevision,
} from '@/domain/providers/provider-evidence-applicability'
import { providerFrozenInputSchema } from '@/infrastructure/persistence/provider-offering-schema'
const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0')
const hash = (v: unknown) => createHash('sha256').update(canonicalJson(v)).digest('hex')
export const providerTestScope: EnterpriseScope = { organizationId: id(1), dataMode: 'demo' }
export const providerTestContext: RequestContext = {
  actor: { kind: 'user', userId: id(2), verifiedEmail: null, memberships: [], platformRoles: [] },
  requestId: 'provider-leaf-test',
  now: new Date('2026-10-09T00:00:00.000Z'),
}
export const providerTestFields = {
  providerKey: 'fixture-provider',
  providerName: 'Synthetic supplier fixture',
  region: 'fixture-region',
  sku: 'fixture-gpu',
  gpuModel: 'fixture-model',
  supportScope: 'unknown' as const,
  supportDetails: null,
  provenance: { sourceKind: 'synthetic_fixture' as const, syntheticDependency: true },
}
const unknown = (channel: 'public_assessment' | 'technical_measurement') => ({
  channel,
  status: 'unknown' as const,
  reason: 'Not assessed',
  differences: [],
  evidence: null,
  assessment: null,
  measurement: null,
})
const meta = (n: number) => ({
  id: id(n),
  entityId: id(n + 1),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: providerTestContext.now.toISOString(),
  createdBy: id(2),
})
const fixed = <T extends EnterpriseRevision>(v: T): T => {
  const { payloadHash: _hash, ...body } = v
  void _hash
  return { ...v, payloadHash: hash(body) }
}
export function providerHarness() {
  const scope = providerTestScope,
    ctx = providerTestContext
  let state = {
    offerings: new Map<string, ProviderOffering>(),
    revisions: new Map<string, ProviderOfferingRevision>(),
    prices: new Map<string, ProviderPriceRevision>(),
    heads: new Map<string, ProviderApplicationHead>(),
    apps: new Map<string, ProviderApplicationRevision>(),
    frozen: new Map<string, ProviderFrozenInput>(),
    audits: [] as ProviderAuditEvent[],
  }
  const evidence = new Map<string, EnterpriseFixedEvidenceBinding>()
  const controls = new Map<string, 'available' | 'withdrawn' | 'access_restricted'>()
  const rights = new Map<string, EnterpriseFixedEvidenceBinding['rights']>()
  const currentRights = new Map<string, string>()
  let revoked = false,
    failAudit = false,
    accessCalls = 0,
    revokeOnRead: number | null = null
  const same = (s: EnterpriseScope, v: EnterpriseScope) =>
    s.organizationId === v.organizationId && s.dataMode === v.dataMode
  const scoped = <T extends EnterpriseScope>(
    s: EnterpriseScope,
    m: Map<string, T>,
    key: string,
  ) => {
    const value = m.get(key)
    return value && same(s, value) ? value : null
  }
  const key = (s: EnterpriseScope, r: string, c: string) =>
    s.organizationId + ':' + s.dataMode + ':' + r + ':' + c
  const repo: ProviderOfferingRepository = {
    list: async (s, limit) =>
      [...state.offerings.values()].filter((v) => same(s, v)).slice(0, limit),
    getOffering: async (s, i) => scoped(s, state.offerings, i),
    getRevision: async (s, i) => scoped(s, state.revisions, i),
    getPrice: async (s, i) => scoped(s, state.prices, i),
    listPrices: async (s, r) =>
      [...state.prices.values()]
        .filter((v) => same(s, v) && v.offeringRevisionId === r)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
    getApplication: async (s, i) => scoped(s, state.apps, i),
    getFrozenInput: async (s, i) => scoped(s, state.frozen, i),
    getApplicationHead: async (s, r, c) => state.heads.get(key(s, r, c)) ?? null,
    insertOffering: async (o, r) => {
      state.offerings.set(o.id, o)
      state.revisions.set(r.id, r)
    },
    appendRevision: async (r, expected, g) => {
      const head = state.offerings.get(r.entityId)
      if (!head || head.currentRevisionId !== expected || head.generation !== g) return false
      state.revisions.set(r.id, r)
      state.offerings.set(head.id, { ...head, currentRevisionId: r.id, generation: g + 1 })
      return true
    },
    insertPrice: async (r) => {
      state.prices.set(r.id, r)
    },
    appendApplication: async (r, expected, g) => {
      const k = key(r, r.offeringRevisionId, r.channel),
        head = state.heads.get(k)
      if ((head?.currentRevisionId ?? null) !== expected || (head?.generation ?? 0) !== g)
        return false
      state.apps.set(r.id, r)
      state.heads.set(k, {
        organizationId: r.organizationId,
        dataMode: r.dataMode,
        entityId: r.entityId,
        offeringId: r.offeringId,
        offeringRevisionId: r.offeringRevisionId,
        channel: r.channel,
        currentRevisionId: r.id,
        generation: g + 1,
      })
      return true
    },
    insertFrozenInput: async (v) => {
      if (!providerFrozenInputSchema.safeParse(v).success)
        throw new PlatformError('INTEGRITY_VIOLATION')
      state.frozen.set(v.id, v)
    },
  }
  const access = {
    requireReadAccess: vi.fn(async () => {
      accessCalls++
      if (revoked || accessCalls === revokeOnRead) throw new PlatformError('FORBIDDEN')
      return ctx.actor as Extract<RequestContext['actor'], { kind: 'user' }>
    }),
    requireWriteAccess: vi.fn(async () => {
      if (revoked) throw new PlatformError('FORBIDDEN')
      return ctx.actor as Extract<RequestContext['actor'], { kind: 'user' }>
    }),
  }
  const proofReader = {
    readFixedEvidenceBinding: vi.fn(async (_s: unknown, e: string, a: string, r: string) => {
      const v = evidence.get(e)
      return v && v.applicability.id === a && v.applicability.target.revisionId === r ? v : null
    }),
    getSourceControl: vi.fn(async (_s: unknown, i: string) => ({
      state: controls.get(i) ?? 'available',
    })),
    requireCurrentRights: vi.fn(async (_s: unknown, s: string) => {
      const right = rights.get(currentRights.get(s) ?? '')
      if (!right || right.permissions.read !== 'allowed' || right.permissions.process !== 'allowed')
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      return right
    }),
    getRightsRevision: vi.fn(async (_s: unknown, i: string) => rights.get(i) ?? null),
  }
  const tx: ProviderOfferingWritePorts = {
    providerOfferings: repo,
    evidence: proofReader as unknown as ProviderOfferingWritePorts['evidence'],
    currentAccess: access,
    idempotency: { complete: vi.fn() },
    audit: { append: vi.fn() },
  }
  const run = async <T>(work: (p: ProviderOfferingWritePorts) => Promise<T>) => {
    const before = structuredClone(state)
    try {
      return await work(tx)
    } catch (e) {
      state = before
      throw e
    }
  }
  const uow: ProviderOfferingUnitOfWork = {
    readSnapshot: async (w) => w(tx),
    writeSnapshot: run,
    run,
  }
  const service = new ProviderOfferings({
    unitOfWork: uow,
    hasher: { sha256Hex: async (v: string) => createHash('sha256').update(v).digest('hex') },
    writerEnabled: true,
    recordProviderAudit: async (_tx, _ctx, e) => {
      if (failAudit) throw new Error('mock audit failure')
      state.audits.push(e)
    },
  })
  let seq = 100
  const addProof = (
    owner: string,
    revision: string,
    channel: 'price' | 'public_assessment' | 'technical_measurement',
    status: 'exact' | 'compatible' | 'approximate' = 'exact',
  ) => {
    const n = seq
    seq += 20
    const context = { scope: 'public' as const },
      sourceKind =
        channel === 'price'
          ? ('official_price' as const)
          : channel === 'public_assessment'
            ? ('editorial_assessment' as const)
            : ('public_benchmark' as const)
    const source = fixed({
      ...meta(n),
      context,
      sourceKind,
      publisher: 'Synthetic provider fixture',
      sourceLocation: 'document:provider-fixture',
      accessMethod: 'upload' as const,
      sourceUnit: 'item',
      sourceSchemaVersion: 'fixture/1',
      catalogSourceId: null,
    })
    const right = fixed({
      ...meta(n + 2),
      sourceRevisionId: source.id,
      sourceKind,
      checkedAt: ctx.now.toISOString(),
      evidenceLocation: 'document:fixture-rights',
      permissions: {
        read: 'allowed' as const,
        store: 'allowed' as const,
        process: 'allowed' as const,
        internal_report: 'allowed' as const,
        external_report: 'unconfirmed' as const,
        redistribute: 'unconfirmed' as const,
      },
      validFrom: null,
      validUntil: null,
      attribution: null,
      restrictions: ['Synthetic only'],
    })
    const capture = fixed({
      ...meta(n + 4),
      context,
      sourceRevisionId: source.id,
      rightsRevisionId: right.id,
      capture: {
        mode: 'link_only' as const,
        sourceLocation: source.sourceLocation,
        storageLocation: null,
        bodyStored: false,
        rawBytesHash: null,
        capturedAt: ctx.now.toISOString(),
        mimeType: null,
        encoding: null,
        byteLength: null,
      },
      storage: { kind: 'none' as const },
    })
    const evidenceRevision = fixed({
      ...meta(n + 6),
      context,
      sourceRevisionId: source.id,
      captureRevisionId: capture.id,
      rightsRevisionId: right.id,
      provenance: { sourceKind, syntheticDependency: true },
      obtainedBy: 'estimated' as const,
      method: null,
      population: null,
      measurementBoundary: null,
      originalUnit: 'item',
      completeness: 'unknown' as const,
      missingScope: null,
      referenceRevisionId: null,
    })
    // Explicit future-target mock: common E02 provider_offering registration is integrator-owned.
    const applicability = fixed({
      ...meta(n + 8),
      context: { scope: 'organization' as const, ...scope },
      evidenceContext: context,
      evidenceRevisionId: evidenceRevision.id,
      target: { type: 'provider_offering', entityId: owner, revisionId: revision },
      status,
      reviewedAs: 'general_reference' as const,
      differences: [],
      reason: 'Synthetic test applicability',
      reviewerId: id(2),
      reviewedAt: ctx.now.toISOString(),
    })
    const binding = {
      source,
      capture,
      rights: right,
      evidence: evidenceRevision,
      applicability,
    } as unknown as EnterpriseFixedEvidenceBinding
    evidence.set(evidenceRevision.id, binding)
    rights.set(right.id, right)
    currentRights.set(source.id, right.id)
    controls.set(source.id, 'available')
    const link: ProviderEvidenceLink = {
      context,
      evidenceRevisionId: evidenceRevision.id,
      applicabilityRevisionId: applicability.id,
    }
    return { link, binding }
  }
  const reviseRights = (proof: ReturnType<typeof addProof>, denied = false) => {
    const old = rights.get(currentRights.get(proof.binding.source.id) ?? '')!
    const next = fixed({
      ...old,
      id: id(seq++),
      parentRevisionId: old.id,
      revisionNo: old.revisionNo + 1,
      permissions: {
        ...old.permissions,
        read: denied ? ('denied' as const) : ('allowed' as const),
      },
    })
    rights.set(next.id, next)
    currentRights.set(next.sourceRevisionId, next.id)
    return next
  }
  const create = () =>
    service.create(ctx, { scope, fields: providerTestFields, logicalCommandId: 'create' })
  const app = (
    o: Awaited<ReturnType<typeof create>>,
    channel: 'public_assessment' | 'technical_measurement',
    command: string,
    previous: ProviderApplicationRevision | null = null,
    evidenceLink: ProviderEvidenceLink | null = null,
    status: 'unknown' | 'exact' = 'unknown',
  ) =>
    service.recordApplication(ctx, {
      scope,
      offeringId: o.offering.id,
      offeringRevisionId: o.revision.id,
      logicalCommandId: command,
      expectedRevisionId: previous?.id ?? null,
      expectedGeneration: previous?.revisionNo ?? 0,
      fields: {
        ...unknown(channel),
        status,
        evidence: evidenceLink,
        assessment:
          channel === 'public_assessment' && status === 'exact' ? { score: '8', grade: 'A' } : null,
        measurement:
          channel === 'technical_measurement' && status === 'exact'
            ? { name: 'fixture throughput', value: '42', unit: 'item/s' }
            : null,
      },
    })
  const price = (
    o: Awaited<ReturnType<typeof create>>,
    link: ProviderEvidenceLink,
    amount = '6.88',
    command = 'price',
    previousPriceRevisionId: string | null = null,
  ) =>
    service.recordPrice(ctx, {
      scope,
      offeringId: o.offering.id,
      offeringRevisionId: o.revision.id,
      logicalCommandId: command,
      previousPriceRevisionId,
      fields: {
        priceBasis: 'public_reference',
        catalogId: null,
        unitPrice: { amount, currency: 'USD', unit: 'gpu_hour' },
        period: {
          start: '2026-10-01T00:00:00.000Z',
          end: '2026-11-01T00:00:00.000Z',
          timeZone: 'UTC',
        },
        evidence: link,
      },
    })
  const freeze = (
    o: Awaited<ReturnType<typeof create>>,
    p: ProviderPriceRevision,
    a: ProviderApplicationRevision | null = null,
    command = 'freeze',
  ) =>
    service.freeze(ctx, {
      scope,
      offeringId: o.offering.id,
      offeringRevisionId: o.revision.id,
      priceRevisionId: p.id,
      publicAssessmentRevisionId: a?.id ?? null,
      technicalMeasurementRevisionId: null,
      quantity: '46720',
      purpose: 'approval_input',
      logicalCommandId: command,
    })
  return {
    service,
    repo,
    tx,
    uow,
    scope,
    ctx,
    create,
    app,
    price,
    freeze,
    addProof,
    reviseRights,
    access,
    proofReader,
    evidence,
    rights,
    controls,
    get state() {
      return state
    },
    set revoked(v: boolean) {
      revoked = v
    },
    set failAudit(v: boolean) {
      failAudit = v
    },
    set revokeOnRead(v: number) {
      revokeOnRead = v
    },
  }
}
