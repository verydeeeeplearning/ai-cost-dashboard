import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createHash, randomUUID } from 'node:crypto'
import { drizzle } from 'drizzle-orm/pglite'
import { createDecisionEvaluationOptionsRoute } from '@/infrastructure/http/routes/enterprise-decision-evaluation-options-api'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createProjectHttpFixture } from '../../../support/project-http'
import { callRoute } from '../../../support/http'
import { ORG_ID } from '../../../support/platform-db'
import { uid } from '../../../unit/domain/enterprise/decision-fixtures'
import { createInvestmentFixture } from '../../../support/enterprise-investments'
import {
  createSupplyChainPersistenceFixture,
  completeSupplyChainPersistenceJob,
  freezeSupplyChainPersistenceJob,
} from '../../../support/supply-chain-persistence-fixture'
import { EnterpriseDecisions } from '@/application/enterprise/use-cases/decisions'
import { ReadDecisionEvaluationOptions } from '@/application/enterprise/use-cases/read-decision-evaluation-options'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import {
  createReviewMutationFixture,
  mutationRows,
} from '../../../support/enterprise-evidence-mutation-full-oracle'

const caseId = uid(3)
const path = `/api/organizations/${ORG_ID}/enterprise/decision-cases/${caseId}/evaluation-options`
describe('고정 평가 선택 HTTP의 query·쓰기 경계', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let route: ReturnType<typeof createDecisionEvaluationOptionsRoute>
  let queries: string[]
  beforeEach(async () => {
    queries = []
    f = await createProjectHttpFixture((query) => queries.push(query.trim().toLowerCase()))
    const unitOfWork = new DrizzleEnterpriseUnitOfWork(f.database.db)
    route = createDecisionEvaluationOptionsRoute({
      ...f.deps,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({ decisions: true, decision_evaluations: true }),
    })
    queries = []
  })
  afterEach(async () => f.database.close())

  it.each([
    'dataMode=demo&dataMode=customer',
    'dataMode=demo&limit=0',
    'dataMode=demo&limit=51',
    'dataMode=demo&limit=1.5',
    'dataMode=unknown',
    'dataMode=demo&caseRevisionId=bad',
    'dataMode=demo&cursor=' + 'x'.repeat(2049),
    'dataMode=demo&unexpected=1',
  ])('잘못된 query를 읽기 전에 거절합니다: %s', async (query) => {
    const result = await callRoute(route, f.request(`${path}?${query}`, 'GET'), {
      organizationId: ORG_ID,
      caseId,
    })
    expect(result.status).toBe(400)
    expect(queries.some((q) => q.includes('from enterprise_decision_evaluations'))).toBe(false)
    expect(queries.filter((q) => /^(insert|update|delete)\b/.test(q))).toEqual([])
  })

  it('없는 안건의 이름이나 평가 개수를 반환하지 않고 GET 사건을 쓰지 않습니다', async () => {
    const result = await callRoute(route, f.request(`${path}?dataMode=demo`, 'GET'), {
      organizationId: ORG_ID,
      caseId,
    })
    expect(result.status).toBe(404)
    expect(JSON.stringify(result.body)).not.toContain('caseName')
    expect(JSON.stringify(result.body)).not.toContain('items')
    expect(queries.filter((q) => /^(insert|update|delete)\b/.test(q))).toEqual([])
  })
})

