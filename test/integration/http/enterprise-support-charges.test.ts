import { randomUUID } from 'node:crypto'
import { beforeEach, afterEach, describe, expect, it } from 'vitest'
import {
  createEnterpriseSupportChargeRoutes,
  type EnterpriseSupportChargeApiDependencies,
} from '@/infrastructure/http/routes/enterprise-support-charges-api'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { EVIDENCE_TIME, evidenceRights } from '../../support/enterprise-evidence'
import { ORG_ID, USER_ID, SECOND_ORG_ID } from '../../support/platform-db'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'

describe('synthetic support charge HTTP with production UoW and fixed source evidence', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>
  let old: Awaited<ReturnType<typeof f.saveRecords>>
  let deps: EnterpriseSupportChargeApiDependencies
  let routes: ReturnType<typeof createEnterpriseSupportChargeRoutes>
  let source: typeof f.ledger
  let boundary: typeof f.boundary
  beforeEach(async () => {
    f = await createEnterpriseLineageFixedRecords()
    old = await f.saveRecords(true)
    const b = {
      ...old.boundary,
      id: randomUUID(),
      entityId: randomUUID(),
      categoryScope: old.boundary.categoryScope.map((entry) =>
        entry.categoryId === 'maintenance_support'
          ? { ...entry, status: 'included' as const, reason: null }
          : entry,
      ),
    }
    boundary = { ...b, payloadHash: computeTcaRevisionHash(b) }
    const l = {
      ...old.line,
      id: randomUUID(),
      entityId: randomUUID(),
      economicEventId: randomUUID(),
      boundaryRevisionId: boundary.id,
    }
    const line = { ...l, payloadHash: computeTcaRevisionHash(l) }
    const v = {
      ...old.ledger,
      id: randomUUID(),
      entityId: randomUUID(),
      boundaryRevisionId: boundary.id,
      lines: [line],
    }
    source = { ...v, payloadHash: computeTcaRevisionHash(v) }
    await f.uow.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...f.scope,
        id: source.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: source.createdAt,
        updatedAt: source.createdAt,
        createdBy: USER_ID,
      })
      await tx.costLedgers.insertBoundaryRevision(boundary)
      await tx.costLedgers.insertCostLineRevision(line)
      expect(
        await tx.costLedgers.saveLedgerRevision(f.scope, {
          revision: source,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    const config = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!config.ok) throw new Error('synthetic HTTP config')
    deps = {
      config: config.config,
      requestId: randomUUID,
      now: () => 0,
      requestNow: () => new Date(EVIDENCE_TIME),
      log: () => {},
      currentActor: { current: async () => f.actor },
      unitOfWork: f.uow,
      currentAccess: f.currentAccess,
      hasher: f.deps.hasher,
      ids: f.deps.ids,
      capabilities: enterpriseCapabilities({ tca: true }),
      idempotency: {
        unitOfWork: f.uow,
        store: new DrizzleIdempotencyStore(f.database.db),
        hasher: f.deps.hasher,
      },
    }
    routes = createEnterpriseSupportChargeRoutes(deps)
  }, 60000)
  afterEach(async () => f?.database.close())
  async function call(
    key: keyof typeof routes,
    tail: string,
    body?: unknown,
    idem = randomUUID(),
    params: Record<string, string> = {},
  ) {
    const organizationId = params.organizationId ?? ORG_ID
    return routes[key](
      new Request(`https://example.test/api/organizations/${organizationId}/enterprise${tail}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers:
          body === undefined
            ? {}
            : {
                Origin: 'https://example.test',
                Authorization: 'Bearer synthetic-session',
                'Content-Type': 'application/json',
                'Idempotency-Key': idem,
              },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      { params: Promise.resolve({ organizationId, ...params }) },
    )
  }
  const fields = () => ({
    dataMode: 'demo',
    boundaryRevisionId: boundary.id,
    name: 'Synthetic support policy',
    policy: {
      version: 1,
      kind: 'rate',
      currency: 'KRW',
      rateBasis: 'declared_assumption',
      rate: '0.1',
      minimumAmount: null,
      maximumAmount: null,
    },
    evidence: [],
    assumptions: ['Synthetic demo assumption; not a contract, payment or benefit'],
  })
  async function policy() {
    const response = await call('supportPolicyCreate', '/support-policies', fields())
    expect(response.status, await response.clone().text()).toBe(201)
    return response.json()
  }
  const selection = (policyRevisionId: string) => ({
    dataMode: 'demo',
    ledgerRevisionId: source.id,
    expectedLedgerGeneration: 1,
    policyRevisionId,
    baseLineRevisionIds: [source.lines[0]!.id],
    cashDate: null,
  })
  async function preview(policyRevisionId: string) {
    const response = await call(
      'supportPreview',
      '/support-charges/preview',
      selection(policyRevisionId),
    )
    expect(response.status, await response.clone().text()).toBe(200)
    return response.json()
  }
  async function counts() {
    return (
      await f.database.client.query<{
        calculations: number
        policies: number
        lines: number
        ledgers: number
        audits: number
      }>(
        'select (select count(*)::int from tca_support_charge_calculations) as calculations,(select count(*)::int from tca_support_charge_policy_revisions) as policies,(select count(*)::int from tca_cost_line_revisions) as lines,(select count(*)::int from tca_ledger_revisions) as ledgers,(select count(*)::int from audit_events) as audits',
      )
    ).rows
  }
  async function save() {
    const p = await policy()
    const view = await preview(p.revision.id)
    const body = { ...selection(p.revision.id), previewFingerprint: view.previewFingerprint }
    const key = randomUUID()
    const response = await call('supportRecord', '/support-charges', body, key)
    expect(response.status, await response.clone().text()).toBe(201)
    return { policy: p, body, key, record: await response.json() }
  }
  async function rights(read: 'allowed' | 'denied', process: 'allowed' | 'denied') {
    const previous = await f.uow.readSnapshot(async (tx) => {
      const control = await tx.evidence.getSourceControl(f.context, f.source.id)
      if (!control?.currentRightsRevisionId) throw new Error('fixed rights head required')
      const current = await tx.evidence.getRightsRevision(
        f.context,
        control.currentRightsRevisionId,
      )
      if (!current) throw new Error('fixed rights revision required')
      return current
    })
    return new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      {
        ...evidenceRights,
        permissions: { ...evidenceRights.permissions, read, process, internal_report: 'allowed' },
      },
      { revisionId: previous.id, generation: previous.revisionNo },
    )
  }

  it('policy create/replay/read, stable read-only preview, record/replay/read and TC freeze preserve the original records', async () => {
    const original = await f.snapshot()
    const key = randomUUID()
    const created = await call('supportPolicyCreate', '/support-policies', fields(), key)
    expect(created.status, await created.clone().text()).toBe(201)
    const p = await created.json()
    const before = await counts()
    expect(
      await (await call('supportPolicyCreate', '/support-policies', fields(), key)).json(),
    ).toEqual(p)
    const readPolicy = await call(
      'supportPolicyRead',
      `/support-policies/${p.policy.id}?dataMode=demo`,
      undefined,
      randomUUID(),
      { policyId: p.policy.id },
    )
    expect(readPolicy.status).toBe(200)
    expect(readPolicy.headers.get('cache-control')).toBe('private, no-store')
    const first = await preview(p.revision.id),
      second = await preview(p.revision.id)
    expect(first.previewFingerprint).toBe(second.previewFingerprint)
    expect(first.line.originalAmount).toEqual({
      status: 'calculated',
      value: { amount: '500000', currency: 'KRW' },
    })
    expect(await counts()).toEqual(before)
    const body = { ...selection(p.revision.id), previewFingerprint: first.previewFingerprint },
      idem = randomUUID()
    const response = await call('supportRecord', '/support-charges', body, idem)
    expect(response.status, await response.clone().text()).toBe(201)
    const record = await response.json(),
      after = await counts()
    expect(record.total.total).toEqual({
      status: 'calculated',
      value: { amount: '5500000', currency: 'KRW' },
    })
    expect(await (await call('supportRecord', '/support-charges', body, idem)).json()).toEqual(
      record,
    )
    expect(await counts()).toEqual(after)
    expect(
      (
        await call(
          'supportRecord',
          '/support-charges',
          { ...body, previewFingerprint: 'f'.repeat(64) },
          idem,
        )
      ).status,
    ).toBe(409)
    const read = await call(
      'supportRead',
      `/support-charges/${record.calculation.id}?dataMode=demo`,
      undefined,
      randomUUID(),
      { calculationId: record.calculation.id },
    )
    expect(read.status).toBe(200)
    expect(await read.json()).toMatchObject({
      calculation: record.calculation,
      line: record.line,
      syntheticDependency: true,
    })
    expect((await f.snapshot()).raw).toBe(original.raw)
    const tca = createEnterpriseTcaRoutes(deps)
    const scenario = {
      ...old.record.document.scenario,
      tca: {
        ...old.record.document.scenario.tca,
        boundaryRevisionId: boundary.id,
        boundaryHash: boundary.payloadHash,
        ledgerRevisionId: record.revision.id,
        ledgerHash: record.revision.payloadHash,
      },
    }
    const request = (value: unknown, preview = false) =>
      new Request(
        `https://example.test/api/organizations/${ORG_ID}/enterprise/tca-evaluations${preview ? '/preview' : ''}`,
        {
          method: 'POST',
          headers: {
            Origin: 'https://example.test',
            Authorization: 'Bearer synthetic-session',
            'Content-Type': 'application/json',
            'Idempotency-Key': randomUUID(),
          },
          body: JSON.stringify(value),
        },
      )
    const evaluated = await tca.tcaPreview(request({ scenario }, true), {
      params: Promise.resolve({ organizationId: ORG_ID }),
    })
    expect(evaluated.status, await evaluated.clone().text()).toBe(200)
    const document = await evaluated.json()
    expect(document.inputManifest.supportBindings[0].sourceEvidenceBindings).toHaveLength(1)
    expect(
      document.inputManifest.supportBindings[0].sourceEvidenceBindings[0].processingRights.id,
    ).toBe(f.capture.rightsRevisionId)
    const frozen = await tca.tcaFreeze(
      request({ scenario, previewFingerprint: document.fingerprint }),
      { params: Promise.resolve({ organizationId: ORG_ID }) },
    )
    expect(frozen.status, await frozen.clone().text()).toBe(201)
    expect((await frozen.json()).document).toEqual(document)
  })

  it('explicit policy correction preserves the prior fixed calculation and rejects a stale revision without extra rows', async () => {
    const saved = await save(),
      before = await counts()
    const revisedFields = {
      ...fields(),
      policy: { ...fields().policy, rate: '0.2' },
      expectedRevisionId: saved.policy.revision.id,
      expectedGeneration: 1,
    }
    const corrected = await call(
      'supportPolicyRevise',
      `/support-policies/${saved.policy.policy.id}/revisions`,
      revisedFields,
      randomUUID(),
      { policyId: saved.policy.policy.id },
    )
    expect(corrected.status, await corrected.clone().text()).toBe(201)
    const after = await counts()
    expect(after[0]!.policies).toBe(before[0]!.policies + 1)
    expect(
      (
        await call(
          'supportPolicyRevise',
          `/support-policies/${saved.policy.policy.id}/revisions`,
          revisedFields,
          randomUUID(),
          { policyId: saved.policy.policy.id },
        )
      ).status,
    ).toBe(409)
    expect(await counts()).toEqual(after)
    const read = await call(
      'supportRead',
      `/support-charges/${saved.record.calculation.id}?dataMode=demo`,
      undefined,
      randomUUID(),
      { calculationId: saved.record.calculation.id },
    )
    expect(await read.json()).toMatchObject({
      calculation: saved.record.calculation,
      policy: saved.policy.revision,
    })
  })

  it('stale preview, invalid base and customer writes preserve the current ledger and audit rows', async () => {
    const p = await policy(),
      view = await preview(p.revision.id),
      before = await counts()
    expect(
      (
        await call('supportRecord', '/support-charges', {
          ...selection(p.revision.id),
          previewFingerprint: 'f'.repeat(64),
        })
      ).status,
    ).toBe(409)
    expect(
      (
        await call('supportPreview', '/support-charges/preview', {
          ...selection(p.revision.id),
          baseLineRevisionIds: [randomUUID()],
        })
      ).status,
    ).toBe(404)
    expect(
      (
        await call('supportRecord', '/support-charges', {
          ...selection(p.revision.id),
          dataMode: 'customer',
          previewFingerprint: view.previewFingerprint,
        })
      ).status,
    ).toBe(422)
    expect(await counts()).toEqual(before)
  })

  it('process withdrawal blocks new processing and idempotent replay while immutable read remains available', async () => {
    const saved = await save(),
      before = await counts()
    await rights('allowed', 'denied')
    const afterRights = await counts()
    expect(
      (
        await call(
          'supportPreview',
          '/support-charges/preview',
          selection(saved.policy.revision.id),
        )
      ).status,
    ).toBe(409)
    expect((await call('supportRecord', '/support-charges', saved.body, saved.key)).status).toBe(
      403,
    )
    expect(
      (
        await call('supportPreview', '/support-charges/preview', {
          ...selection(saved.policy.revision.id),
          ledgerRevisionId: saved.record.revision.id,
          expectedLedgerGeneration: saved.record.ledger.generation,
        })
      ).status,
    ).toBe(403)
    expect(await counts()).toEqual(afterRights)
    const read = await call(
      'supportRead',
      `/support-charges/${saved.record.calculation.id}?dataMode=demo`,
      undefined,
      randomUUID(),
      { calculationId: saved.record.calculation.id },
    )
    expect(read.status, await read.clone().text()).toBe(200)
    expect(await read.json()).toMatchObject({ calculation: saved.record.calculation })
    expect(afterRights[0]!.calculations).toBe(before[0]!.calculations)
  })

  it('current read revocation, organization/mode mismatch and removed membership deny the stored source projection', async () => {
    const saved = await save()
    const params = { calculationId: saved.record.calculation.id }
    expect(
      (
        await call(
          'supportRead',
          `/support-charges/${saved.record.calculation.id}?dataMode=customer`,
          undefined,
          randomUUID(),
          params,
        )
      ).status,
    ).toBe(404)
    expect(
      (
        await call(
          'supportRead',
          `/support-charges/${saved.record.calculation.id}?dataMode=demo`,
          undefined,
          randomUUID(),
          { ...params, organizationId: SECOND_ORG_ID },
        )
      ).status,
    ).toBe(404)
    await rights('denied', 'allowed')
    const denied = await call(
      'supportRead',
      `/support-charges/${saved.record.calculation.id}?dataMode=demo`,
      undefined,
      randomUUID(),
      params,
    )
    expect(denied.status).toBe(403)
    expect(await denied.text()).not.toContain('500000')
    await f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect(
      (
        await call(
          'supportRead',
          `/support-charges/${saved.record.calculation.id}?dataMode=demo`,
          undefined,
          randomUUID(),
          params,
        )
      ).status,
    ).toBe(404)
  })

  it('registered audit failure rolls back the proof, line, ledger head and successful idempotency response', async () => {
    const p = await policy(),
      view = await preview(p.revision.id),
      before = await counts()
    const faulty: EnterpriseUnitOfWork = {
      readSnapshot: f.uow.readSnapshot.bind(f.uow),
      writeSnapshot: (work) =>
        f.uow.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              append: async () => {
                throw new Error('synthetic audit failure')
              },
            },
          }),
        ),
      run: (work) => faulty.writeSnapshot(work),
    }
    routes = createEnterpriseSupportChargeRoutes({
      ...deps,
      unitOfWork: faulty,
      idempotency: { ...deps.idempotency!, unitOfWork: faulty },
    })
    const key = randomUUID()
    expect(
      (
        await call(
          'supportRecord',
          '/support-charges',
          { ...selection(p.revision.id), previewFingerprint: view.previewFingerprint },
          key,
        )
      ).status,
    ).toBe(500)
    expect(await counts()).toEqual(before)
    expect(
      (
        await f.database.client.query(
          'select key from idempotency_keys where key=$1 and response_status<400',
          [key],
        )
      ).rows,
    ).toHaveLength(0)
  })

  it('strict policy/query parsing rejects unknown fields and duplicate query keys', async () => {
    const before = await counts()
    expect(
      (
        await call('supportPolicyCreate', '/support-policies', {
          ...fields(),
          policy: { ...fields().policy, hiddenRate: '0.5' },
        })
      ).status,
    ).toBe(422)
    expect(
      (await call('supportPolicyCreate', '/support-policies', { ...fields(), amount: '500000' }))
        .status,
    ).toBe(400)
    const p = await policy()
    expect(
      (
        await call(
          'supportPolicyRead',
          `/support-policies/${p.policy.id}?dataMode=demo&dataMode=customer`,
          undefined,
          randomUUID(),
          { policyId: p.policy.id },
        )
      ).status,
    ).toBe(400)
    expect((await counts())[0]!.calculations).toBe(before[0]!.calculations)
  })
})
