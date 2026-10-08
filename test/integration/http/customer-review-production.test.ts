import { createHash, randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Actor } from '@/domain/platform/access/authorize'
import type { EnterpriseCustomerReview } from '@/domain/enterprise/customer-review'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { ServerContainer } from '@/infrastructure/config/server-container'
import type { NextRouteHandler } from '@/infrastructure/http/route'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { DrizzleAuditLog } from '@/infrastructure/db/repositories/audit-log'
import { DrizzleCustomerReviewRepository } from '@/infrastructure/db/repositories/customer-review-repository'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleCustomerReviewUnitOfWork } from '@/infrastructure/db/customer-review-unit-of-work'
import type { EnterpriseCustomerReviewWritePorts } from '@/application/enterprise/ports/customer-review-unit-of-work'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import {
  enterpriseEvidenceDemoFixture,
  ENTERPRISE_EVIDENCE_FIXTURE_IDS,
} from '@/application/enterprise/evidence-demo-fixtures'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import { BundledEnterprisePublicEvidenceReader } from '@/infrastructure/enterprise/bundled-public-evidence-reader'
import gpuPrices from '@/infrastructure/reference-data/gpu-prices/2026-10.json'
import { createTestDatabase } from '../../support/db'
import { seedPlatformIdentity, ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'
import {
  evidenceSource,
  evidenceRights,
  evidenceAvailable,
  fixedEvidenceRevision,
} from '../../support/enterprise-evidence'

const injected = vi.hoisted(() => ({
  db: null as PlatformDatabase | null,
  container: null as ServerContainer | null,
  actor: null as Actor | null,
}))
vi.mock('@/infrastructure/db/client', async (original) => ({
  ...(await original<typeof import('@/infrastructure/db/client')>()),
  getDatabase: () => {
    if (!injected.db) throw new Error('격리 DB 필요')
    return { ok: true, db: injected.db }
  },
}))
vi.mock('@/infrastructure/config/server-container', async (original) => ({
  ...(await original<typeof import('@/infrastructure/config/server-container')>()),
  getServerContainer: () => {
    if (!injected.container) throw new Error('합성 actor 필요')
    return injected.container
  },
}))
const AT = '2026-10-08T00:00:00.000Z'
const publicReference = {
  kind: 'gpu_price' as const,
  revisionId: gpuPrices.catalogId,
  entryId: gpuPrices.entries.find((e) => e.source === 'public_list')!.id,
}
const body = { fixtureId: 'PF-Q4', publicReferences: [publicReference] }
const hash = (value: unknown) => createHash('sha256').update(canonicalJson(value)).digest('hex')

describe('J08 실제 Next entry·production UoW의 빈 customer 입력서 저장', () => {
  let client: PGlite,
    db: PlatformDatabase,
    create: NextRouteHandler,
    read: NextRouteHandler,
    record: EnterpriseCustomerReview
  let dataDir: string, command: string
  const root = `http://localhost:3000/api/organizations/${ORG_ID}/enterprise/customer-reviews`
  const findings: Record<string, unknown>[] = []
  const actor: Actor = {
    kind: 'user',
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
    platformRoles: [],
  }
  beforeAll(async () => {
    const template = await createTestDatabase()
    const archive = await template.client.dumpDataDir()
    await template.close()
    dataDir = resolve('.data/customer-review-production', randomUUID())
    await mkdir(dataDir, { recursive: true })
    client = new PGlite(dataDir, { loadDataDir: archive })
    await client.waitReady
    const raw = drizzle({ client })
    db = raw as unknown as PlatformDatabase
    await seedPlatformIdentity({ client, db: raw, close: () => client.close() })
    injected.db = db
    injected.actor = actor
    const container = createServerContainer(
      {
        DATABASE_URL:
          'postgresql://postgres@localhost:5584/synthetic_customer_review?sslmode=disable',
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: db, log: (line) => findings.push({ routeLog: JSON.parse(line) }) },
    )
    injected.container = {
      ...container,
      identity: () => ({
        currentActor: { current: async () => injected.actor ?? { kind: 'anonymous' } },
        identityProvider: {
          verifiedProfile: async () => {
            throw new Error('실제 인증 미연결')
          },
        },
      }),
    }
    vi.stubEnv('ENTERPRISE_CUSTOMER_REVIEW_WRITES_ENABLED', 'true')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(AT))
    const entries = await Promise.all([
      import('@/app/api/organizations/[organizationId]/enterprise/customer-reviews/route'),
      import('@/app/api/organizations/[organizationId]/enterprise/customer-reviews/[reviewId]/route'),
    ])
    expect(entries[0].runtime).toBe('nodejs')
    expect(entries[1].dynamic).toBe('force-dynamic')
    create = entries[0].POST
    read = entries[1].GET
  }, 120000)
  afterAll(async () => {
    vi.restoreAllMocks()
    vi.useRealTimers()
    vi.unstubAllEnvs()
    if (client) {
      await mkdir('.data/customer-review-production', { recursive: true })
      await writeFile(
        '.data/customer-review-production/findings.json',
        JSON.stringify(
          {
            dataDir,
            transport:
              'actual route.ts export + production composition; Web Request/Response, no TCP/Clerk',
            mode: 'synthetic customer-mode identity only; connection deferred',
            findings,
            rows: (
              await client.query(
                'select id,revision_id,logical_command_id,payload_hash,payload from public.enterprise_customer_review_creations order by id',
              )
            ).rows,
          },
          null,
          2,
        ) + '\n',
      )
      await client.close()
    }
    injected.db = null
    injected.container = null
    injected.actor = null
  })
  async function post(value: unknown = body, key: string | null = randomUUID(), org = ORG_ID) {
    return create(
      new Request(root.replace(ORG_ID, org), {
        method: 'POST',
        headers: {
          Origin: 'http://localhost:3000',
          Authorization: 'Bearer synthetic-fixture',
          'Content-Type': 'application/json',
          ...(key ? { 'Idempotency-Key': key } : {}),
        },
        body: JSON.stringify(value),
      }),
      { params: Promise.resolve({ organizationId: org }) },
    )
  }
  function get(id = record.id, query = 'dataMode=customer', org = ORG_ID) {
    return read(new Request(root.replace(ORG_ID, org) + `/${id}?${query}`), {
      params: Promise.resolve({ organizationId: org, reviewId: id }),
    })
  }
  async function counts() {
    return (
      await client.query<{ reviews: number; audits: number }>(
        `select (select count(*)::integer from enterprise_customer_review_creations) as reviews,(select count(*)::integer from audit_events where action='enterprise.customer_review_created') as audits`,
      )
    ).rows[0]!
  }
  it('네 fixture는 새 ID·필드별 미수집 상태만 저장하고 현재 감사와 재조회가 일치한다', async () => {
    for (const fixtureId of ENTERPRISE_EVIDENCE_FIXTURE_IDS) {
      const fixture = enterpriseEvidenceDemoFixture(fixtureId),
        unchanged = canonicalJson(fixture)
      const key = randomUUID(),
        response = await post({ ...body, fixtureId }, key)
      expect(
        response.status,
        JSON.stringify({ body: await response.clone().json(), logs: findings }),
      ).toBe(201)
      expect(response.headers.get('cache-control')).toBe('private, no-store')
      const value = (await response.json()) as EnterpriseCustomerReview
      expect(value).toMatchObject({
        schemaVersion: 1,
        revisionNo: 1,
        parentRevisionId: null,
        dataMode: 'customer',
        internalValues: {},
        observations: [],
        syntheticDependency: false,
        resultState: 'not_evaluated',
        status: 'connection_deferred',
        derivedFrom: { fixtureRevisionId: fixture.fixtureRevisionId, relationship: 'audit_only' },
        publicReferences: [publicReference],
      })
      expect(value.id).not.toBe(value.revisionId)
      expect(value.requirements.every((n) => n.status === 'missing' && n.fixed === null)).toBe(true)
      for (const input of Object.values(fixture.inputs))
        expect(canonicalJson(value)).not.toContain('"' + input + '"')
      expect(canonicalJson(fixture)).toBe(unchanged)
      const saved = await get(value.id)
      expect(saved.status).toBe(200)
      expect(await saved.json()).toEqual(value)
      const audit = (
        await client.query(
          'select target_type,before_revision_id,after_revision_id,details from audit_events where target_id=$1',
          [value.id],
        )
      ).rows[0]
      expect(audit).toMatchObject({
        target_type: 'enterprise_customer_review',
        before_revision_id: null,
        after_revision_id: value.revisionId,
        details: { relationship: 'audit_only', dataMode: 'customer', logicalCommandId: key },
      })
      if (fixtureId === 'PF-Q4') {
        record = value
        command = key
      }
    }
    findings.push({
      flow: 'four fixtures create/read/current registered audit; no inherited amount/observations/approval',
      status: 'PASS',
    })
  }, 60000)
  it('같은 command는 같은 문서를 반환하고 다른 요청은 409이며 감사가 늘지 않는다', async () => {
    const before = await counts(),
      response = await post(body, command)
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual(record)
    expect((await post({ ...body, fixtureId: 'OPS-MONTH' }, command)).status).toBe(409)
    expect(await counts()).toEqual(before)
  })
  it('동시에 온 같은 명령은 문서와 감사 한 건만 남긴다', async () => {
    const before = await counts(),
      key = randomUUID()
    const responses = await Promise.all([post(body, key), post(body, key)])
    expect(responses.map((r) => r.status)).toEqual([201, 201])
    expect(await responses[0]!.json()).toEqual(await responses[1]!.json())
    expect(await counts()).toEqual({ reviews: before.reviews + 1, audits: before.audits + 1 })
  })
  it('writer 기본 비활성 상태는 실제 공통 의존성 조립에서 저장을 거부한다', async () => {
    const before = await counts()
    vi.stubEnv('ENTERPRISE_CUSTOMER_REVIEW_WRITES_ENABLED', 'false')
    try {
      const { enterpriseCustomerReviewDependencies } =
        await import('@/infrastructure/http/routes/enterprise-composition')
      const { createEnterpriseCustomerReviewRoutes } =
        await import('@/infrastructure/http/routes/enterprise-customer-reviews-api')
      const dependencies = enterpriseCustomerReviewDependencies()
      expect(dependencies.customerReviewWriterEnabled).toBe(false)
      const response = await createEnterpriseCustomerReviewRoutes(
        dependencies,
      ).customerReviewCreate(
        new Request(root, {
          method: 'POST',
          headers: {
            Origin: 'http://localhost:3000',
            Authorization: 'Bearer synthetic-fixture',
            'Content-Type': 'application/json',
            'Idempotency-Key': randomUUID(),
          },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ organizationId: ORG_ID }) },
      )
      expect(response.status).toBe(422)
      expect(await response.json()).toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
      expect(await counts()).toEqual(before)
    } finally {
      vi.stubEnv('ENTERPRISE_CUSTOMER_REVIEW_WRITES_ENABLED', 'true')
    }
  })
  it('mode·오염 필드·중복 query·키 누락·타 조직·익명은 저장/노출 없이 거부한다', async () => {
    const before = await counts()
    expect((await post(body, null)).status).toBe(400)
    for (const extra of [
      { dataMode: 'demo' },
      { internalValues: { amount: '5000000' } },
      { observations: [] },
      { resultState: 'evaluated' },
      { approval: { approved: true } },
      { publicReferences: [{ ...publicReference, rights: 'allowed' }] },
    ])
      expect((await post({ ...body, ...extra })).status).toBe(400)
    expect((await get(record.id, 'dataMode=demo')).status).toBe(400)
    expect((await get(record.id, 'dataMode=customer&dataMode=customer')).status).toBe(400)
    expect((await get(record.id, 'dataMode=customer', SECOND_ORG_ID)).status).toBe(404)
    injected.actor = null
    expect((await get()).status).toBe(401)
    expect((await post()).status).toBe(401)
    injected.actor = actor
    expect(await counts()).toEqual(before)
  })
  it('현재 DB 멤버십 회수 후 과거 actor·동일 command도 조회·재저장을 우회하지 못한다', async () => {
    const before = await counts()
    await client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    try {
      expect((await get()).status).toBe(404)
      expect((await post(body, command)).status).toBe(404)
      expect(await counts()).toEqual(before)
    } finally {
      await client.query(
        "update memberships set status='active',removed_at=null where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
  })
  it('감사 실패는 500이며 생성 receipt와 감사가 함께 rollback되고 같은 키 재시도가 성공한다', async () => {
    const before = await counts(),
      key = randomUUID()
    const audit = vi
      .spyOn(DrizzleAuditLog.prototype, 'append')
      .mockRejectedValueOnce(new PlatformError('VALIDATION_FAILED'))
    try {
      expect((await post(body, key)).status).toBe(500)
      expect(await counts()).toEqual(before)
    } finally {
      audit.mockRestore()
    }
    expect((await post(body, key)).status).toBe(201)
    expect(await counts()).toEqual({ reviews: before.reviews + 1, audits: before.audits + 1 })
  })
  it('commit 뒤 권한 회수를 새 snapshot이 막고 receipt는 유지하여 안전한 같은 키 재조회가 가능하다', async () => {
    const before = await counts(),
      key = randomUUID()
    const audit = vi
      .spyOn(DrizzleCustomerReviewUnitOfWork.prototype, 'run')
      .mockImplementationOnce(async function <T>(
        this: DrizzleCustomerReviewUnitOfWork,
        work: (tx: EnterpriseCustomerReviewWritePorts) => Promise<T>,
      ): Promise<T> {
        // Once 구현을 소비한 뒤 실제 run/commit을 호출하고 다음 snapshot 전에 별도 권한 변경을 넣는다.
        const result = await this.run(work)
        await client.query(
          "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
          [ORG_ID, USER_ID],
        )
        return result
      })
    try {
      const response = await post(body, key)
      expect(response.status).toBe(404)
      expect(await response.text()).not.toContain('requirements')
      expect(await counts()).toEqual({ reviews: before.reviews + 1, audits: before.audits + 1 })
    } finally {
      audit.mockRestore()
      await client.query(
        "update memberships set status='active',removed_at=null where organization_id=$1 and user_id=$2",
        [ORG_ID, USER_ID],
      )
    }
    expect((await post(body, key)).status).toBe(201)
    expect(await counts()).toEqual({ reviews: before.reviews + 1, audits: before.audits + 1 })
  })
  it('등록된 실제 공개 pointer의 합성 unconfirmed·철회·read 회수·만료는 현재 SQL head로 판정한다', async () => {
    const publicContext = { scope: 'public' as const },
      fixed = await new BundledEnterprisePublicEvidenceReader().readFixed(publicReference)
    if (!fixed) throw new Error('실제 공개 pointer 필요')
    const source = fixedEvidenceRevision({
      ...evidenceSource,
      id: randomUUID(),
      entityId: randomUUID(),
      context: publicContext,
      sourceKind: fixed.sourceKind,
      sourceLocation: fixed.sourceLocation,
    })
    let rights: EnterpriseSourceRightsRevision = fixedEvidenceRevision({
      ...evidenceRights,
      id: randomUUID(),
      entityId: randomUUID(),
      sourceRevisionId: source.id,
      sourceKind: source.sourceKind,
      permissions: {
        read: 'unconfirmed' as const,
        store: 'unconfirmed' as const,
        process: 'unconfirmed' as const,
        internal_report: 'unconfirmed' as const,
        external_report: 'unconfirmed' as const,
        redistribute: 'unconfirmed' as const,
      },
    })
    let state = fixedEvidenceRevision({
      ...evidenceAvailable,
      id: randomUUID(),
      entityId: randomUUID(),
      context: publicContext,
      sourceRevisionId: source.id,
    })
    const uow = new DrizzleEnterpriseUnitOfWork(db)
    await uow.writeSnapshot(async (tx) => {
      await tx.evidence.insertSource({
        context: publicContext,
        id: source.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: source.createdAt,
        updatedAt: source.createdAt,
        createdBy: USER_ID,
      })
      expect(
        await tx.evidence.saveSourceRevision(publicContext, {
          revision: source,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      expect(
        await tx.evidence.saveRightsRevision(publicContext, {
          revision: rights,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      expect(
        await tx.evidence.saveSourceState(publicContext, {
          revision: state,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    expect((await get()).status).toBe(200)
    const before = await counts()
    const nextRights = async (fields: Partial<typeof rights>) => {
      const old = rights
      rights = fixedEvidenceRevision({
        ...old,
        ...fields,
        id: randomUUID(),
        parentRevisionId: old.id,
        revisionNo: old.revisionNo + 1,
      })
      await uow.writeSnapshot(async (tx) => {
        expect(
          await tx.evidence.saveRightsRevision(publicContext, {
            revision: rights,
            expectedRevisionId: old.id,
            expectedGeneration: old.revisionNo,
          }),
        ).toBe(true)
      })
    }
    await nextRights({ permissions: { ...rights.permissions, read: 'denied' } })
    expect((await get()).status).toBe(404)
    expect((await post(body, command)).status).toBe(404)
    await nextRights({
      permissions: { ...rights.permissions, read: 'unconfirmed' },
      validUntil: '2026-10-07T23:00:00.000Z',
    })
    expect((await get()).status).toBe(404)
    await nextRights({ validUntil: null })
    const old = state
    state = fixedEvidenceRevision({
      ...old,
      id: randomUUID(),
      parentRevisionId: old.id,
      revisionNo: 2,
      state: 'withdrawn' as const,
      reasonCode: 'SYNTHETIC_REVIEW_WITHDRAWAL',
    })
    await uow.writeSnapshot(async (tx) => {
      expect(
        await tx.evidence.saveSourceState(publicContext, {
          revision: state,
          expectedRevisionId: old.id,
          expectedGeneration: 1,
        }),
      ).toBe(true)
    })
    expect((await get()).status).toBe(404)
    expect(await counts()).toEqual(before)
    expect(
      await new DrizzleCustomerReviewRepository(db).getById(
        { organizationId: ORG_ID, dataMode: 'customer' },
        record.id,
      ),
    ).toEqual(record)
    findings.push({
      flow: 'actual bundled public pointer; synthetic registered current rights and source state; no rights grant/value copying',
      status: 'PASS',
    })
  }, 60000)
  it('SQL은 빈 입력서 위조·수정·삭제·truncate를 거부하고 원문서를 보존한다', async () => {
    const before = (
      await client.query(
        'select payload::text from enterprise_customer_review_creations where id=$1',
        [record.id],
      )
    ).rows
    for (const sql of [
      'update enterprise_customer_review_creations set payload=payload where id=$1',
      'delete from enterprise_customer_review_creations where id=$1',
    ])
      await expect(client.query(sql, [record.id])).rejects.toMatchObject({ code: 'P0001' })
    await expect(
      client.query('truncate enterprise_customer_review_creations cascade'),
    ).rejects.toMatchObject({ code: 'P0001' })
    const value = {
      ...record,
      id: randomUUID(),
      revisionId: randomUUID(),
      internalValues: { amount: '5000000' },
      payloadHash: '',
    }
    const { payloadHash: ignored, ...unsigned } = value
    void ignored
    value.payloadHash = hash(unsigned)
    await expect(
      client.query(
        'insert into enterprise_customer_review_creations(organization_id,data_mode,id,revision_id,actor_user_id,logical_command_id,request_hash,payload_hash,created_at,payload) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [
          ORG_ID,
          'customer',
          value.id,
          value.revisionId,
          USER_ID,
          randomUUID(),
          'a'.repeat(64),
          value.payloadHash,
          AT,
          JSON.stringify(value),
        ],
      ),
    ).rejects.toMatchObject({ code: '23514' })
    expect(
      (
        await client.query(
          'select payload::text from enterprise_customer_review_creations where id=$1',
          [record.id],
        )
      ).rows,
    ).toEqual(before)
  })
  it('실제 암호화 backup 복원은 이 저장소의 strict reader를 호출해 문서를 대사한다', async () => {
    const strict = vi.spyOn(DrizzleCustomerReviewRepository.prototype, 'getById')
    const beforePath = (await client.query('show search_path')).rows
    try {
      const archive = await createPgliteBackup(client, 'J08 synthetic review backup passphrase')
      expect(await restoreBackup(archive, 'J08 synthetic review backup passphrase')).toEqual(
        decryptBackup(archive, 'J08 synthetic review backup passphrase').snapshot,
      )
      expect(strict).toHaveBeenCalledWith(
        { organizationId: ORG_ID, dataMode: 'customer' },
        record.id,
      )
    } finally {
      strict.mockRestore()
    }
    expect((await client.query('show search_path')).rows).toEqual(beforePath)
    expect((await get()).status).toBe(404)
    expect(
      await new DrizzleCustomerReviewRepository(db).getById(
        { organizationId: ORG_ID, dataMode: 'customer' },
        record.id,
      ),
    ).toEqual(record)
  }, 120000)
})