describe('실제 저장 평가의 정상 HTTP와 형식 오류 무노출', () => {
  let f: Awaited<ReturnType<typeof createInvestmentFixture>>
  let realCaseId: string
  let queries: string[]
  beforeEach(async () => {
    queries = []
    f = await createInvestmentFixture('KRW', 'demo', (query) =>
      queries.push(query.trim().toLowerCase()),
    )
    realCaseId = (
      await f.database.client.query<{ case_id: string }>(
        'select case_id from enterprise_decision_case_revisions where id=$1',
        [f.choice.caseRevisionId],
      )
    ).rows[0]!.case_id
    queries = []
  })
  afterEach(async () => f.database.close())

  const counts = async (f: Awaited<ReturnType<typeof createInvestmentFixture>>) =>
    (
      await f.database.client.query(
        'select (select count(*) from audit_events) audits,(select count(*) from enterprise_decision_records) records,(select count(*) from enterprise_decision_evaluations) evaluations',
      )
    ).rows

  it('저장 평가의 이름과 지문을 GET으로 읽고 반복해도 저장 테이블을 변경하지 않습니다', async () => {
    const before = await counts(f)
    const route = createDecisionEvaluationOptionsRoute(f.dependencies)
    const url = `/api/organizations/${ORG_ID}/enterprise/decision-cases/${realCaseId}/evaluation-options?dataMode=demo`
    const first = await callRoute(route, f.request(url, 'GET'), {
      organizationId: ORG_ID,
      caseId: realCaseId,
    })
    expect(first.status).toBe(200)
    expect(first.headers.get('cache-control')).toBe('private, no-store')
    expect(first.body).toMatchObject({
      ...f.scope,
      caseId: realCaseId,
      items: [
        {
          evaluationRunId: f.choice.evaluationRunId,
          evaluationFingerprint: f.choice.evaluationFingerprint,
          caseName: '투자 안건',
          sourceState: 'readable',
        },
      ],
      nextCursor: null,
    })
    const second = await callRoute(route, f.request(url, 'GET'), {
      organizationId: ORG_ID,
      caseId: realCaseId,
    })
    expect(second.body).toEqual(first.body)
    expect(await counts(f)).toEqual(before)
    expect(queries.filter((q) => /^(insert|update|delete)\b/.test(q))).toEqual([])
  })

  it('정상 customer 합성 fixture를 실제 고객 연결로 바꾸지 않고 읽습니다', async () => {
    const customer = await createInvestmentFixture('KRW', 'customer')
    try {
      const ownedCase = (
        await customer.database.client.query<{ case_id: string }>(
          'select case_id from enterprise_decision_case_revisions where id=$1',
          [customer.choice.caseRevisionId],
        )
      ).rows[0]!.case_id
      const response = await callRoute(
        createDecisionEvaluationOptionsRoute(customer.dependencies),
        customer.request(
          `/api/organizations/${ORG_ID}/enterprise/decision-cases/${ownedCase}/evaluation-options?dataMode=customer`,
          'GET',
        ),
        { organizationId: ORG_ID, caseId: ownedCase },
      )
      expect(response.status).toBe(200)
      expect(response.body).toMatchObject({
        dataMode: 'customer',
        items: [
          {
            evaluationRunId: customer.choice.evaluationRunId,
            evaluationFingerprint: customer.choice.evaluationFingerprint,
          },
        ],
      })
    } finally {
      await customer.database.close()
    }
  })

  it.each([
    { format: 'unknown/private-label', version: 1 },
    { format: 'ai-cost-dashboard/decision-evaluation', version: 999 },
  ])(
    '손상·미지원 저장 형식의 이름·ID·개수를 오류에 포함하지 않습니다: %j',
    async ({ format, version }) => {
      // 미래 형식/손상 상태는 시험 전용 DB의 형식 제약만 해제해서 재현합니다.
      await f.database.client.query(
        'alter table enterprise_decision_evaluations drop constraint ck_enterprise_evaluation_format',
      )
      const unsupportedId = randomUUID()
      await f.database.client.query(
        `
      insert into enterprise_decision_evaluations
        (id,organization_id,data_mode,case_revision_id,baseline_alternative_revision_id,format,version,engine_version,fingerprint,input_manifest_hash,result_hash,payload,created_at,created_by)
      select $1,organization_id,data_mode,case_revision_id,baseline_alternative_revision_id,$2,$3,engine_version,fingerprint,input_manifest_hash,result_hash,payload,created_at,created_by
      from enterprise_decision_evaluations where id=$4`,
        [unsupportedId, format, version, f.choice.evaluationRunId],
      )
      queries = []
      const before = await counts(f)
      const response = await callRoute(
        createDecisionEvaluationOptionsRoute(f.dependencies),
        f.request(
          `/api/organizations/${ORG_ID}/enterprise/decision-cases/${realCaseId}/evaluation-options?dataMode=demo`,
          'GET',
        ),
        { organizationId: ORG_ID, caseId: realCaseId },
      )
      expect(response.status).toBe(422)
      const body = JSON.stringify(response.body)
      expect(body).toContain('VALIDATION_FAILED')
      for (const forbidden of [
        unsupportedId,
        f.choice.evaluationRunId,
        f.choice.caseRevisionId,
        '투자 안건',
        'unknown/private-label',
        'items',
        'nextCursor',
      ])
        expect(body).not.toContain(forbidden)
      expect(await counts(f)).toEqual(before)
      expect(queries.filter((q) => /^(insert|update|delete)\b/.test(q))).toEqual([])
    },
  )
})

