import { requireTcaLedgerReadAccess } from '@/application/tca/ledger-read-access'
import { Decimal } from '@/domain/value-objects/decimal'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { fixedEvidenceRevision } from '../../support/enterprise-evidence'
import { TcaEvaluations } from '@/application/tca/evaluations'
import type { ScenarioInput7 } from '@/application/tca/documents'
import { seedWorkloadMappingEvidence } from '../../support/workload-mapping-evidence'
import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { WorkloadMappings } from '@/application/enterprise/use-cases/workload-mappings'
import {
  createLegacyPlanLedgerRoutes,
  type LegacyPlanLedgerApiDependencies,
} from '@/infrastructure/http/routes/enterprise-legacy-plan-ledgers-api'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import { TCA_CATEGORIES } from '@/domain/tca/cost-boundary-revision'
import { createWorkloadMappingFixture } from '../../support/enterprise-workload-mapping'
import { mappingSource } from '../../support/workload-mapping-fixtures'
import { SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
let f: Awaited<ReturnType<typeof createWorkloadMappingFixture>>
let deps: LegacyPlanLedgerApiDependencies
let routes: ReturnType<typeof createLegacyPlanLedgerRoutes>
let body: Parameters<
  ReturnType<typeof createLegacyPlanLedgerRoutes>['legacyPlanPreview']
>[0] extends Request
  ? Record<string, unknown>
  : never
const now = '2026-10-08T00:00:00.000Z'
beforeEach(async () => {
  f = await createWorkloadMappingFixture()
  const source = await f.unitOfWork.readSnapshot((tx) =>
    tx.workloadMappings.readScenarioSource(f.scope, {
      projectId: f.project.id,
      scenarioRevisionId: f.saved.revision.id,
    }),
  )
  const mappings = new WorkloadMappings(f.deps)
  for (const templateWorkloadId of source!.templateWorkloadIds)
    await mappings.register(f.context, {
      scope: f.scope,
      fields: {
        projectId: f.project.id,
        scenarioRevisionId: f.saved.revision.id,
        expectedScenarioHeadRevisionId: source!.scenarioHeadRevisionId!,
        expectedInputHash: source!.inputHash,
        templateWorkloadId,
        quantity: mappingSource.quantity,
        assumptionReason: 'Synthetic original planning registration',
      },
    })
  const uow = new DrizzleEnterpriseUnitOfWork(f.database.db)
  const fixed = await uow.readSnapshot((tx) =>
    tx.legacyPlanReplay!.read(f.scope, f.saved.run.id, 'selected', USER_ID),
  )
  const periods = fixed!.replay.nativePeriods.map((p) => ({
    periodId: p.periodId,
    nativeMonths: p.months,
    servicePeriod: { start: '2026-01-01T00:00:00Z', end: '2027-01-01T00:00:00Z', timeZone: 'UTC' },
    cashDate: null,
    mappingPolicy: 'explicit_assumption' as const,
    mappingReason: 'Synthetic fixed calendar mapping',
  }))
  const raw: CostBoundaryRevision = {
    ...f.scope,
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: now,
    createdBy: USER_ID,
    target: {
      type: 'project',
      projectId: f.project.id,
      workloadIds: fixed!.source.classifications.map((c) => c.projectWorkloadId),
    },
    period: periods[0]!.servicePeriod,
    reportingCurrency: fixed!.replay.calculationCurrency,
    recognitionBasis: 'period_cost',
    taxonomyVersion: 'tca-taxonomy/1',
    taxPolicy: 'reported',
    fxPolicyRevisionId: null,
    allocationPolicyRevisionId: null,
    categoryScope: TCA_CATEGORIES.map((categoryId) => ({
      categoryId,
      status: 'included',
      reason: null,
      ownerRole: 'plan_owner',
    })),
    expectedInputs: [],
  }
  const boundary = { ...raw, payloadHash: computeTcaRevisionHash(raw) }
  await uow.writeSnapshot((tx) => tx.costLedgers.insertBoundaryRevision(boundary))
  const config = parsePlatformConfig({
    DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
    CLERK_SECRET_KEY: 'sk_test_fixture',
  })
  if (!config.ok) throw new Error('fixture config')
  deps = {
    config: config.config,
    requestId: randomUUID,
    now: () => 0,
    requestNow: () => new Date(now),
    log: () => {},
    currentActor: { current: async () => f.context.actor },
    unitOfWork: uow,
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
    hasher: f.deps.hasher,
    ids: { next: randomUUID },
    capabilities: enterpriseCapabilities({ tca: true }),
    idempotency: {
      unitOfWork: uow,
      store: new DrizzleIdempotencyStore(f.database.db),
      hasher: f.deps.hasher,
    },
  }
  routes = createLegacyPlanLedgerRoutes(deps)
  body = {
    dataMode: 'demo',
    sourceRunId: f.saved.run.id,
    selection: 'selected',
    boundaryRevisionId: boundary.id,
    periods,
    periodIds: [periods[0]!.periodId],
  }
}, 60000)
afterEach(async () => f?.database.close())
const path = () => `/api/organizations/${f.scope.organizationId}/enterprise`
async function post(
  kind: 'legacyPlanPreview' | 'legacyPlanCreate',
  value: unknown,
  key = randomUUID(),
) {
  return routes[kind](
    new Request(
      'http://localhost' +
        path() +
        '/legacy-plan-ledgers' +
        (kind === 'legacyPlanPreview' ? '/preview' : ''),
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer fixture-token',
          origin: 'http://localhost',
          'idempotency-key': key,
        },
        body: JSON.stringify(value),
      },
    ),
    { params: Promise.resolve({ organizationId: f.scope.organizationId }) },
  )
}
async function counts() {
  return (
    await f.database.client.query(
      `select (select count(*)::int from tca_legacy_plan_projections) as proofs,(select count(*)::int from tca_cost_line_revisions) as lines,(select count(*)::int from tca_ledger_revisions) as revisions,(select count(*)::int from audit_events) as audits,(select count(*)::int from idempotency_keys where response_status<400 and route like '%/enterprise/legacy-plan-ledgers%') as success_keys,(select count(*)::int from idempotency_keys where status='in_progress' and route like '%/enterprise/legacy-plan-ledgers%') as pending_keys`,
    )
  ).rows
}
async function preview() {
  const r = await post('legacyPlanPreview', body)
  expect(r.status, await r.clone().text()).toBe(200)
  return r.json()
}
describe('server fixed legacy source producer HTTP', () => {
  it('preview is read-only and stable; create/replay/read then explicit TC freeze preserve original run', async () => {
    const old = (
      await f.database.client.query(
        'select input::text,input_hash from scenario_revisions where id=$1',
        [f.saved.revision.id],
      )
    ).rows
    const before = await counts(),
      a = await preview(),
      b = await preview()
    expect(a.previewFingerprint).toBe(b.previewFingerprint)
    expect(await counts()).toEqual(before)
    const key = randomUUID(),
      saved = await post(
        'legacyPlanCreate',
        { ...body, previewFingerprint: a.previewFingerprint },
        key,
      )
    expect(saved.status, await saved.clone().text()).toBe(201)
    const record = await saved.json(),
      after = await counts()
    await deps.unitOfWork.readSnapshot(async (tx) => {
      const ledger = await tx.costLedgers.getLedgerRevision(f.scope, record.revision.id)
      const boundary = await tx.costLedgers.getBoundaryRevision(f.scope, ledger!.boundaryRevisionId)
      await requireTcaLedgerReadAccess(
        tx,
        f.context,
        boundary!,
        ledger!,
        deps.hasher,
        'internal_report',
      )
    })
    expect(record.generation).toBe(1)
    expect(record.revision.lines).toHaveLength(a.lines.length)
    const replay = await post(
      'legacyPlanCreate',
      { ...body, previewFingerprint: a.previewFingerprint },
      key,
    )
    expect(replay.status).toBe(201)
    expect(await replay.json()).toEqual(record)
    expect(await counts()).toEqual(after)
    const read = await routes.legacyPlanRead(
      new Request(
        'http://localhost' +
          path() +
          '/legacy-plan-projections/' +
          record.projection.id +
          '?dataMode=demo',
      ),
      {
        params: Promise.resolve({
          organizationId: f.scope.organizationId,
          projectionId: record.projection.id,
        }),
      },
    )
    expect(read.status).toBe(200)
    expect(await read.json()).toEqual(record.projection)
    const tc = createEnterpriseTcaRoutes(deps),
      parameters = { params: Promise.resolve({ organizationId: f.scope.organizationId }) },
      req = (v: unknown) =>
        new Request('http://localhost' + path() + '/tca-evaluations/preview', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: 'Bearer fixture-token',
            origin: 'http://localhost',
            'idempotency-key': randomUUID(),
          },
          body: JSON.stringify(v),
        })
    const evaluated = await tc.tcaPreview(req({ scenario: record.scenario }), parameters)
    expect(evaluated.status, await evaluated.clone().text()).toBe(200)
    const document = await evaluated.json()
    const frozen = await tc.tcaFreeze(
      req({ scenario: record.scenario, previewFingerprint: document.fingerprint }),
      parameters,
    )
    expect(frozen.status, await frozen.clone().text()).toBe(201)
    expect(
      (
        await f.database.client.query(
          'select input::text,input_hash from scenario_revisions where id=$1',
          [f.saved.revision.id],
        )
      ).rows,
    ).toEqual(old)
  })
  it('stale/forged fields and mode/organization/archival are rejected without partial ledger writes', async () => {
    const a = await preview(),
      before = await counts()
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: '0'.repeat(64) })).status,
    ).toBe(409)
    expect(await counts()).toEqual(before)
    expect(
      (
        await post('legacyPlanCreate', {
          ...body,
          previewFingerprint: a.previewFingerprint,
          amount: 1,
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await post('legacyPlanCreate', {
          ...body,
          dataMode: 'customer',
          previewFingerprint: a.previewFingerprint,
        })
      ).status,
    ).toBe(422)
    const response = await routes.legacyPlanPreview(
      new Request(
        'http://localhost/api/organizations/' +
          SECOND_ORG_ID +
          '/enterprise/legacy-plan-ledgers/preview',
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: 'Bearer fixture-token',
            origin: 'http://localhost',
          },
          body: JSON.stringify(body),
        },
      ),
      { params: Promise.resolve({ organizationId: SECOND_ORG_ID }) },
    )
    expect(response.status).toBe(404)
    await f.database.client.query(
      "update projects set status='archived',archived_by=$2,archived_at=$3 where id=$1",
      [f.project.id, USER_ID, now],
    )
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }))
        .status,
    ).toBe(422)
    expect(await counts()).toEqual(before)
  })
  it('registered audit failure rolls back proof children, lines, ledger and success key', async () => {
    const a = await preview(),
      before = await counts(),
      original = deps.unitOfWork
    const failing = {
      ...deps,
      unitOfWork: {
        readSnapshot: original.readSnapshot.bind(original),
        writeSnapshot: original.writeSnapshot.bind(original),
        run: <T>(work: Parameters<typeof original.run<T>>[0]) =>
          original.run((tx) =>
            work({
              ...tx,
              audit: {
                ...tx.audit,
                append: async () => {
                  throw new Error('synthetic audit interruption')
                },
              },
            }),
          ),
      },
    }
    failing.idempotency = { ...deps.idempotency!, unitOfWork: failing.unitOfWork }
    routes = createLegacyPlanLedgerRoutes(failing)
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }))
        .status,
    ).toBe(500)
    expect(await counts()).toEqual(before)
  })
  it('fresh role/membership checks block new writes and reads; old storage is unchanged', async () => {
    const a = await preview(),
      saved = await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }),
      record = await saved.json()
    expect(saved.status).toBe(201)
    const before = await counts(),
      readRequest = (query = 'dataMode=demo') =>
        new Request(
          'http://localhost' +
            path() +
            '/legacy-plan-projections/' +
            record.projection.id +
            '?' +
            query,
        ),
      params = {
        params: Promise.resolve({
          organizationId: f.scope.organizationId,
          projectionId: record.projection.id,
        }),
      }
    const old = (
      await f.database.client.query(
        'select payload::text,payload_hash from tca_legacy_plan_projections where id=$1',
        [record.projection.id],
      )
    ).rows
    expect((await routes.legacyPlanRead(readRequest('dataMode=customer'), params)).status).toBe(404)
    expect(
      (await routes.legacyPlanRead(readRequest('dataMode=demo&dataMode=demo'), params)).status,
    ).toBe(400)
    await f.database.client.query(
      'update memberships set roles=$1 where organization_id=$2 and user_id=$3',
      [['viewer'], f.scope.organizationId, USER_ID],
    )
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }))
        .status,
    ).toBe(403)
    await f.database.client.query(
      'delete from memberships where organization_id=$1 and user_id=$2',
      [f.scope.organizationId, USER_ID],
    )
    expect((await routes.legacyPlanRead(readRequest(), params)).status).toBe(404)
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }))
        .status,
    ).toBe(404)
    expect(await counts()).toEqual(before)
    expect(
      (
        await f.database.client.query(
          'select payload::text,payload_hash from tca_legacy_plan_projections where id=$1',
          [record.projection.id],
        )
      ).rows,
    ).toEqual(old)
  })
  it('archival preserves fixed source lookup and writer-off preview while blocking new writes', async () => {
    const a = await preview(),
      saved = await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }),
      record = await saved.json()
    expect(saved.status).toBe(201)
    const before = await counts()
    routes = createLegacyPlanLedgerRoutes({
      ...deps,
      capabilities: enterpriseCapabilities({ tca: false }),
    })
    expect(
      (await post('legacyPlanCreate', { ...body, previewFingerprint: a.previewFingerprint }))
        .status,
    ).toBe(422)
    expect((await post('legacyPlanPreview', body)).status).toBe(200)
    await f.database.client.query(
      "update projects set status='archived',archived_by=$2,archived_at=$3 where id=$1",
      [f.project.id, USER_ID, now],
    )
    const read = await routes.legacyPlanRead(
      new Request(
        'http://localhost' +
          path() +
          '/legacy-plan-projections/' +
          record.projection.id +
          '?dataMode=demo',
      ),
      {
        params: Promise.resolve({
          organizationId: f.scope.organizationId,
          projectionId: record.projection.id,
        }),
      },
    )
    expect(read.status).toBe(200)
    expect(await read.json()).toEqual(record.projection)
    expect(await counts()).toEqual(before)
  })
})

