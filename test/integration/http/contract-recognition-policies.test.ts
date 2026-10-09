import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { EnterpriseInvestments } from '@/application/enterprise/use-cases/investments'
import { ContractRecognitionPolicies } from '@/application/enterprise/use-cases/contract-recognition-policies'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { createContractRecognitionPolicyRoutes } from '@/infrastructure/http/routes/enterprise-contract-recognition-api'
import { createEnterpriseInvestmentComparisonRoutes } from '@/infrastructure/http/routes/enterprise-investment-comparisons-api'
import { investmentToJson } from '@/application/enterprise/dtos/investment-json'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
import type {
  EnterpriseTransactionalPorts,
  EnterpriseUnitOfWork,
} from '@/application/enterprise/ports/enterprise-unit-of-work'
import type { CommercialContractRevision } from '@/domain/enterprise/commercial-contract'
import type { ContractTransitionRecognitionRevision } from '@/domain/enterprise/contract-transition-timeline'
import type { ContractTransitionPreviewResult } from '@/application/enterprise/dtos/contract-transition-preview'
import { contractRecognitionPolicyHash } from '@/infrastructure/persistence/contract-recognition-policy-schema'
import { timelineFixture } from '../../support/contract-transition-fixture'
import { createProjectHttpFixture } from '../../support/project-http'
import { callRoute } from '../../support/http'
import { ORG_ID } from '../../support/platform-db'