describe('같은 안건에 실제 저장한 세 형식의 HTTP 조회', () => {
  let f: Awaited<ReturnType<typeof createSupplyChainPersistenceFixture>>
  let expected: Map<string, { format: string; fingerprint: string }>
  beforeAll(async () => {
    f = await createSupplyChainPersistenceFixture()
    const job = await completeSupplyChainPersistenceJob(f)
    const { frozen } = await freezeSupplyChainPersistenceJob(f, job)
    const decisions = new EnterpriseDecisions(f.deps)
    const command = { scope: f.scope, caseId: f.caseId, expectedCaseRevisionId: f.view.revision.id }
    const preview = await decisions.preview(f.fixture.context, command)
    const legacy = await decisions.freeze(f.fixture.context, {
      ...command,
      previewFingerprint: preview.previewFingerprint,
      logicalCommandId: randomUUID(),
    })
    expected = new Map(
      [f.old, frozen, legacy].map((stored) => [
        stored.id,
        { format: stored.document.format, fingerprint: stored.document.fingerprint },
      ]),
    )
  }, 180000)
  afterAll(async () => f?.close())

  it('legacy·workflow·supply-chain의 이름과 지문을 각 전용 검사로 읽습니다', async () => {
    const response = await callRoute(
      createDecisionEvaluationOptionsRoute(f.deps),
      f.fixture.f.request(`${f.base}/evaluation-options?dataMode=demo`, 'GET'),
      f.params,
    )
    expect(response.status).toBe(200)
    const body = response.body as {
      items: Array<{
        evaluationRunId: string
        evaluationFingerprint: string
        format: string
        caseName: string
        caseRevisionId: string
      }>
    }
    expect(body.items).toHaveLength(3)
    for (const item of body.items) {
      const original = expected.get(item.evaluationRunId)
      expect(original).toBeDefined()
      expect(item.format).toBe(original!.format)
      expect(item.evaluationFingerprint).toBe(original!.fingerprint)
      expect(item.caseName).toBe(f.view.revision.name)
      expect(item.caseRevisionId).toBe(f.view.revision.id)
    }
    expect(new Set(body.items.map((v) => v.format)).size).toBe(3)
  })

  it('세 형식의 25개 평가와 동률 23개를 SQL 순서대로 끝까지 읽습니다', async () => {
    const database = f.fixture.f.database
    const hash = (value: unknown) =>
      createHash('sha256').update(JSON.stringify(value)).digest('hex')
    const sourceRows = async () => ({
      evaluation: (
        await database.client.query(
          'select row_to_json(e) as row from enterprise_decision_evaluations e where id=$1',
          [f.old.id],
        )
      ).rows,
      alternatives: (
        await database.client.query(
          'select row_to_json(a) as row from enterprise_decision_evaluation_alternatives a where evaluation_run_id=$1 order by alternative_revision_id',
          [f.old.id],
        )
      ).rows,
    })
    const sourceBefore = hash(await sourceRows())
    const cloneIds = Array.from({ length: 22 }, () => randomUUID())
    await f.deps.unitOfWork.writeSnapshot(async (tx) => {
      for (const id of cloneIds) await tx.evaluations.insertWorkflow({ ...f.old, id })
    })
    expect(hash(await sourceRows())).toBe(sourceBefore)
    const rows = (
      await database.client.query<{
        id: string
        created_at: string
        format: string
        fingerprint: string
        payload: { format: string; fingerprint: string }
      }>(
        'select id::text,created_at::text,format,fingerprint,payload from enterprise_decision_evaluations where organization_id=$1 and data_mode=$2 and case_revision_id=$3 order by created_at desc,id desc',
        [f.scope.organizationId, f.scope.dataMode, f.view.revision.id],
      )
    ).rows
    expect(rows).toHaveLength(25)
    const workflowIds = new Set([f.old.id, ...cloneIds])
    const workflowRows = rows.filter((row) => workflowIds.has(row.id))
    expect(workflowRows).toHaveLength(23)
    expect(new Set(workflowRows.map((row) => row.created_at)).size).toBe(1)
    for (const row of workflowRows) {
      expect(row.payload).toEqual(f.old.document)
      expect(row.fingerprint).toBe(f.old.document.fingerprint)
    }
    expect(new Set(rows.map((row) => row.format))).toEqual(
      new Set([...expected.values()].map((item) => item.format)),
    )
    expect(new Set(rows.map((row) => row.format)).size).toBe(3)
    const before = await mutationRows(database, [
      'enterprise_decision_evaluations',
      'enterprise_decision_evaluation_alternatives',
      'audit_events',
      'enterprise_decision_records',
    ])
    const observedQueries: string[] = []
    // PGlite transaction은 별도 client를 제공하므로 실제 Drizzle logger에서 SQL을 관찰합니다.
    const readUnitOfWork = new DrizzleEnterpriseUnitOfWork(
      drizzle({
        client: database.client,
        logger: { logQuery: (query) => observedQueries.push(query) },
      }),
      f.fixture.clock.now,
    )
    {
      const route = createDecisionEvaluationOptionsRoute({ ...f.deps, unitOfWork: readUnitOfWork })
      const read = async (cursor?: string) => {
        const query = new URLSearchParams({ dataMode: 'demo', limit: '20' })
        if (cursor) query.set('cursor', cursor)
        const response = await callRoute(
          route,
          f.fixture.f.request(`${f.base}/evaluation-options?${query}`, 'GET'),
          f.params,
        )
        expect(response.status).toBe(200)
        return response.body as {
          items: Array<{
            evaluationRunId: string
            evaluationFingerprint: string
            format: string
            caseName: string
            caseRevisionId: string
          }>
          nextCursor: string | null
        }
      }
      const first = await read()
      expect(first.items).toHaveLength(20)
      expect(first.nextCursor).toEqual(expect.any(String))
      const second = await read(first.nextCursor!)
      expect(second.items).toHaveLength(5)
      expect(second.nextCursor).toBeNull()
      const items = [...first.items, ...second.items]
      expect(items.map((item) => item.evaluationRunId)).toEqual(rows.map((row) => row.id))
      expect(new Set(items.map((item) => item.evaluationRunId)).size).toBe(25)
      expect(new Set(items.map((item) => item.format)).size).toBe(3)
      for (const item of items) {
        const stored = rows.find((row) => row.id === item.evaluationRunId)!
        expect(item.format).toBe(stored.format)
        expect(item.format).toBe(stored.payload.format)
        expect(item.evaluationFingerprint).toBe(stored.fingerprint)
        expect(item.evaluationFingerprint).toBe(stored.payload.fingerprint)
        expect(item.caseName).toBe(f.view.revision.name)
        expect(item.caseRevisionId).toBe(f.view.revision.id)
      }
      expect(
        observedQueries.some(
          (query) =>
            /^select\b/i.test(query.trim()) && query.includes('enterprise_decision_evaluations'),
        ),
      ).toBe(true)
      expect(observedQueries.some((query) => query.includes('repeatable read read only'))).toBe(
        true,
      )
      expect(
        observedQueries.filter((query) => /^(insert|update|delete)\b/i.test(query.trim())),
      ).toEqual([])
    }
    expect(
      await mutationRows(database, [
        'enterprise_decision_evaluations',
        'enterprise_decision_evaluation_alternatives',
        'audit_events',
        'enterprise_decision_records',
      ]),
    ).toEqual(before)
    expect(hash(await sourceRows())).toBe(sourceBefore)
  })
})