async function serviceMappingSelection(share = '1', secondShare = '0', unallocatedShare = '0') {
  const evidence = await seedWorkloadMappingEvidence(f)
  const fixed = await deps.unitOfWork.readSnapshot((tx) =>
    tx.legacyPlanReplay!.read(f.scope, f.saved.run.id, 'selected', USER_ID),
  )
  const mappings = new WorkloadMappings(f.deps)
  const pins = []
  for (const c of fixed!.source.classifications) {
    const allocations = [
      {
        serviceId: f.services[0]!.service.id,
        serviceRevisionId: f.services[0]!.revision.id,
        quantity: Decimal.parse(mappingSource.quantity.value)
          .times(Decimal.parse(share))
          .toString(),
        share,
      },
      ...(secondShare === '0'
        ? []
        : [
            {
              serviceId: f.services[1]!.service.id,
              serviceRevisionId: f.services[1]!.revision.id,
              quantity: Decimal.parse(mappingSource.quantity.value)
                .times(Decimal.parse(secondShare))
                .toString(),
              share: secondShare,
            },
          ]),
    ]
    const fields = {
      projectId: f.project.id,
      projectWorkloadId: c.projectWorkloadId,
      scenarioRevisionId: f.saved.revision.id,
      allocations,
      unallocatedQuantity: Decimal.parse(mappingSource.quantity.value)
        .times(Decimal.parse(unallocatedShare))
        .toString(),
      unallocatedShare,
      evidence: secondShare === '0' ? [evidence.refs[0]!] : evidence.refs,
    }
    let splitPolicyRevisionId: string | null = null
    if (allocations.length > 1) {
      const policy = await mappings.save(f.context, {
        scope: f.scope,
        kind: 'split_policy',
        fields: { ...fields, reason: '합성 고정 서비스 분할; 원량과 미배분 보존' },
      })
      splitPolicyRevisionId = policy.revision.id
    }
    const b = await mappings.save(f.context, {
      scope: f.scope,
      kind: 'binding',
      fields: { ...fields, splitPolicyRevisionId },
    })
    pins.push(b.revision.id)
  }
  const old = await deps.unitOfWork.readSnapshot((tx) =>
    tx.costLedgers.getBoundaryRevision(f.scope, String(body.boundaryRevisionId)),
  )
  const raw: CostBoundaryRevision = {
    ...old!,
    id: randomUUID(),
    entityId: randomUUID(),
    target: {
      type: 'service',
      serviceId: f.services[0]!.service.id,
      serviceRevisionId: f.services[0]!.revision.id,
    },
    period: mappingSource.quantity.period,
  }
  const boundary = { ...raw, payloadHash: computeTcaRevisionHash(raw) }
  await deps.unitOfWork.writeSnapshot((tx) => tx.costLedgers.insertBoundaryRevision(boundary))
  const value = {
    ...body,
    boundaryRevisionId: boundary.id,
    serviceBindingRevisionIds: pins,
    periods: (body.periods as { servicePeriod: unknown }[]).map((p) => ({
      ...p,
      servicePeriod: mappingSource.quantity.period,
    })),
  }
  return { value, evidence, boundary, pins }
}

