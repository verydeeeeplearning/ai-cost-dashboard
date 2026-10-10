import { randomUUID } from 'node:crypto'
import { beforeEach, afterEach, describe, expect, it } from 'vitest'
import {
  createEnterpriseTcaRoutes,
  type EnterpriseTcaApiDependencies,
} from '@/infrastructure/http/routes/enterprise-tca-api'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { ChangeEnterpriseEvidenceState } from '@/application/enterprise/use-cases/change-evidence-state'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { EVIDENCE_TIME, evidenceRights } from '../../support/enterprise-evidence'
import { USER_ID, ORG_ID, SECOND_ORG_ID } from '../../support/platform-db'
import { TcaEvaluations } from '@/application/tca/evaluations'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'

describe('TC 실제 공통 HTTP·고정 조회·권한 제한·CSV', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>
  let saved: Awaited<ReturnType<typeof f.saveRecords>>
  let deps: EnterpriseTcaApiDependencies
  let routes: ReturnType<typeof createEnterpriseTcaRoutes>
  const path = `/api/organizations/${ORG_ID}/enterprise/tca-evaluations`
  beforeEach(async () => {
    f = await createEnterpriseLineageFixedRecords()
    saved = await f.saveRecords(true)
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
      ids: f.deps.ids,
      capabilities: enterpriseCapabilities({ tca: true }),
      idempotency: {
        unitOfWork: f.uow,
        store: new DrizzleIdempotencyStore(f.database.db),
        hasher: f.deps.hasher,
      },
    }
    routes = createEnterpriseTcaRoutes(deps)
  }, 60000)
  afterEach(async () => {
    await f?.database.close()
  })
  it('안건에서 저장 TCA를 새로 비교할 때 현재 처리 권리 회수를 확인한다', async () => {
    const commands = new TcaEvaluations(deps)
    const context = { actor: f.actor, requestId: randomUUID(), now: new Date(EVIDENCE_TIME) }
    const ref = { runId: saved.record.id, fingerprint: saved.record.document.fingerprint }
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
    expect(
      (await f.uow.readSnapshot((tx) => commands.readForDecision(context, scope, ref, tx))).record
        .document,
    ).toEqual(saved.record.document)
    await rights('allowed', 'denied')
    await expect(
      f.uow.readSnapshot((tx) => commands.readForDecision(context, scope, ref, tx)),
    ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect((await commands.read(context, scope, saved.record.id)).access).toBe('available')
  })
  it('공통 고정 평가도 처리 권리와 조회 권리를 구분하고 철회 후 금액을 숨긴다', async () => {
    const decisions = new EnterpriseDecisions({
      ...deps,
      capabilities: enterpriseCapabilities({ decisions: true, decision_evaluations: true }),
    })
    const context = { actor: f.actor, requestId: randomUUID(), now: new Date(EVIDENCE_TIME) }
    const scope = { organizationId: ORG_ID, dataMode: 'demo' as const },
      clock = { now: () => EVIDENCE_TIME }
    const target = saved.boundary.target
    if (target.type !== 'service') throw new Error('업무 fixture가 필요합니다.')
    const view = await decisions.create(context, {
      scope,
      logicalCommandId: randomUUID(),
      fields: {
        name: '권리 철회 비교',
        purpose: '고정 평가 접근',
        decisionType: 'operating_model',
        ownerRole: '검토자',
        targets: [target],
        period: saved.boundary.period,
        currency: 'KRW',
        costBasis: 'period_cost',
        outcomeDefinitionRevisionId: null,
        requirementRevisionId: null,
        costBoundaryRevisionId: null,
        deadline: null,
        reviewPolicyRevisionId: null,
        constraints: [],
        baselineKey: 'current',
        candidates: ['current', 'change'].map((key) => ({
          key,
          name: key,
          changeType: 'api',
          period: saved.boundary.period,
          costCoverage: 'unknown',
          missingCostFields: [],
          qualityRatio: null,
          outcome: { status: 'unknown', reasonCode: 'OUTCOME_UNCONFIRMED' },
          assumptions: [],
          evidence: [],
          components: [
            {
              target,
              execution: null,
              period: saved.boundary.period,
              humanMinutes: null,
              costLines: [],
            },
          ],
        })),
      },
    })
    const input = {
      scope,
      caseId: view.decisionCase.id,
      expectedCaseRevisionId: view.revision.id,
      tcaEvaluations: view.alternatives.map((a) => ({
        alternativeRevisionId: a.id,
        runId: saved.record.id,
        fingerprint: saved.record.document.fingerprint,
      })),
    }
    const preview = await decisions.previewWorkflow(context, input, clock)
    const command = {
      ...input,
      previewFingerprint: preview.previewFingerprint,
      logicalCommandId: randomUUID(),
    }
    const record = await decisions.freezeWorkflow(context, command, clock)
    const raw = () =>
      f.database.client.query(
        'select payload::text from enterprise_decision_evaluations where id=$1',
        [record.id],
      )
    const before = (await raw()).rows
    const denied = await rights('allowed', 'denied')
    const readInput = { scope, caseId: view.decisionCase.id, evaluationRunId: record.id }
    expect((await decisions.readWorkflowEvaluation(context, readInput, clock)).document).toEqual(
      record.document,
    )
    await expect(decisions.freezeWorkflow(context, command, clock)).rejects.toMatchObject({
      code: 'EVIDENCE_ACCESS_REVOKED',
    })
    await new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      {
        ...evidenceRights,
        permissions: {
          ...evidenceRights.permissions,
          read: 'denied',
          process: 'denied',
          internal_report: 'denied',
        },
      },
      { revisionId: denied.id, generation: denied.revisionNo },
    )
    await expect(decisions.readWorkflowEvaluation(context, readInput, clock)).rejects.toMatchObject(
      { code: 'EVIDENCE_ACCESS_REVOKED' },
    )
    expect((await raw()).rows).toEqual(before)
  })
  async function call(
    key: keyof typeof routes,
    tail = '',
    body?: unknown,
    idem = randomUUID(),
    organizationId = ORG_ID,
  ) {
    const request = new Request(
      `https://example.test${path.replace(ORG_ID, organizationId)}${tail}`,
      {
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
      },
    )
    return routes[key](request, {
      params: Promise.resolve({ organizationId, runId: saved.record.id }),
    })
  }
  const candidate = () => ({
    ...saved.record.document.scenario,
    workloadSetId: 'PRIVATE-TCA-CANARY',
    tca: {
      ...saved.record.document.scenario.tca,
      outcome: { status: 'unknown' as const, reasonCode: 'HTTP_NEW_PLANNING_RUN' },
    },
  })
  async function freeze() {
    const scenario = candidate()
    const preview = await call('tcaPreview', '/preview', { scenario })
    expect(preview.status, JSON.stringify(await preview.clone().json())).toBe(200)
    const document = (await preview.json()) as { fingerprint: string }
    const body = { scenario, previewFingerprint: document.fingerprint }
    const key = randomUUID()
    const result = await call('tcaFreeze', '', body, key)
    expect(result.status).toBe(201)
    return { body, key, record: (await result.json()) as typeof saved.record }
  }
  async function rights(
    read: 'allowed' | 'denied',
    process: 'allowed' | 'denied',
    internal_report: 'allowed' | 'denied' = 'allowed',
  ) {
    return new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      {
        ...evidenceRights,
        permissions: { ...evidenceRights.permissions, read, process, internal_report },
      },
      { revisionId: evidenceRights.id, generation: 1 },
    )
  }
  it('미리보기는 쓰지 않고 고정 저장·재전송은 같은 run과 감사 한 건을 보존한다', async () => {
    const scenario = candidate()
    const preview = await call('tcaPreview', '/preview', { scenario })
    expect(preview.status, JSON.stringify(await preview.clone().json())).toBe(200)
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(1)
    const first = await freeze()
    const replay = await call('tcaFreeze', '', first.body, first.key)
    expect(replay.status).toBe(201)
    expect(await replay.json()).toEqual(first.record)
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(2)
    expect(
      (
        await f.database.client.query(
          "select id from audit_events where action='enterprise.tca_evaluated'",
        )
      ).rows,
    ).toHaveLength(1)
    const mismatch = await call(
      'tcaFreeze',
      '',
      { ...first.body, previewFingerprint: 'f'.repeat(64) },
      first.key,
    )
    expect(mismatch.status).toBe(409)
    const stale = await call('tcaFreeze', '', { ...first.body, previewFingerprint: 'f'.repeat(64) })
    expect(stale.status).toBe(409)
    const current = await call('tcaRead', `/${saved.record.id}?dataMode=demo`)
    expect(await current.json()).toMatchObject({
      access: 'available',
      document: saved.record.document,
    })
    expect(current.headers.get('cache-control')).toBe('private, no-store')
    expect((await call('tcaRead', `/${saved.record.id}?dataMode=customer`)).status).toBe(404)
    expect(
      (
        await call(
          'tcaRead',
          `/${saved.record.id}?dataMode=demo`,
          undefined,
          randomUUID(),
          SECOND_ORG_ID,
        )
      ).status,
    ).toBe(404)
  })
  it('DB 역할 회수는 파생값을 마스킹하고 명시한 제한 CSV만 내보낸다', async () => {
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const view = await call('tcaRead', `/${saved.record.id}?dataMode=demo`)
    const body = await view.json()
    expect(view.status).toBe(200)
    expect(body).toMatchObject({
      access: 'restricted',
      document: null,
      restrictionCodes: ['FORBIDDEN'],
    })
    expect(JSON.stringify(body)).not.toContain('5000000')
    const fields = {
      dataMode: 'demo',
      expectedFingerprint: saved.record.document.fingerprint,
      projection: 'full',
    }
    expect((await call('tcaExport', `/${saved.record.id}/export`, fields)).status).toBe(403)
    expect(
      (
        await call('tcaExport', `/${saved.record.id}/export`, {
          ...fields,
          projection: 'restricted',
          expectedFingerprint: 'f'.repeat(64),
        })
      ).status,
    ).toBe(409)
    const csv = await call('tcaExport', `/${saved.record.id}/export`, {
      ...fields,
      projection: 'restricted',
    })
    expect(csv.status).toBe(200)
    expect(csv.headers.get('content-type')).toContain('text/csv')
    const text = await csv.text()
    expect(text).toContain('ACCESS_RESTRICTED')
    expect(text).not.toContain('5000000')
    expect(text).not.toContain('PRIVATE-TCA-CANARY')
    expect(text).toContain('"syntheticDependency","recognitionBasis","lineRevisionId"')
    expect(text).not.toContain('period_cost')
    expect(text).not.toContain('nominal_cash')
    await f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect((await call('tcaRead', `/${saved.record.id}?dataMode=demo`)).status).toBe(404)
  })
  it('process 회수와 철회는 새 처리·성공 재전송을 막고 과거 read를 유지한다', async () => {
    const first = await freeze()
    const immutable = await f.database.client.query(
      'select document::text from tca_evaluations order by id',
    )
    const denied = await rights('allowed', 'denied')
    expect((await call('tcaPreview', '/preview', { scenario: candidate() })).status).toBe(403)
    const replay = await call('tcaFreeze', '', first.body, first.key)
    expect(replay.status).toBe(403)
    expect(await replay.json()).toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(2)
    expect(await (await call('tcaRead', `/${saved.record.id}?dataMode=demo`)).json()).toMatchObject(
      { access: 'available', document: saved.record.document },
    )
    await new ReviewEnterpriseSourceRights(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      {
        ...evidenceRights,
        permissions: {
          ...evidenceRights.permissions,
          read: 'allowed',
          process: 'allowed',
          internal_report: 'allowed',
        },
      },
      { revisionId: denied.id, generation: denied.revisionNo },
    )
    const restored = await call('tcaFreeze', '', first.body, first.key)
    expect(restored.status).toBe(201)
    expect(await restored.json()).toEqual(first.record)
    expect(
      (await f.database.client.query('select document::text from tca_evaluations order by id'))
        .rows,
    ).toEqual(immutable.rows)
    await new ChangeEnterpriseEvidenceState(f.deps).execute(
      f.actor,
      f.context,
      f.source.id,
      { state: 'withdrawn', reasonCode: 'SYNTHETIC_HTTP_WITHDRAWAL' },
      { revisionId: f.state.id, generation: 1 },
    )
    const view = await (await call('tcaRead', `/${saved.record.id}?dataMode=demo`)).json()
    expect(view).toMatchObject({
      access: 'available',
      sourceWarnings: [{ sourceRevisionId: f.source.id, state: 'withdrawn' }],
    })
    const csv = await call('tcaExport', `/${saved.record.id}/export`, {
      dataMode: 'demo',
      expectedFingerprint: saved.record.document.fingerprint,
      projection: 'full',
    })
    expect(csv.status).toBe(200)
    const exported = await csv.text()
    expect(exported).toContain('5000000')
    const cells = exported
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n')
      .map((row) => row.split(',').map((value) => value.slice(1, -1)))
    const basisColumn = cells[0]!.indexOf('recognitionBasis')
    expect(basisColumn).toBeGreaterThan(-1)
    expect(
      cells
        .slice(1)
        .every(
          (row) =>
            row.length === cells[0]!.length &&
            row[basisColumn] === saved.record.document.result.recognitionBasis,
        ),
    ).toBe(true)
  })
  it('현재 read 허용만으로 내부 보고 이용권 회수를 우회하지 않는다', async () => {
    await rights('allowed', 'allowed', 'denied')
    expect(await (await call('tcaRead', `/${saved.record.id}?dataMode=demo`)).json()).toMatchObject(
      { access: 'available', document: saved.record.document },
    )
    const response = await call('tcaExport', `/${saved.record.id}/export`, {
      dataMode: 'demo',
      expectedFingerprint: saved.record.document.fingerprint,
      projection: 'full',
    })
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
    expect(
      (
        await f.database.client.query(
          "select id from audit_events where action='enterprise.evaluation_exported'",
        )
      ).rows,
    ).toHaveLength(0)
  })
  it('새 snapshot 직전 read 회수를 우회하지 않는다', async () => {
    const altered = createEnterpriseTcaRoutes({
      ...deps,
      currentAccess: {
        requireReadAccess: async (input) => {
          const actor = await f.currentAccess.requireReadAccess(input)
          await rights('denied', 'denied')
          return actor
        },
      },
    })
    const response = await altered.tcaRead(
      new Request(`https://example.test${path}/${saved.record.id}?dataMode=demo`),
      { params: Promise.resolve({ organizationId: ORG_ID, runId: saved.record.id }) },
    )
    expect(await response.json()).toMatchObject({
      access: 'restricted',
      document: null,
      restrictionCodes: ['EVIDENCE_ACCESS_REVOKED'],
    })
    const before = await f.snapshot()
    expect((await f.snapshot()).raw).toBe(before.raw)
  })
  it('고정 실행 삽입 이후 감사 실패면 실행과 멱등 완료를 모두 rollback한다', async () => {
    const scenario = candidate()
    const preview = (await (await call('tcaPreview', '/preview', { scenario })).json()) as {
      fingerprint: string
    }
    const broken: EnterpriseUnitOfWork = {
      readSnapshot: (work) => f.uow.readSnapshot(work),
      writeSnapshot: (work) =>
        f.uow.writeSnapshot((tx) =>
          work({
            ...tx,
            audit: {
              append: async () => {
                throw new Error('합성 감사 저장 실패')
              },
            },
          }),
        ),
      run: (work) => broken.writeSnapshot(work),
    }
    const failing = createEnterpriseTcaRoutes({
      ...deps,
      unitOfWork: broken,
      idempotency: { ...deps.idempotency!, unitOfWork: broken },
    })
    const response = await failing.tcaFreeze(
      new Request(`https://example.test${path}`, {
        method: 'POST',
        headers: {
          Origin: 'https://example.test',
          Authorization: 'Bearer synthetic-session',
          'Content-Type': 'application/json',
          'Idempotency-Key': randomUUID(),
        },
        body: JSON.stringify({ scenario, previewFingerprint: preview.fingerprint }),
      }),
      { params: Promise.resolve({ organizationId: ORG_ID }) },
    )
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(1)
    expect(
      (
        await f.database.client.query(
          "select id from audit_events where action='enterprise.tca_evaluated'",
        )
      ).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query("select key from idempotency_keys where status='completed'"))
        .rows,
    ).toHaveLength(0)
  })
})