describe('전체 대안 근거의 실제 현재 권리', () => {
  it('선택하지 않은 대안의 근거도 두 번째 snapshot에서 회수되면 목록 전체를 거절합니다', async () => {
    const f = await createReviewMutationFixture()
    try {
      expect(
        f.decision.alternatives.some((v) =>
          v.evidence.some((ref) => ref.revisionId === f.evidence.id),
        ),
      ).toBe(true)
      const before = await mutationRows(f.database, [
        'enterprise_decision_evaluations',
        'enterprise_decision_records',
      ])
      const original = f.writeUnitOfWork
      let reads = 0
      const guarded: EnterpriseUnitOfWork = {
        run: (work) => original.run(work),
        writeSnapshot: (work) => original.writeSnapshot(work),
        readSnapshot: async (work) => {
          if (++reads === 2) await f.revokeRights()
          return original.readSnapshot(work)
        },
      }
      const service = new ReadDecisionEvaluationOptions({
        unitOfWork: guarded,
        hasher: f.deps.hasher,
        ids: f.deps.ids,
        capabilities: enterpriseCapabilities({ decisions: true, decision_evaluations: true }),
      })
      await expect(
        service.read(f.context, { scope: f.scope, caseId: f.decision.decisionCase.id }),
      ).rejects.toMatchObject({ code: 'EVIDENCE_ACCESS_REVOKED' })
      expect(reads).toBe(2)
      expect(
        (
          await mutationRows(f.database, [
            'enterprise_decision_evaluations',
            'enterprise_decision_records',
          ])
        ).hash,
      ).toBe(before.hash)
    } finally {
      await f.database.close()
    }
  }, 60000)
})