describe('고정 계약 인식 정책 실제 저장·조회', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let deps: ReturnType<typeof dependencies>
  let routes: ReturnType<typeof createContractRecognitionPolicyRoutes>
  const scope = { organizationId: ORG_ID, dataMode: 'demo' as const }
  const template = timelineFixture()
  const base = `/api/organizations/${ORG_ID}/enterprise`
  function dependencies(unitOfWork: EnterpriseUnitOfWork) {
    return {
      ...f.deps,
      unitOfWork,
      currentAccess: new DrizzleEnterpriseCurrentAccessReader(f.database.db),
      capabilities: enterpriseCapabilities({ commercial_contracts: true }),
      idempotency: { ...f.deps.idempotency, unitOfWork },
      requestNow: () => new Date('2025-12-02T00:00:00Z'),
    }
  }
  beforeAll(async () => {
    f = await createProjectHttpFixture()
    deps = dependencies(new DrizzleEnterpriseUnitOfWork(f.database.db))
    routes = createContractRecognitionPolicyRoutes(deps)
  }, 120000)
  afterAll(async () => {
    await f?.database.close()
  })
  async function create(index = 0) {
    const c = template.change[index]!.contract
    return new EnterpriseInvestments(deps).reviseContract(
      {
        actor: await f.deps.currentActor.current(),
        requestId: randomUUID(),
        now: deps.requestNow(),
      },
      {
        scope,
        fields: {
          name: c.name,
          counterparty: c.counterparty,
          status: c.status,
          currency: c.currency,
          effectivePeriod: c.effectivePeriod,
          publicPriceReleaseId: c.publicPriceReleaseId,
          executedAt: c.executedAt,
          renewalNoticeAt: c.renewalNoticeAt,
          renewalNoticeTimeZone: c.renewalNoticeTimeZone,
          termination: c.termination,
          evidence: c.evidence,
          recognitionPolicyRevisionId: null,
          paymentEvents: c.paymentEvents.map((e) => ({
            id: e.id,
            at: e.at,
            amount: e.amount,
            kind: e.kind,
            paymentStatus: e.paymentStatus,
            confidence: e.confidence,
            evidence: e.evidence,
          })),
        },
      },
    )
  }
  function body(
    c: CommercialContractRevision,
    method: 'as_reported' | 'calendar_days' | 'equal_months' = 'equal_months',
  ) {
    return {
      dataMode: 'demo' as const,
      expectedRevisionId: c.id,
      expectedGeneration: c.revisionNo,
      fields: {
        method,
        lines: c.paymentEvents.map((e) => ({
          cashEventId: e.id,
          servicePeriod: c.effectivePeriod,
          inclusion: 'included' as const,
          exclusionReason: null,
        })),
      },
    }
  }
  async function save(
    c: CommercialContractRevision,
    key = randomUUID(),
    r = routes,
    input: unknown = body(c),
  ) {
    return callRoute(
      r.revise,
      f.request(`${base}/contracts/${c.entityId}/recognition-policies`, 'POST', input, key),
      { organizationId: ORG_ID, contractId: c.entityId },
    )
  }
  type Saved = {
    revision: CommercialContractRevision
    policy: ContractTransitionRecognitionRevision
  }
  async function read(v: Saved, query = '') {
    return callRoute(
      routes.read,
      f.request(
        `${base}/contract-recognition-policies/${v.policy.id}?dataMode=demo&contractRevisionId=${v.revision.id}${query}`,
      ),
      { organizationId: ORG_ID, policyRevisionId: v.policy.id },
    )
  }
  it('정책·계약·감사를 같은 transaction에 저장하고 지급 사실 및 과거 개정을 보존한다', async () => {
    const diagnostic = await create()
    await new ContractRecognitionPolicies(deps).execute(
      {
        actor: await f.deps.currentActor.current(),
        requestId: 'policy-direct-store',
        now: deps.requestNow(),
      },
      { ...body(diagnostic.revision), scope, contractId: diagnostic.revision.entityId },
    )
    const created = await create()
    const key = randomUUID()
    const result = await save(created.revision, key)
    expect(result.status, result.body as string).toBe(201)
    const saved = result.body as Saved
    expect((await save(created.revision, key)).body).toEqual(result.body)
    expect((await read(saved)).body).toEqual(saved.policy)
    expect((await read(saved)).headers.get('cache-control')).toBe('private, no-store')
    const actual = await deps.unitOfWork.readSnapshot((tx) =>
      tx.commercialContracts.getRevision(scope, saved.revision.id),
    )
    const old = await deps.unitOfWork.readSnapshot((tx) =>
      tx.commercialContracts.getRevision(scope, created.revision.id),
    )
    const facts = (c: CommercialContractRevision) =>
      c.paymentEvents.map((e) =>
        investmentToJson({
          id: e.id,
          at: e.at,
          amount: e.amount,
          kind: e.kind,
          paymentStatus: e.paymentStatus,
          confidence: e.confidence,
          evidence: e.evidence,
          organizationId: e.organizationId,
          dataMode: e.dataMode,
        }),
      )
    expect(facts(actual!)).toEqual(facts(created.revision))
    expect(old).toEqual(created.revision)
    expect(actual!.recognitionPolicyRevisionId).toBe(saved.policy.id)
    expect(saved.policy.provenance).toEqual({
      sourceKind: 'user_assumption',
      syntheticDependency: true,
    })
    const audits = await f.database.client.query(
      'select before_revision_id,after_revision_id from audit_events where target_id=$1 and action=$2',
      [created.revision.entityId, 'enterprise.commercial_contract_revised'],
    )
    expect(audits.rows).toHaveLength(2)
    expect(audits.rows[1]).toEqual({
      before_revision_id: created.revision.id,
      after_revision_id: saved.revision.id,
    })
  })
  it('고정 인식 정책으로 시점별 현금·기간 원가·중복·잔여 의무를 실제 미리보기에서 동시에 계산한다', async () => {
    const old = await create(0),
      next = await create(1)
    const a = (await save(old.revision, randomUUID(), routes, body(old.revision, 'calendar_days')))
        .body as Saved,
      b = (await save(next.revision, randomUUID(), routes, body(next.revision, 'calendar_days')))
        .body as Saved
    const recognition = new ContractRecognitionPolicies(deps)
    const previews = createEnterpriseInvestmentComparisonRoutes({
      ...deps,
      contractTransitionRecognitionReader: recognition,
    })
    const input = {
      dataMode: scope.dataMode,
      currency: 'KRW',
      period: template.period,
      asOf: template.asOf,
      keep: [{ entityId: a.revision.entityId, revisionId: a.revision.id }],
      change: [
        { entityId: a.revision.entityId, revisionId: a.revision.id },
        { entityId: b.revision.entityId, revisionId: b.revision.id },
      ],
    }
    const request = input
    const first = await callRoute(
      previews.contractTransitionPreview,
      f.request(`${base}/contract-transition-previews`, 'POST', request),
      { organizationId: ORG_ID },
    )
    expect(first.status, first.body as string).toBe(200)
    const value = first.body as Record<string, unknown>
    expect(value).toMatchObject({ persisted: false, authorizationCreated: false })
    const result = value.result as ContractTransitionPreviewResult
    expect(result.cash.switchOutflow).toEqual({ amount: '6100000', currency: 'KRW' })
    expect(result.periodCost).toEqual({
      status: 'calculated',
      value: { amount: '6100000', currency: 'KRW' },
    })
    expect(result.overlap.hours).toBe('1416')
    expect(result.changeObligations.futureHypothetical).toEqual({
      amount: '2100000',
      currency: 'KRW',
    })
    const second = await callRoute(
      previews.contractTransitionPreview,
      f.request(`${base}/contract-transition-previews`, 'POST', {
        ...request,
        asOf: '2026-02-02T00:00:00Z',
      }),
      { organizationId: ORG_ID },
    )
    expect(second.status, second.body as string).toBe(200)
    expect(second.body).not.toEqual(first.body)
    const later = (second.body as { result: ContractTransitionPreviewResult }).result
    expect(later.cash.switchOutflow).toMatchObject({
      status: 'unknown',
      reasonCode: 'PAYMENT_TIMING_UNCONFIRMED',
    })
    expect(later.periodCost).toMatchObject({ status: 'calculated' })
    if (later.periodCost.status === 'calculated')
      expect(Number(later.periodCost.value.amount)).toBeCloseTo((6100000 * 27) / 59, 5)
    expect(later.periodCost).not.toEqual(result.periodCost)
    expect(later.overlap.hours).toBe('648')
    expect(later.changeObligations.futureHypothetical).toEqual({ amount: '0', currency: 'KRW' })
    if (process.env.ENTERPRISE_RECOGNITION_SAMPLE)
      writeFileSync(
        process.env.ENTERPRISE_RECOGNITION_SAMPLE,
        JSON.stringify({ data: 'synthetic demo', first: first.body, later: second.body }, null, 2) +
          '\n',
      )
    // Production reads retain the exact policy hashes after another policy revision.
    const current = await deps.unitOfWork.readSnapshot((tx) =>
      tx.commercialContracts.getRevision(scope, a.revision.id),
    )
    const revised = await save(current!, randomUUID(), routes, body(current!, 'calendar_days'))
    expect(revised.status, revised.body as string).toBe(201)
    expect((await read(a)).body).toEqual(a.policy)
  })
  it('정책이 없는 계약의 기간 원가는 unknown을 유지한다', async () => {
    const c = await create(),
      previews = createEnterpriseInvestmentComparisonRoutes({
        ...deps,
        contractTransitionRecognitionReader: new ContractRecognitionPolicies(deps),
      })
    const ref = { entityId: c.revision.entityId, revisionId: c.revision.id }
    const r = await callRoute(
      previews.contractTransitionPreview,
      f.request(`${base}/contract-transition-previews`, 'POST', {
        dataMode: 'demo',
        currency: 'KRW',
        period: template.period,
        asOf: template.asOf,
        keep: [ref],
        change: [ref],
      }),
      { organizationId: ORG_ID },
    )
    expect(r.status, r.body as string).toBe(200)
    expect(JSON.stringify(r.body)).toContain('RECOGNITION_POLICY_UNCONFIRMED')
  })
  it('별도 키의 stale 저장·중복 사건·과도한 필드·모드 혼합을 거부한다', async () => {
    const c = await create()
    expect((await save(c.revision)).status).toBe(201)
    expect((await save(c.revision)).status).toBe(409)
    const d = await create(),
      input = body(d.revision)
    expect(
      (
        await save(d.revision, randomUUID(), routes, {
          ...input,
          fields: { ...input.fields, lines: [input.fields.lines[0], input.fields.lines[0]] },
        })
      ).status,
    ).toBe(422)
    expect(
      (
        await save(d.revision, randomUUID(), routes, {
          ...input,
          fields: { ...input.fields, amount: '0' },
        })
      ).status,
    ).toBe(400)
    expect(
      (await save(d.revision, randomUUID(), routes, { ...input, dataMode: 'customer' })).status,
    ).toBe(422)
  })
  it('감사 실패는 새 정책과 계약 head를 모두 rollback한다', async () => {
    const c = await create(),
      uow = deps.unitOfWork
    const failing: EnterpriseUnitOfWork = {
      readSnapshot: (w) => uow.readSnapshot(w),
      writeSnapshot: (w) => uow.writeSnapshot(w),
      run: (w) =>
        uow.run((tx) =>
          w({
            ...tx,
            audit: {
              append: async () => {
                throw Error('합성 감사 장애')
              },
            },
          } as EnterpriseTransactionalPorts),
        ),
    }
    const r = await save(
      c.revision,
      randomUUID(),
      createContractRecognitionPolicyRoutes(dependencies(failing)),
    )
    expect(r.status, r.body as string).toBe(500)
    const identity = await uow.readSnapshot((tx) =>
      tx.commercialContracts.getById(scope, c.revision.entityId),
    )
    expect(identity!.currentRevisionId).toBe(c.revision.id)
    const count = await f.database.client.query(
      'select count(*)::int as n from enterprise_contract_recognition_policy_revisions where contract_entity_id=$1',
      [c.revision.entityId],
    )
    expect(count.rows[0]).toEqual({ n: 0 })
  })
  it('현재 역할 철회 뒤 저장 replay와 고정 조회를 거부하며 중복 query도 거부한다', async () => {
    const c = await create(),
      key = randomUUID(),
      r = await save(c.revision, key),
      saved = r.body as Saved
    expect((await read(saved, '&dataMode=demo')).status).toBe(422)
    await f.role('viewer')
    expect((await save(c.revision, key)).status).toBe(403)
    expect((await read(saved)).status).toBe(403)
    f.setActor({
      kind: 'user',
      userId: c.revision.createdBy,
      verifiedEmail: 'owner@example.com',
      memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
      platformRoles: [],
    })
  })
  it('SQL 불변 제약과 암호화 백업의 실제 strict reader 복원에 정책을 포함한다', async () => {
    const c = await create(),
      saved = (await save(c.revision)).body as Saved
    await expect(
      f.database.client.query(
        'update enterprise_contract_recognition_policy_revisions set payload=payload where id=$1',
        [saved.policy.id],
      ),
    ).rejects.toMatchObject({ code: 'P0001', message: 'enterprise revision is immutable' })
    await expect(
      f.database.client.query(
        'delete from enterprise_contract_recognition_policy_revisions where id=$1',
        [saved.policy.id],
      ),
    ).rejects.toMatchObject({ code: 'P0001', message: 'enterprise revision is immutable' })
    const file = await createPgliteBackup(f.database.client, 'local-demo-policy-passphrase')
    const snapshot = await restoreBackup(file, 'local-demo-policy-passphrase')
    expect(
      snapshot.tables.find((t) => t.name === 'enterprise_contract_recognition_policy_revisions')!
        .count,
    ).toBeGreaterThan(0)
  }, 120000)
  it('자기일치 hash여도 미등록 필드와 다른 고정 계약으로의 정책 위조는 직접 SQL에서 거부한다', async () => {
    const c = await create(),
      saved = (await save(c.revision)).body as Saved,
      target = await create()
    async function insert(p: ContractTransitionRecognitionRevision) {
      const raw = { ...p, payloadHash: contractRecognitionPolicyHash(p) }
      return f.database.client.query(
        'insert into enterprise_contract_recognition_policy_revisions(id,organization_id,data_mode,entity_id,revision_no,parent_revision_id,schema_version,payload_hash,payload,created_at,created_by,contract_entity_id,contract_revision_id) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
        [
          raw.id,
          raw.organizationId,
          raw.dataMode,
          raw.entityId,
          raw.revisionNo,
          raw.parentRevisionId,
          raw.schemaVersion,
          raw.payloadHash,
          JSON.stringify(raw),
          raw.createdAt,
          raw.createdBy,
          raw.contractRevision.entityId,
          raw.contractRevision.revisionId,
        ],
      )
    }
    const forged = {
      ...saved.policy,
      id: randomUUID(),
      entityId: randomUUID(),
      contractRevision: { entityId: target.revision.entityId, revisionId: target.revision.id },
    }
    await expect(
      insert({ ...forged, unexpected: 'self-consistent' } as ContractTransitionRecognitionRevision),
    ).rejects.toMatchObject({
      code: '23514',
      message: 'strict fixed contract recognition payload/hash required',
    })
    await expect(insert(forged)).rejects.toMatchObject({
      code: '23514',
      message: 'exact fixed contract revision/recognition policy required',
    })
  })
})