describe('actual legacy engine → fixed workload mapping → service ledger', () => {
  it('stores actual engine rows through a whole service mapping and freezes TC without replacing original legacy records', async () => {
    const selected = await serviceMappingSelection()
    const before = await counts()
    const p = await post('legacyPlanPreview', selected.value)
    expect(p.status, await p.clone().text()).toBe(200)
    const preview = await p.json()
    expect(await counts()).toEqual(before)
    expect(preview.lines.length).toBeGreaterThan(0)
    expect(
      preview.lines.every(
        (l: { origin: string; tags: string[] }) =>
          l.origin === 'engine_projection' && l.tags.includes('legacy-service-bindings/1'),
      ),
    ).toBe(true)
    const saved = await post('legacyPlanCreate', {
      ...selected.value,
      previewFingerprint: preview.previewFingerprint,
    })
    expect(saved.status, await saved.clone().text()).toBe(201)
    const record = await saved.json()
    const restored = await deps.unitOfWork.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(f.scope, record.revision.id),
    )
    expect(JSON.parse(JSON.stringify(restored))).toEqual(record.revision)
    const tc = createEnterpriseTcaRoutes(deps)
    const req = (body: unknown) =>
      new Request('http://localhost' + path() + '/tca-evaluations/preview', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer fixture-token',
          origin: 'http://localhost',
          'idempotency-key': randomUUID(),
        },
        body: JSON.stringify(body),
      })
    const parameters = { params: Promise.resolve({ organizationId: f.scope.organizationId }) }
    const evaluated = await tc.tcaPreview(req({ scenario: record.scenario }), parameters)
    expect(evaluated.status, await evaluated.clone().text()).toBe(200)
    const document = await evaluated.json()
    const frozen = await tc.tcaFreeze(
      req({ scenario: record.scenario, previewFingerprint: document.fingerprint }),
      parameters,
    )
    expect(frozen.status, await frozen.clone().text()).toBe(201)
    expect(document.inputManifest.projectionBindings.length).toBeGreaterThan(0)
    expect(document.result.claimEligibility.realizedSavings).toBe(false)
  }, 60000)
  it('rejects missing/wrong fixed mapping without writing a partial projection or ledger', async () => {
    const selected = await serviceMappingSelection(),
      before = await counts()
    for (const pins of [[], [randomUUID()]]) {
      const r = await post('legacyPlanPreview', {
        ...selected.value,
        serviceBindingRevisionIds: pins,
      })
      expect(r.status).toBeGreaterThanOrEqual(400)
    }
    expect(await counts()).toEqual(before)
  }, 60000)
  it('uses the fixed 60/30/10 policy once and preserves actual native component rows instead of manually copying totals', async () => {
    const selected = await serviceMappingSelection('0.6', '0.3', '0.1')
    const p = await post('legacyPlanPreview', selected.value)
    expect(p.status, await p.clone().text()).toBe(200)
    const document = await p.json()
    for (const line of document.lines) {
      const row = document.projection.rows.find(
        (r: { rowKey: string }) => r.rowKey === line.sourceProjection.rowKey,
      )
      expect(row).toBeDefined()
      if (row.calculation.cost.status === 'calculated') {
        expect(
          Decimal.parse(line.originalAmount.value.amount).equals(
            Decimal.parse(row.calculation.cost.value.amount).times(Decimal.parse('0.6')),
          ),
        ).toBe(true)
      }
      expect(line.tags).toContain('legacy-service-share/0.6')
      expect(line.origin).toBe('engine_projection')
    }
    const saved = await post('legacyPlanCreate', {
      ...selected.value,
      previewFingerprint: document.previewFingerprint,
    })
    expect(saved.status, await saved.clone().text()).toBe(201)
    const record = await saved.json()
    const binding = await deps.unitOfWork.readSnapshot((tx) =>
      tx.services.getWorkloadBindingRevision(f.scope, selected.pins[0]!),
    )
    expect(binding!.unallocatedShare).toBe('0.1')
    expect(binding!.splitPolicyRevisionId).not.toBeNull()
    expect(
      await deps.unitOfWork.readSnapshot((tx) =>
        tx.costLedgers.getLedgerRevision(f.scope, record.revision.id),
      ),
    ).not.toBeNull()
  }, 60000)
  it('rejects self-consistent derived amount forgery at the formal SQL boundary', async () => {
    const selected = await serviceMappingSelection('0.6', '0.3', '0.1')
    const p = await post('legacyPlanPreview', selected.value)
    expect(p.status, await p.clone().text()).toBe(200)
    const preview = await p.json()
    const r = await post('legacyPlanCreate', {
      ...selected.value,
      previewFingerprint: preview.previewFingerprint,
    })
    expect(r.status, await r.clone().text()).toBe(201)
    const saved = await r.json(),
      line = saved.revision.lines.find(
        (l: { originalAmount: { status: string; value?: { amount: string } } }) =>
          l.originalAmount.status === 'calculated' &&
          Decimal.parse(l.originalAmount.value!.amount).isPositive(),
      )
    expect(line).toBeDefined()
    const forged = {
      ...line,
      id: randomUUID(),
      entityId: randomUUID(),
      originalAmount: {
        ...line.originalAmount,
        value: { ...line.originalAmount.value, amount: '987654321' },
      },
    }
    const hashWire = { ...forged }
    delete hashWire.payloadHash
    forged.payloadHash = createHash('sha256').update(canonicalJson(hashWire)).digest('hex')
    const columns = (
      await f.database.client.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_schema='public' and table_name='tca_cost_line_revisions' and is_generated='NEVER' order by ordinal_position",
      )
    ).rows.map((r) => r.column_name)
    expect(columns.every((c) => /^[a-z_]+$/.test(c))).toBe(true)
    const expressions = columns.map((c) =>
      c === 'id'
        ? '$2::uuid'
        : c === 'entity_id'
          ? '$3::uuid'
          : c === 'payload'
            ? '$4::jsonb'
            : c === 'payload_hash'
              ? '$5::text'
              : c === 'original_amount'
                ? '$6::text'
                : '"' + c + '"',
    )
    await f.database.client.query('begin')
    try {
      await expect(
        f.database.client.query(
          'insert into tca_cost_line_revisions (' +
            columns.map((c) => '"' + c + '"').join(',') +
            ') select ' +
            expressions.join(',') +
            ' from tca_cost_line_revisions where id=$1',
          [
            line.id,
            forged.id,
            forged.entityId,
            JSON.stringify(forged),
            forged.payloadHash,
            '987654321',
          ],
        ),
      ).rejects.toMatchObject({ code: '23514' })
    } finally {
      await f.database.client.query('rollback')
    }
  }, 60000)
  it('preserves old fixed TC after process revocation, rejects new processing and masks read-revoked metadata', async () => {
    const selected = await serviceMappingSelection(),
      p = await post('legacyPlanPreview', selected.value)
    expect(p.status, await p.clone().text()).toBe(200)
    const preview = await p.json(),
      key = randomUUID(),
      r = await post(
        'legacyPlanCreate',
        { ...selected.value, previewFingerprint: preview.previewFingerprint },
        key,
      )
    expect(r.status, await r.clone().text()).toBe(201)
    const saved = await r.json(),
      tc = new TcaEvaluations(deps),
      scenario = saved.scenario as ScenarioInput7
    const doc = await tc.preview({ ...f.context, now: new Date(now) }, scenario)
    const frozen = await deps.unitOfWork.writeSnapshot((tx) =>
      tc.freeze(
        { ...f.context, now: new Date(now) },
        { scenario, previewFingerprint: doc.fingerprint },
        tx,
      ),
    )
    const before = JSON.stringify(frozen.document)
    const processDenied = fixedEvidenceRevision({
      ...selected.evidence.rights,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: selected.evidence.rights.id,
      createdAt: now,
      checkedAt: now,
      permissions: { ...selected.evidence.rights.permissions, process: 'denied' as const },
    })
    await f.unitOfWork.writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(selected.evidence.context, {
        revision: processDenied,
        expectedRevisionId: selected.evidence.rights.id,
        expectedGeneration: 1,
      }),
    )
    expect(
      (
        await post(
          'legacyPlanCreate',
          { ...selected.value, previewFingerprint: preview.previewFingerprint },
          key,
        )
      ).status,
    ).toBe(422)
    await expect(tc.preview({ ...f.context, now: new Date(now) }, scenario)).rejects.toMatchObject({
      code: 'VALIDATION_BLOCKED',
    })
    expect((await tc.read({ ...f.context, now: new Date(now) }, f.scope, frozen.id)).access).toBe(
      'available',
    )
    expect(
      JSON.stringify(
        (await deps.unitOfWork.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, frozen.id)))!
          .document,
      ),
    ).toBe(before)
    const readDenied = fixedEvidenceRevision({
      ...processDenied,
      id: randomUUID(),
      revisionNo: 3,
      parentRevisionId: processDenied.id,
      permissions: { ...processDenied.permissions, read: 'denied' as const },
    })
    await f.unitOfWork.writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(selected.evidence.context, {
        revision: readDenied,
        expectedRevisionId: processDenied.id,
        expectedGeneration: 2,
      }),
    )
    const restricted = await tc.read({ ...f.context, now: new Date(now) }, f.scope, frozen.id)
    expect(restricted.access).toBe('restricted')
    expect(restricted.document).toBeNull()
    await expect(
      tc.exportCsv({ ...f.context, now: new Date(now) }, f.scope, {
        runId: frozen.id,
        expectedFingerprint: frozen.document.fingerprint,
        projection: 'full',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const csv = await tc.exportCsv({ ...f.context, now: new Date(now) }, f.scope, {
      runId: frozen.id,
      expectedFingerprint: frozen.document.fingerprint,
      projection: 'restricted',
    })
    expect(csv.content).toContain('ACCESS_RESTRICTED')
    expect(csv.content).not.toContain('engine_projection')
  }, 60000)
  it('freezes a split service TC with original source manifest and derived component hashes', async () => {
    const selected = await serviceMappingSelection('0.6', '0.3', '0.1')
    const p = await post('legacyPlanPreview', selected.value)
    expect(p.status, await p.clone().text()).toBe(200)
    const preview = await p.json(),
      r = await post('legacyPlanCreate', {
        ...selected.value,
        previewFingerprint: preview.previewFingerprint,
      })
    expect(r.status, await r.clone().text()).toBe(201)
    const saved = await r.json(),
      scenario = saved.scenario as ScenarioInput7,
      tc = new TcaEvaluations(deps),
      context = { ...f.context, now: new Date(now) }
    const document = await tc.preview(context, scenario)
    const frozen = await deps.unitOfWork.writeSnapshot((tx) =>
      tc.freeze(context, { scenario, previewFingerprint: document.fingerprint }, tx),
    )
    const restored = await deps.unitOfWork.readSnapshot((tx) =>
      tx.tcaEvaluations.getById(f.scope, frozen.id),
    )
    expect(restored!.document).toEqual(frozen.document)
    expect(document.inputManifest.projectionBindings).toHaveLength(saved.revision.lines.length)
    expect(document.inputManifest.costLineRevisions.map((r) => r.hash)).toEqual(
      saved.revision.lines.map((r: { payloadHash: string }) => r.payloadHash),
    )
    expect(document.result.syntheticDependency).toBe(true)
    expect(document.result.claimEligibility.realizedSavings).toBe(false)
    expect(document.result.total.status).toBe('unknown')
  }, 60000)
})
