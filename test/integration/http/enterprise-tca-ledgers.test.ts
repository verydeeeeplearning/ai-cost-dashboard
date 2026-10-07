import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createEnterpriseTcaLedgerRoutes } from '@/infrastructure/http/routes/enterprise-tca-ledgers-api'
import {
  createEnterpriseTcaRoutes,
  type EnterpriseTcaApiDependencies,
} from '@/infrastructure/http/routes/enterprise-tca-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { syntheticScenario } from '../../support/application'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'
import { EVIDENCE_TIME, evidenceRights } from '../../support/enterprise-evidence'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
import { evaluateCostLedger } from '@/domain/tca/cost-ledger'
import { seedTcaPublicPrice } from '../../support/enterprise-tca-public-price'
import { fixedEvidenceRevision } from '../../support/enterprise-evidence'
import { computeTcaRevisionHash } from '@/infrastructure/persistence/tca-ledger-schema'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'

describe('TC 원장 편집의 실제 HTTP·개정·권한·원자 저장', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>
  let deps: EnterpriseTcaApiDependencies
  let routes: ReturnType<typeof createEnterpriseTcaLedgerRoutes>
  const path = `/api/organizations/${ORG_ID}/enterprise/tca-ledgers`
  beforeEach(async () => {
    f = await createEnterpriseLineageFixedRecords()
    const config = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!config.ok) throw new Error('합성 설정 오류')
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
      ids: { next: randomUUID },
      capabilities: enterpriseCapabilities({ tca: true }),
      idempotency: {
        unitOfWork: f.uow,
        store: new DrizzleIdempotencyStore(f.database.db),
        hasher: f.deps.hasher,
      },
    }
    routes = createEnterpriseTcaLedgerRoutes(deps)
  }, 60000)
  afterEach(async () => f?.database.close())
  function draft() {
    const {
      target,
      period,
      reportingCurrency,
      recognitionBasis,
      taxonomyVersion,
      taxPolicy,
      fxPolicyRevisionId,
      allocationPolicyRevisionId,
      categoryScope,
      expectedInputs,
    } = f.boundary
    const {
      sourceLineKey,
      categoryId,
      legacyComponent,
      tags,
      chargeType,
      originalAmount,
      fx,
      quantity,
      rate,
      rateUnitQuantity,
      servicePeriod,
      cashDate,
      recognitionPolicy,
      recurrence,
      inclusion,
      scope,
      ownerRole,
      taxRecoverable,
      assumptions,
    } = f.line
    return {
      dataMode: 'demo',
      boundary: {
        target,
        period,
        reportingCurrency,
        recognitionBasis,
        taxonomyVersion,
        taxPolicy,
        fxPolicyRevisionId,
        allocationPolicyRevisionId,
        categoryScope,
        expectedInputs,
      },
      lines: [
        {
          sourceLineKey,
          categoryId,
          legacyComponent,
          tags,
          chargeType,
          originalAmount,
          fx,
          quantity,
          rate,
          rateUnitQuantity,
          servicePeriod,
          cashDate,
          recognitionPolicy,
          recurrence,
          inclusion,
          scope,
          ownerRole,
          taxRecoverable,
          assumptions,
          evidence: [f.query.ref],
          includedInLineKey: null,
        },
      ],
    }
  }
  async function call(
    key: keyof typeof routes,
    tail = '',
    body?: unknown,
    idem = randomUUID(),
    ledgerId = randomUUID(),
    organizationId = ORG_ID,
    override = routes,
  ) {
    const params: Record<string, string> = { organizationId }
    if (key !== 'tcaLedgerCreate') params.ledgerId = ledgerId
    return override[key](
      new Request(`https://example.test${path.replace(ORG_ID, organizationId)}${tail}`, {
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
      {
        params: Promise.resolve(params),
      },
    )
  }
  async function create() {
    const body = draft(),
      key = randomUUID()
    const result = await call('tcaLedgerCreate', '', body, key)
    expect(result.status, JSON.stringify(await result.clone().json())).toBe(201)
    const view = await result.json()
    return { body, key, view }
  }
  async function counts() {
    return (
      await f.database.client.query(`select
      (select count(*)::int from tca_ledgers) as identities,
      (select count(*)::int from tca_boundary_revisions) as boundaries,
      (select count(*)::int from tca_cost_line_revisions) as lines,
      (select count(*)::int from tca_ledger_revisions) as revisions,
      (select count(*)::int from audit_events where action='enterprise.cost_ledger_revised') as audits`)
    ).rows[0]
  }
  async function rights(process: 'allowed' | 'denied', read: 'allowed' | 'denied' = 'allowed') {
    return new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      { ...evidenceRights, permissions: { ...evidenceRights.permissions, process, read } },
      { revisionId: evidenceRights.id, generation: 1 },
    )
  }
  it('새 원장·경계·행·감사와 멱등 재전송을 원자 저장하고 조회는 쓰지 않는다', async () => {
    const first = await create()
    expect(first.view).toMatchObject({
      generation: 1,
      boundary: { target: f.boundary.target },
      revision: {
        lines: [
          {
            origin: 'manual_assumption',
            evidenceLevel: 'assumed',
            provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
          },
        ],
      },
    })
    expect(await counts()).toEqual({
      identities: 1,
      boundaries: 1,
      lines: 1,
      revisions: 1,
      audits: 1,
    })
    const replay = await call('tcaLedgerCreate', '', first.body, first.key)
    expect(replay.status).toBe(201)
    expect(await replay.json()).toEqual(first.view)
    const before = await counts()
    const read = await call(
      'tcaLedgerRead',
      `/${first.view.ledgerId}?dataMode=demo`,
      undefined,
      randomUUID(),
      first.view.ledgerId,
    )
    expect(read.status).toBe(200)
    expect(read.headers.get('cache-control')).toBe('private, no-store')
    expect(await read.json()).toEqual(first.view)
    expect(await counts()).toEqual(before)
    const audit = (
      await f.database.client.query(
        "select details from audit_events where action='enterprise.cost_ledger_revised'",
      )
    ).rows[0]!
    expect(JSON.stringify(audit)).not.toContain('5000000')
  })
  it('정정은 새 고정 원장을 만들고 오래된 CAS와 이전 TC 결과를 보존한다', async () => {
    const first = await create()
    const scenario = {
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...f.scope,
        boundaryRevisionId: first.view.boundary.id,
        boundaryHash: first.view.boundary.payloadHash,
        ledgerRevisionId: first.view.revision.id,
        ledgerHash: first.view.revision.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      },
    }
    const tc = createEnterpriseTcaRoutes(deps)
    const tcCall = (key: 'tcaPreview' | 'tcaFreeze', body: unknown) =>
      tc[key](
        new Request(`https://example.test/api/organizations/${ORG_ID}/enterprise/tca-evaluations`, {
          method: 'POST',
          headers: {
            Origin: 'https://example.test',
            Authorization: 'Bearer synthetic-session',
            'Content-Type': 'application/json',
            'Idempotency-Key': randomUUID(),
          },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ organizationId: ORG_ID }) },
      )
    const preview = await tcCall('tcaPreview', { scenario })
    expect(preview.status).toBe(200)
    const doc = await preview.json()
    const frozen = await tcCall('tcaFreeze', { scenario, previewFingerprint: doc.fingerprint })
    expect(frozen.status).toBe(201)
    const before = (
      await f.database.client.query(
        'select document::text,input_hash,result_hash,fingerprint from tca_evaluations',
      )
    ).rows
    const revised = {
      ...first.body,
      expectedGeneration: 1,
      expectedRevisionId: first.view.revision.id,
      lines: first.body.lines.map((line) => ({
        ...line,
        originalAmount: { status: 'calculated', value: { amount: '6000000', currency: 'KRW' } },
      })),
    }
    const next = await call(
      'tcaLedgerRevise',
      `/${first.view.ledgerId}/revisions`,
      revised,
      randomUUID(),
      first.view.ledgerId,
    )
    expect(next.status, JSON.stringify(await next.clone().json())).toBe(201)
    const nextView = await next.json()
    expect(nextView.generation).toBe(2)
    expect(nextView.revision.lines[0].entityId).toBe(first.view.revision.lines[0].entityId)
    expect(nextView.revision.lines[0].parentRevisionId).toBe(first.view.revision.lines[0].id)
    const beforeStale = await counts()
    expect(
      (
        await call(
          'tcaLedgerRevise',
          `/${first.view.ledgerId}/revisions`,
          revised,
          randomUUID(),
          first.view.ledgerId,
        )
      ).status,
    ).toBe(409)
    expect(await counts()).toEqual(beforeStale)
    const past = await call(
      'tcaLedgerRead',
      `/${first.view.ledgerId}?dataMode=demo&revisionId=${first.view.revision.id}`,
      undefined,
      randomUUID(),
      first.view.ledgerId,
    )
    expect(await past.json()).toEqual({ ...first.view, generation: 2 })
    expect(
      (
        await f.database.client.query(
          'select document::text,input_hash,result_hash,fingerprint from tca_evaluations',
        )
      ).rows,
    ).toEqual(before)
  })
  it('미존재 고정 경계와 잘못된 포함 관계는 identity·개정·감사 흔적을 남기지 않는다', async () => {
    const source = draft()
    const missing = {
      ...source,
      boundary: {
        ...source.boundary,
        target: { type: 'service', serviceId: randomUUID(), serviceRevisionId: randomUUID() },
      },
    }
    expect((await call('tcaLedgerCreate', '', missing)).status).toBe(404)
    expect(
      (
        await call('tcaLedgerCreate', '', {
          ...source,
          lines: source.lines.map((line) => ({
            ...line,
            inclusion: 'included_in_other',
            includedInLineKey: 'missing',
          })),
        })
      ).status,
    ).toBe(422)
    expect(await counts()).toEqual({
      identities: 0,
      boundaries: 0,
      lines: 0,
      revisions: 0,
      audits: 0,
    })
  })
  it('서버 metadata·관측 라벨 주입과 고객 모드 쓰기를 거부한다', async () => {
    const source = draft()
    for (const field of ['payloadHash', 'createdBy', 'origin', 'provenance', 'evidenceLevel']) {
      const value = {
        ...source,
        lines: source.lines.map((line) => ({ ...line, [field]: 'injected' })),
      }
      expect((await call('tcaLedgerCreate', '', value)).status).toBe(400)
    }
    expect((await call('tcaLedgerCreate', '', { ...source, dataMode: 'customer' })).status).toBe(
      422,
    )
    expect(await counts()).toEqual({
      identities: 0,
      boundaries: 0,
      lines: 0,
      revisions: 0,
      audits: 0,
    })
  })
  it('현재 process 회수는 성공 replay를 거부하고 read 회수는 조회 본문을 숨긴다', async () => {
    const first = await create()
    await rights('denied')
    expect((await call('tcaLedgerCreate', '', first.body, first.key)).status).toBe(403)
    expect(
      (
        await call(
          'tcaLedgerRead',
          `/${first.view.ledgerId}?dataMode=demo`,
          undefined,
          randomUUID(),
          first.view.ledgerId,
        )
      ).status,
    ).toBe(200)
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const denied = await call(
      'tcaLedgerRead',
      `/${first.view.ledgerId}?dataMode=demo`,
      undefined,
      randomUUID(),
      first.view.ledgerId,
    )
    expect(denied.status).toBe(403)
    expect(await denied.text()).not.toContain('5000000')
    expect(
      (
        await call(
          'tcaLedgerRead',
          `/${first.view.ledgerId}?dataMode=customer`,
          undefined,
          randomUUID(),
          first.view.ledgerId,
        )
      ).status,
    ).toBe(404)
    expect(
      (
        await call(
          'tcaLedgerRead',
          `/${first.view.ledgerId}?dataMode=demo`,
          undefined,
          randomUUID(),
          first.view.ledgerId,
          SECOND_ORG_ID,
        )
      ).status,
    ).toBe(404)
    expect(await counts()).toEqual({
      identities: 1,
      boundaries: 1,
      lines: 1,
      revisions: 1,
      audits: 1,
    })
  })
  it('감사 실패면 업무 쓰기·멱등 완료를 rollback하고 같은 키 재시도가 성공한다', async () => {
    const broken: EnterpriseUnitOfWork = {
      readSnapshot: (work) => f.uow.readSnapshot(work),
      writeSnapshot: (work) =>
        f.uow.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              append: async () => {
                throw new Error('합성 감사 실패')
              },
            },
          }),
        ),
      run: (work) => broken.writeSnapshot(work),
    }
    const failing = createEnterpriseTcaLedgerRoutes({
      ...deps,
      unitOfWork: broken,
      idempotency: { ...deps.idempotency!, unitOfWork: broken },
    })
    const body = draft(),
      key = randomUUID()
    expect(
      (await call('tcaLedgerCreate', '', body, key, randomUUID(), ORG_ID, failing)).status,
    ).toBe(500)
    expect(await counts()).toEqual({
      identities: 0,
      boundaries: 0,
      lines: 0,
      revisions: 0,
      audits: 0,
    })
    expect((await call('tcaLedgerCreate', '', body, key)).status).toBe(201)
    expect(await counts()).toEqual({
      identities: 1,
      boundaries: 1,
      lines: 1,
      revisions: 1,
      audits: 1,
    })
  })
  it('명시한0원과 미확인 금액을 구분하고 합성 가정 라벨을 유지한다', async () => {
    const source = draft()
    for (const originalAmount of [
      { status: 'calculated', value: { amount: '0', currency: 'KRW' } },
      { status: 'unknown', reasonCode: 'LABOR_RATE_UNCONFIRMED', missingFields: ['labor.rate'] },
    ]) {
      const result = await call('tcaLedgerCreate', '', {
        ...source,
        lines: source.lines.map((line) => ({ ...line, originalAmount })),
      })
      expect(result.status).toBe(201)
      const view = await result.json()
      expect(view.revision.lines[0].originalAmount).toEqual(originalAmount)
      const calculated = await f.uow.readSnapshot(async (tx) => {
        const revision = await tx.costLedgers.getLedgerRevision(f.scope, view.revision.id)
        const boundary = await tx.costLedgers.getBoundaryRevision(f.scope, view.boundary.id)
        if (!revision || !boundary) throw new Error('실제 고정 원장 없음')
        return evaluateCostLedger(boundary, revision)
      })
      expect(calculated.total.status).toBe(originalAmount.status)
      expect(calculated.syntheticDependency).toBe(true)
    }
  })
  it('포함 설명 행은 부모 사건에 연결해 비용을 한 번만 더하고 순환은 거부한다', async () => {
    const source = draft(),
      parent = source.lines[0]!
    const child = {
      ...parent,
      evidence: [],
      sourceLineKey: 'facility-included',
      categoryId: 'facility_energy',
      legacyComponent: 'facility',
      inclusion: 'included_in_other',
      includedInLineKey: parent.sourceLineKey,
      originalAmount: { status: 'not_applicable', reasonCode: 'BUNDLED_IN_API_PRICE' },
    }
    const candidate = {
      ...source,
      boundary: {
        ...source.boundary,
        categoryScope: source.boundary.categoryScope.map((category) =>
          category.categoryId === 'facility_energy'
            ? { ...category, status: 'included', reason: null }
            : category,
        ),
      },
      lines: [parent, child],
    }
    const response = await call('tcaLedgerCreate', '', candidate)
    expect(response.status, JSON.stringify(await response.clone().json())).toBe(201)
    const view = await response.json()
    expect(view.revision.lines[1].includedInLineId).toBe(view.revision.lines[0].entityId)
    expect(view.revision.lines[1].economicEventId).toBe(view.revision.lines[0].economicEventId)
    const total = await f.uow.readSnapshot(async (tx) => {
      const revision = await tx.costLedgers.getLedgerRevision(f.scope, view.revision.id)
      const boundary = await tx.costLedgers.getBoundaryRevision(f.scope, view.boundary.id)
      if (!revision || !boundary) throw new Error('실제 고정 원장 없음')
      return evaluateCostLedger(boundary, revision).total
    })
    expect(JSON.parse(JSON.stringify(total))).toEqual({
      status: 'calculated',
      value: { amount: '5000000', currency: 'KRW' },
    })
    const before = await counts()
    const cycle = {
      ...candidate,
      lines: [
        {
          ...parent,
          inclusion: 'included_in_other',
          includedInLineKey: child.sourceLineKey,
          originalAmount: child.originalAmount,
        },
        child,
      ],
    }
    expect((await call('tcaLedgerCreate', '', cycle)).status).toBe(422)
    expect(await counts()).toEqual(before)
  })
  it('조회 query 중복·미등록 필드와 다른 원장의 개정 참조를 거부하고 쓰지 않는다', async () => {
    const first = await create(),
      second = await create()
    for (const query of [
      'dataMode=demo&dataMode=demo',
      'dataMode=demo&extra=true',
      'dataMode=demo&revisionId=latest',
    ])
      expect(
        (
          await call(
            'tcaLedgerRead',
            `/${first.view.ledgerId}?${query}`,
            undefined,
            randomUUID(),
            first.view.ledgerId,
          )
        ).status,
      ).toBe(400)
    expect(
      (
        await call(
          'tcaLedgerRead',
          `/${first.view.ledgerId}?dataMode=demo&revisionId=${second.view.revision.id}`,
          undefined,
          randomUUID(),
          first.view.ledgerId,
        )
      ).status,
    ).toBe(404)
    expect(await counts()).toEqual({
      identities: 2,
      boundaries: 2,
      lines: 2,
      revisions: 2,
      audits: 2,
    })
  })
  async function publicDraft() {
    const source = await seedTcaPublicPrice(f)
    const manual = draft()
    const fields = manual.lines[0]!
    return {
      source,
      body: {
        ...manual,
        lines: [],
        boundary: {
          ...manual.boundary,
          reportingCurrency: 'USD',
          expectedInputs: [
            { key: `public_price:${source.price.id}`, categoryId: 'compute', required: true },
          ],
          categoryScope: manual.boundary.categoryScope.map((c) => ({
            ...c,
            status: c.categoryId === 'compute' ? 'included' : 'not_applicable',
            reason: c.categoryId === 'compute' ? null : '이 합성 범위에 해당 없음',
          })),
        },
        publicRates: [
          {
            evidence: source.ref,
            quantity: '720',
            servicePeriod: fields.servicePeriod,
            cashDate: null,
            recognitionPolicy: fields.recognitionPolicy,
            ownerRole: fields.ownerRole,
            scope: { kind: 'unallocated' },
            taxRecoverable: null,
          },
        ],
      },
    }
  }
  it('고정 공개 단가를 실제 catalog·binding에서 해석하고 원장에4953.6USD 가정으로 저장한다', async () => {
    const p = await publicDraft(),
      key = randomUUID()
    const response = await call('tcaLedgerCreate', '', p.body, key)
    expect(response.status).toBe(201)
    const view = await response.json()
    expect(view.revision.lines[0]).toMatchObject({
      origin: 'public_rate_estimate',
      evidenceLevel: 'mixed',
      provenance: { sourceKind: 'official_price', syntheticDependency: true },
      originalAmount: { status: 'calculated', value: { amount: '4953.6', currency: 'USD' } },
      quantity: { value: '720', unit: 'gpu_hour' },
      rate: { amount: '6.88', currency: 'USD' },
    })
    expect((await call('tcaLedgerCreate', '', p.body, key)).status).toBe(201)
    const fixed = await f.uow.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(f.scope, view.revision.id),
    )
    if (!fixed) throw new Error('실제 고정 원장 필요')
    expect(evaluateCostLedger({ ...f.boundary, ...view.boundary }, fixed).total.status).toBe(
      'calculated',
    )
    const scenario = {
      ...syntheticScenario(),
      schemaVersion: 7,
      tca: {
        ...f.scope,
        boundaryRevisionId: view.boundary.id,
        boundaryHash: view.boundary.payloadHash,
        ledgerRevisionId: view.revision.id,
        ledgerHash: view.revision.payloadHash,
        policyVersion: 'tca-recognition/1',
        outcomeDefinitionRevisionId: null,
        outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
      },
    }
    const tc = createEnterpriseTcaRoutes(deps)
    const invoke = (handler: 'tcaPreview' | 'tcaFreeze', body: unknown) =>
      tc[handler](
        new Request(`https://example.test/api/organizations/${ORG_ID}/enterprise/tca-evaluations`, {
          method: 'POST',
          headers: {
            Origin: 'https://example.test',
            Authorization: 'Bearer synthetic-session',
            'Content-Type': 'application/json',
            'Idempotency-Key': randomUUID(),
          },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ organizationId: ORG_ID }) },
      )
    const preview = await invoke('tcaPreview', { scenario })
    expect(preview.status).toBe(200)
    const document = await preview.json()
    expect(document.result.total).toMatchObject({
      status: 'calculated',
      value: { amount: '4953.6', currency: 'USD' },
    })
    expect(document.inputManifest.evidenceBindings[0].evidence.referenceRevisionId).toBe(
      p.source.price.id,
    )
    expect(document.inputManifest.evidenceBindings[0].source.id).toBe(p.source.source.id)
    const frozen = await invoke('tcaFreeze', { scenario, previewFingerprint: document.fingerprint })
    expect(frozen.status).toBe(201)
    const record = await frozen.json()
    const restored = await f.uow.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, record.id))
    expect(restored?.document).toEqual(document)
    const before = await counts()
    const lineValue = {
      ...fixed.lines[0]!,
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      originalAmount: calculatedCost(Money.of(Decimal.parse('9000'), 'USD')),
    }
    const forged = { ...lineValue, payloadHash: computeTcaRevisionHash(lineValue) }
    await expect(
      f.uow.writeSnapshot((tx) => tx.costLedgers.insertCostLineRevision(forged)),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(await counts()).toEqual(before)
    expect(
      (
        await call(
          'tcaLedgerRead',
          `/${view.ledgerId}?dataMode=demo`,
          undefined,
          randomUUID(),
          view.ledgerId,
        )
      ).status,
    ).toBe(200)
  })
  it('공개 가격 원천의 현재 process 권리를 성공 replay에서도 검사하고 과거 read를 보존한다', async () => {
    const p = await publicDraft(),
      key = randomUUID()
    const response = await call('tcaLedgerCreate', '', p.body, key)
    expect(response.status).toBe(201)
    const view = await response.json(),
      before = await counts()
    const rights = fixedEvidenceRevision({
      ...p.source.rights,
      id: randomUUID(),
      revisionNo: 2,
      parentRevisionId: p.source.rights.id,
      permissions: { ...p.source.rights.permissions, process: 'denied' as const },
    })
    await f.uow.writeSnapshot((tx) =>
      tx.evidence.saveRightsRevision(
        { scope: 'public' },
        { revision: rights, expectedRevisionId: p.source.rights.id, expectedGeneration: 1 },
      ),
    )
    expect((await call('tcaLedgerCreate', '', p.body, key)).status).toBe(403)
    expect(await counts()).toEqual(before)
    expect(
      (
        await call(
          'tcaLedgerRead',
          `/${view.ledgerId}?dataMode=demo`,
          undefined,
          randomUUID(),
          view.ledgerId,
        )
      ).status,
    ).toBe(200)
  })
  it('호출자가 단가·관측 라벨·다른 출처를 넣어 공개 계획 원천을 바꿀 수 없다', async () => {
    const p = await publicDraft(),
      before = await counts(),
      source = p.body.publicRates[0]!
    for (const addition of [
      { rate: '1' },
      { evidenceLevel: 'observed' },
      { origin: 'organization_record' },
    ]) {
      expect(
        (
          await call('tcaLedgerCreate', '', {
            ...p.body,
            publicRates: [{ ...source, ...addition }],
          })
        ).status,
      ).toBe(400)
    }
    expect(
      (
        await call('tcaLedgerCreate', '', {
          ...p.body,
          publicRates: [{ ...source, evidence: f.query.ref }],
        })
      ).status,
    ).toBe(422)
    expect(await counts()).toEqual(before)
  })
})
