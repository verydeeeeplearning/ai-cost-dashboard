import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { callRoute } from '../../support/http'
import { createProviderConsumerProduction } from '../../support/provider-input-consumer-production'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import type { TcaEvaluationView } from '@/application/tca/evaluations'
import type { TcaEvaluationRecord } from '@/application/tca/ports/tca-evaluation-repository'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Observations } from '@/application/enterprise/use-cases/observations'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import { createProviderInputConsumerRoutes } from '@/infrastructure/http/routes/provider-input-consumers-api'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
} from '@/application/enterprise/ports/observation-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'

describe('공급 고정 입력 → 실제 원장·TC·상품조건 소비', () => {
  let f: Awaited<ReturnType<typeof createProviderConsumerProduction>>
  beforeAll(async () => {
    f = await createProviderConsumerProduction()
  }, 120000)
  afterAll(async () => {
    await f?.database.close()
  })
  const params = () => ({ organizationId: f.scope.organizationId })
  const path = () =>
    `/api/organizations/${f.scope.organizationId}/enterprise/provider-input-consumers`
  const tcaPath = () => `/api/organizations/${f.scope.organizationId}/enterprise/tca-evaluations`
  async function ledger(s: Awaited<ReturnType<typeof f.source>>) {
    const { scope: _scope, ...body } = s.selection
    void _scope
    const preview = await callRoute(
      f.consumerRoutes.preview,
      f.request(path() + '/preview', 'POST', { dataMode: 'demo', ...body }),
      params(),
    )
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const fingerprint = (preview.body as { previewFingerprint: string }).previewFingerprint
    const input = { dataMode: 'demo', ...body, previewFingerprint: fingerprint },
      key = randomUUID()
    const saved = await callRoute(
      f.consumerRoutes.ledger,
      f.request(path() + '/ledgers', 'POST', input, key),
      params(),
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    return {
      preview,
      saved,
      input,
      key,
      value: saved.body as {
        ledgerId: string
        revision: { id: string; payloadHash: string }
        providerInput: { id: string; payloadHash: string }
      },
    }
  }
  async function tc(l: Awaited<ReturnType<typeof ledger>>) {
    const scenario = f.scenario(l.value.revision)
    const preview = await callRoute(
      f.tcaRoutes.tcaPreview,
      f.request(tcaPath() + '/preview', 'POST', { scenario }),
      params(),
    )
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const input = {
        scenario,
        previewFingerprint: (preview.body as { fingerprint: string }).fingerprint,
      },
      key = randomUUID()
    const saved = await callRoute(
      f.tcaRoutes.tcaFreeze,
      f.request(tcaPath(), 'POST', input, key),
      params(),
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    return { input, key, value: saved.body as TcaEvaluationRecord }
  }
  async function rights(
    s: Awaited<ReturnType<typeof f.source>>,
    permission: 'read' | 'process' | 'internal_report',
    validUntil: string | null = null,
  ) {
    return new ReviewEnterpriseSourceRights(f.evidenceDeps).execute(
      f.context.actor,
      f.evidenceContext,
      s.proof.source.id,
      {
        evidenceLocation: 'document:consumer-rights',
        permissions: {
          ...s.proof.rights.permissions,
          [permission]: validUntil ? 'allowed' : 'denied',
        },
        validFrom: null,
        validUntil,
        attribution: '합성 권리 검증',
        restrictions: ['SYNTHETIC_ONLY'],
      },
      { revisionId: s.proof.rights.id, generation: 1 },
    )
  }
  it('서버 단가×선언량 68.8 USD를 새 원장·TC에 저장하며 replay는 중복 원장·감사를 만들지 않는다', async () => {
    const s = await f.source(),
      l = await ledger(s),
      t = await tc(l)
    expect(l.preview.body).toMatchObject({
      priceScope: 'provider_price_subtotal',
      syntheticDependency: true,
      line: {
        quantity: { value: '10', unit: 'gpu_hour' },
        provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
      },
    })
    expect(l.value.providerInput).toMatchObject({ id: s.ref.inputId, payloadHash: s.ref.inputHash })
    const stored = await f.common.readSnapshot((tx) =>
      tx.tcaEvaluations.getById(f.scope, t.value.id),
    )
    expect(stored?.document.result.rows[0]?.cost).toMatchObject({
      status: 'calculated',
      value: { amount: '68.8', currency: 'USD' },
    })
    const replay = await callRoute(
      f.consumerRoutes.ledger,
      f.request(path() + '/ledgers', 'POST', l.input, l.key),
      params(),
    )
    expect(replay.body).toEqual(l.saved.body)
    const audit = await f.database.client.query<{ count: number }>(
      'select count(*)::integer as count from audit_events where target_id=$1',
      [l.value.ledgerId],
    )
    expect(audit.rows[0]?.count).toBe(1)
    expect(
      await f.common.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, t.value.id)),
    ).toEqual(stored)
    const csv = await f.tcaRoutes.tcaExport(
      f.request(tcaPath() + `/${t.value.id}/export`, 'POST', {
        dataMode: 'demo',
        expectedFingerprint: t.value.document.fingerprint,
        projection: 'full',
      }),
      { params: Promise.resolve({ ...params(), runId: t.value.id }) },
    )
    expect(csv.status).toBe(200)
    const text = await csv.text()
    expect(text).toContain('providerPriceBasis')
    expect(text).toContain('"hypothesis","provider_price_subtotal"')
    expect(text).toContain(s.ref.inputId)
  })
  it('상품조건의 새 원가 개정은 불완전 부분합이며 기존 판매가격·수요·과거 개정을 보존한다', async () => {
    const s = await f.source(),
      original = await f.commercial()
    const body = {
      dataMode: 'demo',
      providerInput: s.ref,
      expectedRevisionId: original.revision.id,
      expectedGeneration: original.generation,
    }
    const p = { ...params(), entityId: original.revision.entityId },
      url = path() + `/commercial-plans/${p.entityId}/revisions`,
      key = randomUUID()
    const result = await callRoute(
      f.consumerRoutes.commercial,
      f.request(url, 'POST', body, key),
      p,
    )
    expect(result.status, JSON.stringify(result.body)).toBe(201)
    const adopted = result.body as Awaited<ReturnType<Observations['revise']>>
    expect(adopted.revision).toMatchObject({
      recordKind: 'commercial_plan',
      syntheticDependency: true,
      fields: {
        price: '0.6',
        demand: '30000',
        currency: 'USD',
        cost: { amount: '68.8', complete: false, supportIncluded: false },
        providerInput: s.ref,
      },
    })
    expect(
      await f.consumerUnitOfWork.readSnapshot((tx) =>
        tx.observations.getRevision(f.scope, 'commercial_plan', original.revision.id),
      ),
    ).toEqual(original.revision)
    expect(
      (await callRoute(f.consumerRoutes.commercial, f.request(url, 'POST', body, key), p)).body,
    ).toEqual(result.body)
    expect(
      (await callRoute(f.consumerRoutes.commercial, f.request(url, 'POST', body, randomUUID()), p))
        .status,
    ).toBe(409)
  })
  it('평가 미기록은 null이며 공개평가 정정이 독립 기술 채널·기존 TC·상품조건 입력을 바꾸지 않는다', async () => {
    const s = await f.source(),
      l = await ledger(s),
      t = await tc(l),
      original = await f.commercial()
    const plan = await f.consumerUnitOfWork.writeSnapshot((tx) =>
      f.consumers.adoptCommercial(
        f.context,
        {
          scope: f.scope,
          providerInput: s.ref,
          entityId: original.revision.entityId,
          expectedRevisionId: original.revision.id,
          expectedGeneration: original.generation,
        },
        tx,
      ),
    )
    const old = await f.common.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, t.value.id))
    const before = await f.service.read(f.context, f.scope, s.view.offering.id)
    expect(before.rating).toEqual({ status: 'unknown', score: null, grade: null, rank: null })
    const revised = await f.service.recordApplication(f.context, {
      scope: f.scope,
      offeringId: s.view.offering.id,
      offeringRevisionId: s.view.revision.id,
      expectedRevisionId: s.applications[0]!.id,
      expectedGeneration: 1,
      logicalCommandId: randomUUID(),
      fields: {
        channel: 'public_assessment',
        status: 'exact',
        reason: '합성 공개평가 검토',
        differences: ['SYNTHETIC_ONLY'],
        evidence: s.proof.link,
        assessment: { score: '42', grade: 'fixture-grade' },
        measurement: null,
      },
    })
    const current = await f.service.read(f.context, f.scope, s.view.offering.id)
    expect(current.publicAssessment?.id).toBe(revised.id)
    expect(current.technicalMeasurement?.id).toBe(s.applications[1]!.id)
    expect(current.rating.score).toBe('42')
    const newerPrice = await f.service.recordPrice(f.context, {
      scope: f.scope,
      offeringId: s.view.offering.id,
      offeringRevisionId: s.view.revision.id,
      previousPriceRevisionId: s.price.id,
      logicalCommandId: randomUUID(),
      fields: {
        priceBasis: 'hypothesis',
        catalogId: null,
        unitPrice: { amount: '20', currency: 'USD', unit: 'gpu_hour' },
        period: s.price.period,
        evidence: s.proof.link,
      },
    })
    const newInput = await f.service.freeze(f.context, {
      scope: f.scope,
      offeringId: s.view.offering.id,
      offeringRevisionId: s.view.revision.id,
      priceRevisionId: newerPrice.id,
      publicAssessmentRevisionId: revised.id,
      technicalMeasurementRevisionId: s.applications[1]!.id,
      quantity: '10',
      purpose: 'calculation_input',
      logicalCommandId: randomUUID(),
    })
    expect(newInput.input.priceSubtotal).toEqual({ amount: '200', currency: 'USD' })
    expect(newInput.input.payloadHash).not.toBe(s.ref.inputHash)
    expect(
      await f.common.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, t.value.id)),
    ).toEqual(old)
    expect(
      await f.unitOfWork.readSnapshot((tx) =>
        tx.providerOfferings.getFrozenInput(f.scope, s.ref.inputId),
      ),
    ).toEqual(s.frozen.input)
    expect(
      await f.consumerUnitOfWork.readSnapshot((tx) =>
        tx.observations.getRevision(f.scope, 'commercial_plan', plan.revision.id),
      ),
    ).toEqual(plan.revision)
  })
  it('클라이언트 금액·hash·priceBasis 및 다른 조직 고정 입력을 거부한다', async () => {
    const s = await f.source(),
      { scope: _scope, ...body } = s.selection
    void _scope
    for (const [override, status] of [
      [{ amount: '1' }, 400],
      [{ providerInput: { ...s.ref, inputHash: 'f'.repeat(64) } }, 409],
      [{ providerInput: { ...s.ref, priceBasis: 'public_reference' } }, 422],
    ] as const) {
      const result = await callRoute(
        f.consumerRoutes.preview,
        f.request(path() + '/preview', 'POST', { dataMode: 'demo', ...body, ...override }),
        params(),
      )
      expect(result.status, JSON.stringify(result.body)).toBe(status)
    }
    const unknown = await callRoute(
      f.consumerRoutes.preview,
      f.request(path() + '/preview', 'POST', {
        dataMode: 'demo',
        ...body,
        providerInput: { ...s.ref, inputId: randomUUID() },
      }),
      params(),
    )
    expect(unknown.status).toBe(404)
  })
  it.each(['process', 'read', 'internal_report'] as const)(
    '%s 회수 뒤 신규·동일키 TC/원장 재전송을 차단하며 고정 DB 문서는 불변이다',
    async (permission) => {
      const s = await f.source(),
        l = await ledger(s),
        t = await tc(l)
      const old = await f.common.readSnapshot((tx) =>
        tx.tcaEvaluations.getById(f.scope, t.value.id),
      )
      await rights(s, permission)
      const replay = await callRoute(
        f.consumerRoutes.ledger,
        f.request(path() + '/ledgers', 'POST', l.input, l.key),
        params(),
      )
      expect(replay.status).toBeGreaterThanOrEqual(400)
      expect(
        (
          await callRoute(
            f.tcaRoutes.tcaFreeze,
            f.request(tcaPath(), 'POST', t.input, t.key),
            params(),
          )
        ).status,
      ).toBeGreaterThanOrEqual(400)
      const newScenario = {
        ...t.input.scenario,
        tca: {
          ...t.input.scenario.tca,
          outcome: { status: 'unknown', reasonCode: 'NEW_INPUT_AFTER_REVOCATION' },
        },
      }
      expect(
        (
          await callRoute(
            f.tcaRoutes.tcaPreview,
            f.request(tcaPath() + '/preview', 'POST', { scenario: newScenario }),
            params(),
          )
        ).status,
      ).toBeGreaterThanOrEqual(400)
      expect(
        await f.common.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, t.value.id)),
      ).toEqual(old)
      const read = await callRoute(
        f.tcaRoutes.tcaRead,
        f.request(tcaPath() + `/${t.value.id}?dataMode=demo`),
        { ...params(), runId: t.value.id },
      )
      expect(read.status, JSON.stringify(read.body)).toBe(200)
      expect((read.body as TcaEvaluationView).access).toBe(
        permission === 'read' ? 'restricted' : 'available',
      )
      const full = await f.tcaRoutes.tcaExport(
        f.request(tcaPath() + `/${t.value.id}/export`, 'POST', {
          dataMode: 'demo',
          expectedFingerprint: t.value.document.fingerprint,
          projection: 'full',
        }),
        { params: Promise.resolve({ ...params(), runId: t.value.id }) },
      )
      expect(full.status).toBe(permission === 'process' ? 200 : 403)
    },
  )
  it('철회·권리 만료 뒤 과거 원장/TC는 복원하고 신규 소비는 거부한다', async () => {
    for (const kind of ['withdrawn', 'expired'] as const) {
      const s = await f.source(),
        l = await ledger(s),
        t = await tc(l),
        old = await f.common.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, t.value.id))
      if (kind === 'withdrawn')
        await new ChangeEnterpriseEvidenceState(f.evidenceDeps).execute(
          f.context.actor,
          f.evidenceContext,
          s.proof.source.id,
          { state: 'withdrawn', reasonCode: 'SYNTHETIC_WITHDRAWN' },
          { revisionId: s.proof.state.id, generation: 1 },
        )
      else await rights(s, 'process', '2026-10-01T00:00:00.000Z')
      const projected = await callRoute(
        f.tcaRoutes.tcaRead,
        f.request(tcaPath() + `/${t.value.id}?dataMode=demo`),
        { ...params(), runId: t.value.id },
      )
      expect(projected.status).toBe(200)
      expect(projected.body).toMatchObject({ access: 'restricted', document: null })
      expect(
        (
          await callRoute(
            f.consumerRoutes.ledger,
            f.request(path() + '/ledgers', 'POST', l.input, randomUUID()),
            params(),
          )
        ).status,
      ).toBeGreaterThanOrEqual(400)
      expect(
        await f.common.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, t.value.id)),
      ).toEqual(old)
    }
  })
  it('동일 권리를 허용한 새 head도 과거 processingRights로 새 개정을 만들지 않고 재고정을 요구한다', async () => {
    const s = await f.source(),
      l = await ledger(s)
    await new ReviewEnterpriseSourceRights(f.evidenceDeps).execute(
      f.context.actor,
      f.evidenceContext,
      s.proof.source.id,
      {
        evidenceLocation: 'document:consumer-new-head',
        permissions: s.proof.rights.permissions,
        validFrom: null,
        validUntil: null,
        attribution: '합성 새 검토',
        restrictions: ['SYNTHETIC_ONLY'],
      },
      { revisionId: s.proof.rights.id, generation: 1 },
    )
    const result = await callRoute(
      f.consumerRoutes.ledger,
      f.request(path() + '/ledgers', 'POST', l.input, l.key),
      params(),
    )
    expect(result.status, JSON.stringify(result.body)).toBe(409)
    expect(result.body).toMatchObject({ code: 'VALIDATION_REQUIRED' })
    expect(
      await f.common.readSnapshot((tx) =>
        tx.costLedgers.getLedgerRevision(f.scope, l.value.revision.id),
      ),
    ).not.toBeNull()
  })
  it('감사 기록 후 장애는 새 원장·행·head·감사를 같은 transaction에서 전부 rollback한다', async () => {
    const s = await f.source(),
      { scope: _scope, ...body } = s.selection
    void _scope
    const preview = await f.consumers.preview(f.context, s.selection)
    const wrap = (tx: ObservationTransactionalPorts): ObservationTransactionalPorts => ({
      ...tx,
      audit: {
        append: async (event) => {
          await tx.audit.append(event)
          throw new PlatformError('INTEGRITY_VIOLATION')
        },
      },
    })
    const u: EnterpriseObservationUnitOfWork = {
      readSnapshot: (work) => f.consumerUnitOfWork.readSnapshot(work),
      writeSnapshot: (work) => f.consumerUnitOfWork.writeSnapshot((tx) => work(wrap(tx))),
      run: (work) => f.consumerUnitOfWork.run((tx) => work(wrap(tx))),
    }
    const routes = createProviderInputConsumerRoutes({
      ...f.consumerDeps,
      unitOfWork: u,
      idempotency: { ...f.consumerDeps.idempotency, unitOfWork: u },
    })
    const counts = () =>
      f.database.client.query(
        'select (select count(*) from tca_ledgers)::integer as ledgers,(select count(*) from tca_cost_line_revisions)::integer as lines,(select count(*) from tca_ledger_revisions)::integer as revisions,(select count(*) from audit_events)::integer as audits',
      )
    const before = await counts(),
      r = await callRoute(
        routes.ledger,
        f.request(
          path() + '/ledgers',
          'POST',
          { dataMode: 'demo', ...body, previewFingerprint: preview.previewFingerprint },
          randomUUID(),
        ),
        params(),
      )
    expect(r.status, JSON.stringify(r.body)).toBe(500)
    expect((await counts()).rows).toEqual(before.rows)
  })
  it('KRW 원장은 명시 고정 공개 FX만 사용하고 원 USD·단가·선언량을 보존한다', async () => {
    const s = await f.source()
    const fxId = randomUUID(),
      payload = { from: 'USD', to: 'KRW', rate: '1355.05', asOf: '2026-10-05', provider: 'ECB' }
    await f.database.client.query(
      "insert into reference_revisions(id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by_source,created_at) values($1,'public','public','fx','fx:USD:KRW',1,$2,$3,'{}','catalog_cron',$4)",
      [
        fxId,
        canonicalJson(payload),
        await f.deps.hasher.sha256Hex(canonicalJson(payload)),
        f.context.now.toISOString(),
      ],
    )
    const rows = await f.database.client.query<{ id: string; payload: { rate: string } }>(
      "select id,payload from reference_revisions where scope='public' and kind='fx' and payload->>'from'='USD' and payload->>'to'='KRW' order by created_at limit 1",
    )
    expect(rows.rows.length).toBeGreaterThan(0)
    const fx = rows.rows[0]!,
      draft = {
        ...f.boundary,
        id: randomUUID(),
        entityId: randomUUID(),
        reportingCurrency: 'KRW',
        fxPolicyRevisionId: fx.id,
      }
    const boundary = { ...draft, payloadHash: await enterpriseRevisionHash(draft, f.deps.hasher) }
    await f.consumerUnitOfWork.writeSnapshot((tx) =>
      tx.costLedgers.insertBoundaryRevision(boundary),
    )
    const selection = { ...s.selection, boundaryRevisionId: boundary.id },
      preview = await f.consumers.preview(f.context, selection)
    expect(preview.line.fx).toMatchObject({
      revisionId: fx.id,
      fromCurrency: 'USD',
      toCurrency: 'KRW',
      rate: fx.payload.rate,
    })
    expect(preview.line.originalAmount).toMatchObject({
      status: 'calculated',
      value: { currency: 'USD' },
    })
    const saved = await f.consumerUnitOfWork.writeSnapshot((tx) =>
      f.consumers.save(
        f.context,
        { ...selection, previewFingerprint: preview.previewFingerprint },
        tx,
      ),
    )
    expect(
      await f.common.readSnapshot((tx) =>
        tx.costLedgers.getLedgerRevision(f.scope, saved.revision.id),
      ),
    ).not.toBeNull()
    const baseScenario = f.scenario(saved.revision),
      scenario = {
        ...baseScenario,
        tca: {
          ...baseScenario.tca,
          boundaryRevisionId: boundary.id,
          boundaryHash: boundary.payloadHash,
        },
      }
    const tcPreview = await callRoute(
      f.tcaRoutes.tcaPreview,
      f.request(tcaPath() + '/preview', 'POST', { scenario }),
      params(),
    )
    expect(tcPreview.status, JSON.stringify(tcPreview.body)).toBe(200)
    const tcSaved = await callRoute(
      f.tcaRoutes.tcaFreeze,
      f.request(
        tcaPath(),
        'POST',
        { scenario, previewFingerprint: (tcPreview.body as { fingerprint: string }).fingerprint },
        randomUUID(),
      ),
      params(),
    )
    expect(tcSaved.status, JSON.stringify(tcSaved.body)).toBe(201)
    const fixed = await f.common.readSnapshot((tx) =>
      tx.tcaEvaluations.getById(f.scope, (tcSaved.body as TcaEvaluationRecord).id),
    )
    expect(fixed?.document.result.rows[0]?.cost).toMatchObject({
      status: 'calculated',
      value: { amount: '93227.44', currency: 'KRW' },
    })
    const missingDraft = {
      // 아래 비교는 명시 환율 없는 다른 통화를 거부하는 경계입니다.
      ...boundary,
      id: randomUUID(),
      entityId: randomUUID(),
      fxPolicyRevisionId: null,
    }
    const missing = {
      ...missingDraft,
      payloadHash: await enterpriseRevisionHash(missingDraft, f.deps.hasher),
    }
    await f.consumerUnitOfWork.writeSnapshot((tx) => tx.costLedgers.insertBoundaryRevision(missing))
    await expect(
      f.consumers.preview(f.context, { ...selection, boundaryRevisionId: missing.id }),
    ).rejects.toMatchObject({ code: 'COMPARISON_SCOPE_MISMATCH' })
  })
  it('암호화 backup strict 복원은 provider ref가 있는 원장·TC·상품조건을 대사한다', async () => {
    const s = await f.source(),
      l = await ledger(s),
      t = await tc(l)
    const snapshot = await restoreBackup(
      await createPgliteBackup(f.database.client, 'synthetic-consumer-only'),
      'synthetic-consumer-only',
    )
    expect(snapshot.tables.find((v) => v.name === 'tca_evaluations')?.count).toBeGreaterThan(0)
    expect(
      await f.common.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, t.value.id)),
    ).not.toBeNull()
  }, 120000)
  it('지원료만 담은 다른 원장도 고정 공급 원천의 현재 처리·보고 권리를 대사한다', async () => {
    const s = await f.source(),
      draft = {
        ...f.boundary,
        id: randomUUID(),
        entityId: randomUUID(),
        categoryScope: f.boundary.categoryScope.map((v) =>
          v.categoryId === 'maintenance_support' ? { ...v, status: 'included' as const } : v,
        ),
      }
    const boundary = { ...draft, payloadHash: await enterpriseRevisionHash(draft, f.deps.hasher) }
    await f.consumerUnitOfWork.writeSnapshot((tx) =>
      tx.costLedgers.insertBoundaryRevision(boundary),
    )
    const selection = { ...s.selection, boundaryRevisionId: boundary.id },
      prepared = await f.consumers.preview(f.context, selection)
    const source = await f.consumerUnitOfWork.writeSnapshot((tx) =>
      f.consumers.save(
        f.context,
        { ...selection, previewFingerprint: prepared.previewFingerprint },
        tx,
      ),
    )
    const base = `/api/organizations/${f.scope.organizationId}/enterprise`
    const policy = await callRoute(
      f.supportRoutes.supportPolicyCreate,
      f.request(base + '/support-policies', 'POST', {
        dataMode: 'demo',
        boundaryRevisionId: boundary.id,
        name: '합성 고정 공급 원천 지원료',
        policy: {
          version: 1,
          kind: 'rate',
          currency: 'USD',
          rateBasis: 'declared_assumption',
          rate: '0.1',
          minimumAmount: null,
          maximumAmount: null,
        },
        evidence: [],
        assumptions: ['SYNTHETIC_ONLY'],
      }),
      params(),
    )
    expect(policy.status, JSON.stringify(policy.body)).toBe(201)
    const body = {
      dataMode: 'demo',
      ledgerRevisionId: source.revision.id,
      expectedLedgerGeneration: 1,
      policyRevisionId: (policy.body as { revision: { id: string } }).revision.id,
      baseLineRevisionIds: [source.revision.lines[0]!.id],
      cashDate: null,
    }
    const preview = await callRoute(
      f.supportRoutes.supportPreview,
      f.request(base + '/support-charges/preview', 'POST', body),
      params(),
    )
    expect(preview.status, JSON.stringify(preview.body)).toBe(200)
    const saved = await callRoute(
      f.supportRoutes.supportRecord,
      f.request(base + '/support-charges', 'POST', {
        ...body,
        previewFingerprint: (preview.body as { previewFingerprint: string }).previewFingerprint,
      }),
      params(),
    )
    expect(saved.status, JSON.stringify(saved.body)).toBe(201)
    const raw = saved.body as { revision: { id: string }; line: { id: string } }
    const oldRevision = await f.common.readSnapshot((tx) =>
      tx.costLedgers.getLedgerRevision(f.scope, raw.revision.id),
    )
    const line = oldRevision?.lines.find((v) => v.id === raw.line.id)
    if (!oldRevision || !line) throw new Error('실제 strict 지원료 개정 조회 실패')
    const next: CostLedgerRevision = {
      ...oldRevision,
      id: randomUUID(),
      entityId: randomUUID(),
      revisionNo: 1,
      parentRevisionId: null,
      lines: [line],
    }
    const only = { ...next, payloadHash: await enterpriseRevisionHash(next, f.deps.hasher) }
    await f.consumerUnitOfWork.writeSnapshot(async (tx) => {
      await tx.costLedgers.insertLedger({
        ...f.scope,
        id: only.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: only.createdAt,
        updatedAt: only.createdAt,
        createdBy: only.createdBy,
      })
      expect(
        await tx.costLedgers.saveLedgerRevision(f.scope, {
          revision: only,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    expect(only.lines.some((v) => v.tags.some((t) => t.startsWith('provider-input')))).toBe(false)
    const sourceScenario = f.scenario(only),
      scenario = {
        ...sourceScenario,
        tca: {
          ...sourceScenario.tca,
          boundaryRevisionId: boundary.id,
          boundaryHash: boundary.payloadHash,
        },
      }
    const first = await callRoute(
      f.tcaRoutes.tcaPreview,
      f.request(tcaPath() + '/preview', 'POST', { scenario }),
      params(),
    )
    expect(first.status, JSON.stringify(first.body)).toBe(200)
    const frozen = await callRoute(
      f.tcaRoutes.tcaFreeze,
      f.request(tcaPath(), 'POST', {
        scenario,
        previewFingerprint: (first.body as { fingerprint: string }).fingerprint,
      }),
      params(),
    )
    expect(frozen.status, JSON.stringify(frozen.body)).toBe(201)
    const record = frozen.body as TcaEvaluationRecord
    expect(record.document.inputManifest.supportBindings?.[0]?.sourceLedger.id).toBe(
      source.revision.id,
    )
    await rights(s, 'internal_report')
    expect(
      (
        await callRoute(
          f.tcaRoutes.tcaPreview,
          f.request(tcaPath() + '/preview', 'POST', { scenario }),
          params(),
        )
      ).status,
    ).toBeGreaterThanOrEqual(400)
    const csv = await f.tcaRoutes.tcaExport(
      f.request(tcaPath() + `/${record.id}/export`, 'POST', {
        dataMode: 'demo',
        expectedFingerprint: record.document.fingerprint,
        projection: 'full',
      }),
      { params: Promise.resolve({ ...params(), runId: record.id }) },
    )
    expect(csv.status).toBe(403)
    expect(
      await f.common.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, record.id)),
    ).toEqual(record)
  })
  it('고정 sourceLineKey·event와 금액을 자기일치 hash로 위조해도 실제 SQL이 거부한다', async () => {
    const s = await f.source(),
      l = await ledger(s)
    const rows = await f.database.client.query<{ payload: Record<string, unknown> }>(
      'select payload from tca_cost_line_revisions where id in (select line_revision_id from tca_ledger_lines where ledger_revision_id=$1)',
      [l.value.revision.id],
    )
    async function raw(override: Record<string, unknown>, rollback = false) {
      const invalid = {
        ...rows.rows[0]!.payload,
        ...override,
        id: randomUUID(),
        entityId: randomUUID(),
      }
      const hash = await f.deps.hasher.sha256Hex(
        canonicalJson(
          Object.fromEntries(Object.entries(invalid).filter(([k]) => k !== 'payloadHash')),
        ),
      )
      const p = { ...invalid, payloadHash: hash } as Record<string, unknown>,
        amount = (p.originalAmount as { value: { amount: string; currency: string } }).value
      const sql =
        "insert into tca_cost_line_revisions(organization_id,data_mode,id,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_at,created_by,boundary_revision_id,economic_event_id,source_line_key,category_id,inclusion,included_in_line_id,amount_state,original_amount,original_currency) values($1,$2,$3,$4,1,null,1,$5,$6,$7,$8,$9,$10,$11,$12,$13,null,'calculated',$14,$15)"
      const values = [
        f.scope.organizationId,
        'demo',
        p.id,
        p.entityId,
        hash,
        canonicalJson(p),
        p.createdAt,
        p.createdBy,
        p.boundaryRevisionId,
        p.economicEventId,
        p.sourceLineKey,
        p.categoryId,
        p.inclusion,
        amount.amount,
        amount.currency,
      ]
      if (!rollback) return f.database.client.query(sql, values)
      const marker = Symbol('provider-control-rollback')
      try {
        await f.database.client.transaction(async (tx) => {
          await tx.query(sql, values)
          throw marker
        })
      } catch (e) {
        if (e !== marker) throw e
      }
    }
    await raw({}, true)
    for (const override of [
      { sourceLineKey: 'forged' },
      { economicEventId: randomUUID() },
      { originalAmount: { status: 'calculated', value: { amount: '1', currency: 'USD' } } },
    ]) {
      await expect(raw(override)).rejects.toMatchObject({ code: '23514' })
    }
  })
})
