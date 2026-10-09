import { enterpriseTestArtifactDirectory } from '../../support/enterprise-test-storage'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type { ServerContainer } from '@/infrastructure/config/server-container'
import type { Actor } from '@/domain/platform/access/authorize'
import type { NextRouteHandler } from '@/infrastructure/http/route'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { PlatformError } from '@/application/platform/platform-errors'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'
import { EVIDENCE_TIME, evidenceRights } from '../../support/enterprise-evidence'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../support/platform-db'

const injected = vi.hoisted(() => ({
  db: null as PlatformDatabase | null,
  container: null as ServerContainer | null,
  actor: null as Actor | null,
}))
// 실제 route.ts → 실제 composition → 같은 DB UoW/저장소를 실행한다. factory는 대체하지 않는다.
vi.mock('@/infrastructure/db/client', async (original) => ({
  ...(await original<typeof import('@/infrastructure/db/client')>()),
  getDatabase: () => {
    if (!injected.db) throw new Error('정식 migration DB 주입 필요')
    return { ok: true, db: injected.db }
  },
}))
vi.mock('@/infrastructure/config/server-container', async (original) => ({
  ...(await original<typeof import('@/infrastructure/config/server-container')>()),
  getServerContainer: () => {
    if (!injected.container) throw new Error('합성 container 주입 필요')
    return injected.container
  },
}))

describe('실제 Next route entry와 production composition의 격리 DB 연결', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>
  let original: Awaited<ReturnType<typeof f.saveRecords>>
  let preview: NextRouteHandler,
    freeze: NextRouteHandler,
    read: NextRouteHandler,
    exportCsv: NextRouteHandler,
    fixedLedger: NextRouteHandler,
    publicObservations: NextRouteHandler
  const root = `/api/organizations/${ORG_ID}/enterprise`
  const findings: Record<string, unknown>[] = []
  beforeAll(async () => {
    f = await createEnterpriseLineageFixedRecords()
    original = await f.saveRecords(true)
    injected.db = f.database.db as unknown as PlatformDatabase
    injected.actor = f.actor
    const container = createServerContainer(
      {
        DATABASE_URL: 'postgresql://postgres@127.0.0.1:5557/isolated_fixture?sslmode=disable',
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: injected.db, log: () => {} },
    )
    injected.container = {
      ...container,
      identity: () => ({
        currentActor: {
          current: async () => {
            if (!injected.actor) throw new PlatformError('UNAUTHENTICATED')
            return injected.actor
          },
        },
        identityProvider: {
          verifiedProfile: async () => {
            throw new Error('실제 인증은 보류')
          },
        },
      }),
    }
    vi.stubEnv('ENTERPRISE_TCA_WRITES_ENABLED', 'true')
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(EVIDENCE_TIME))
    const paths = await Promise.all([
      import('@/app/api/organizations/[organizationId]/enterprise/tca-evaluations/preview/route'),
      import('@/app/api/organizations/[organizationId]/enterprise/tca-evaluations/route'),
      import('@/app/api/organizations/[organizationId]/enterprise/tca-evaluations/[runId]/route'),
      import('@/app/api/organizations/[organizationId]/enterprise/tca-evaluations/[runId]/export/route'),
      import('@/app/api/organizations/[organizationId]/enterprise/tca-ledger-revisions/[revisionId]/route'),
    ])
    for (const entry of paths) {
      expect(entry.runtime).toBe('nodejs')
      expect(entry.dynamic).toBe('force-dynamic')
    }
    preview = paths[0].POST
    freeze = paths[1].POST
    read = paths[2].GET
    exportCsv = paths[3].POST
    fixedLedger = paths[4].GET
    publicObservations = (await import('@/app/api/enterprise/evidence/public-observations/route'))
      .GET
  }, 120_000)
  afterAll(async () => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    const artifactDirectory = enterpriseTestArtifactDirectory('next-route-entry')
    await mkdir(artifactDirectory, { recursive: true })
    await writeFile(
      resolve(artifactDirectory, 'findings.json'),
      JSON.stringify(
        {
          entry:
            'actual src/app/api route.ts exports; actual enterprise-composition.ts factories/UoW',
          injection: 'test-only DB resolver and synthetic actor; real migrated memory PGlite',
          transport:
            'Web Request/Response route entry invocation; live Next compiler/TCP not exercised',
          dataDir: f?.dataDir,
          findings,
          customer: 'deferred',
        },
        null,
        2,
      ) + '\n',
    )
    injected.db = null
    injected.container = null
    injected.actor = null
    await f?.database.close()
  })
  function call(
    handler: NextRouteHandler,
    path: string,
    params: Record<string, string>,
    body?: unknown,
    key = randomUUID(),
  ) {
    return handler(
      new Request('https://example.test' + root + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: 'Bearer synthetic-session',
          Origin: 'https://example.test',
          ...(body === undefined
            ? {}
            : { 'Content-Type': 'application/json', 'Idempotency-Key': key }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      { params: Promise.resolve({ organizationId: ORG_ID, ...params }) },
    )
  }
  it('public wrapper는 동일 행 p99와 한도를 전달하고 실제 단위 미확인을 유지한다', async () => {
    const before = (await f.database.client.query('select count(*) from audit_events')).rows
    const query =
      'revisionId=inferencex-observed-2026-10-05&model=dsv4&inputTokens=8192&outputTokens=1024'
    const url = 'https://example.test/api/enterprise/evidence/public-observations?'
    const request = (suffix: string) =>
      publicObservations(new Request(url + query + suffix), { params: Promise.resolve({}) })
    const response = await request(
      '&ttftLimitValue=800&ttftLimitUnit=ms&itlLimitValue=70&itlLimitUnit=ms',
    )
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.selection).toMatchObject({ requestRows: 154, selectedRows: 64, excludedRows: 90 })
    expect(body.fixed).toMatchObject({
      syntheticDependency: false,
      rights: 'unconfirmed',
      rawBytesHash: null,
    })
    expect(body.tailLatency).toMatchObject({
      engineVersion: 'goodput-tail-latency-v1',
      scope: 'public_benchmark_configuration',
      jointSuccessRate: null,
      customerQualityConfirmed: false,
    })
    expect(body.tailLatency.rows).toHaveLength(64)
    for (const row of body.tailLatency.rows) {
      expect(row.evaluation.status).toBe('undetermined')
      expect(row.evaluation.checks.ttft.measured).toBeNull()
      expect(row.evaluation.checks.itl.measured).toBeNull()
      expect(row.evaluation.row.rowId).toBe(row.id)
      expect(row.fixed.normalizedHash).toBe(body.fixed.normalizedHash)
    }
    const ordinary = await request('')
    expect(ordinary.status).toBe(200)
    expect((await ordinary.json()).tailLatency).toBeUndefined()
    expect((await request('&ttftLimitValue=800')).status).toBe(400)
    expect(
      (
        await request(
          '&ttftLimitValue=800&ttftLimitValue=900&ttftLimitUnit=ms&itlLimitValue=70&itlLimitUnit=ms',
        )
      ).status,
    ).toBe(400)
    expect((await f.database.client.query('select count(*) from audit_events')).rows).toEqual(
      before,
    )
    findings.push({
      flow: 'actual public route same-row p99/units/missing limits/no audit',
      status: 'PASS',
    })
  })
  it('wrapper 미리보기→고정→같은키 재전송→고정 GET→기준 CSV를 실제 원장과 대사한다', async () => {
    const publicResponse = await publicObservations(
      new Request(
        'http://localhost:3000/api/enterprise/evidence/public-observations?revisionId=inferencex-observed-2026-10-05&model=dsv4&inputTokens=8192&outputTokens=1024&ttftLimitValue=800&ttftLimitUnit=ms&itlLimitValue=70&itlLimitUnit=ms',
      ),
      { params: Promise.resolve({}) },
    )
    expect(publicResponse.status).toBe(200)
    const publicFixed = await publicResponse.json()
    const scenario = {
      ...original.record.document.scenario,
      tca: {
        ...original.record.document.scenario.tca,
        outcome: { status: 'unknown' as const, reasonCode: 'NEXT_ENTRY_SYNTHETIC_PLANNING' },
        publicTailLatency: {
          revisionId: publicFixed.fixed.revisionId,
          normalizedHash: publicFixed.fixed.normalizedHash,
          rowId: publicFixed.tailLatency.rows[0].id,
          model: 'dsv4',
          inputTokens: 8192,
          outputTokens: 1024,
          limits: { ttft: { value: '800', unit: 'ms' }, itl: { value: '70', unit: 'ms' } },
        },
      },
    }
    const p = await call(preview, '/tca-evaluations/preview', {}, { scenario })
    expect(p.status).toBe(200)
    const prepared = await p.json()
    const command = { scenario, previewFingerprint: prepared.fingerprint },
      key = randomUUID()
    const first = await call(freeze, '/tca-evaluations', {}, command, key)
    expect(first.status).toBe(201)
    const saved = await first.json()
    expect(saved.document.result.publicTailLatency).toMatchObject({
      evaluation: { status: 'undetermined' },
      jointSuccessRate: null,
      customerQualityConfirmed: false,
      publicationAllowed: false,
      source: { rights: 'unconfirmed', syntheticDependency: false },
    })
    expect(saved.document.result.total).toEqual(original.record.document.result.total)
    const replay = await call(freeze, '/tca-evaluations', {}, command, key)
    expect(replay.status).toBe(201)
    expect(await replay.json()).toEqual(saved)
    const detail = await call(read, `/tca-evaluations/${saved.id}?dataMode=demo`, {
      runId: saved.id,
    })
    expect(detail.headers.get('cache-control')).toBe('private, no-store')
    expect(await detail.json()).toMatchObject({ access: 'available', document: saved.document })
    const csv = await call(
      exportCsv,
      `/tca-evaluations/${saved.id}/export`,
      { runId: saved.id },
      {
        dataMode: 'demo',
        expectedFingerprint: saved.document.fingerprint,
        projection: 'full',
      },
    )
    expect(csv.status).toBe(200)
    const text = await csv.text()
    expect(text).toContain(saved.document.fingerprint)
    expect(text).toContain('recognitionBasis')
    expect(text).toContain('period_cost')
    expect(text).toContain('publicTailStatus')
    expect(text).toContain(publicFixed.fixed.normalizedHash)
    expect((await f.database.client.query('select id from tca_evaluations')).rows).toHaveLength(2)
    findings.push({
      flow: 'preview/freeze/replay/read/csv',
      runId: saved.id,
      fingerprint: saved.document.fingerprint,
      status: 'PASS',
      publicTail: saved.document.result.publicTailLatency,
    })
  }, 60_000)
  it('고정 상세의 현재 권한·조직·query 검증을 wrapper에서 유지하고 GET 쓰기가 없다', async () => {
    const doc = original.record.document,
      params = { revisionId: doc.scenario.tca.ledgerRevisionId }
    const path = `/tca-ledger-revisions/${params.revisionId}?dataMode=demo&expectedLedgerHash=${doc.scenario.tca.ledgerHash}`
    const before = await f.snapshot()
    const detail = await call(fixedLedger, path, params)
    expect(detail.status).toBe(200)
    expect(detail.headers.get('cache-control')).toBe('private, no-store')
    expect(await detail.json()).toMatchObject({
      revision: { id: params.revisionId, payloadHash: doc.scenario.tca.ledgerHash },
    })
    expect((await call(fixedLedger, path + '&dataMode=demo', params)).status).toBe(400)
    const foreign = await fixedLedger(
      new Request('https://example.test' + root.replace(ORG_ID, SECOND_ORG_ID) + path),
      { params: Promise.resolve({ organizationId: SECOND_ORG_ID, ...params }) },
    )
    expect(foreign.status).toBe(404)
    expect(await f.snapshot()).toEqual(before)
    injected.actor = null
    expect((await call(fixedLedger, path, params)).status).toBe(401)
    injected.actor = f.actor
    findings.push({ flow: 'fixed-read scope/query/actor/no-write', status: 'PASS' })
  }, 60_000)
  it('wrapper 재조회·CSV가 현재 read 회수를 반영하고 과거 고정 문서를 변경하지 않는다', async () => {
    const before = (
      await f.database.client.query('select document::text from tca_evaluations order by id')
    ).rows
    const control = await f.uow.readSnapshot((tx) =>
      tx.evidence.getSourceControl(f.context, f.source.id),
    )
    if (!control?.currentRightsRevisionId) throw new Error('현재 권리 head 필요')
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
      { revisionId: control.currentRightsRevisionId, generation: control.rightsGeneration },
    )
    const id = original.record.id
    const detail = await call(read, `/tca-evaluations/${id}?dataMode=demo`, { runId: id })
    expect(await detail.json()).toMatchObject({ access: 'restricted', document: null })
    const csv = await call(
      exportCsv,
      `/tca-evaluations/${id}/export`,
      { runId: id },
      {
        dataMode: 'demo',
        expectedFingerprint: original.record.document.fingerprint,
        projection: 'full',
      },
    )
    expect(csv.status).toBe(403)
    expect(await csv.text()).not.toContain('5000000')
    expect(
      (await f.database.client.query('select document::text from tca_evaluations order by id'))
        .rows,
    ).toEqual(before)
    expect(
      (
        await f.database.client.query('select organization_id from memberships where user_id=$1', [
          USER_ID,
        ])
      ).rows.length,
    ).toBeGreaterThan(0)
    findings.push({
      flow: 'current rights masking/csv denial/immutable past documents',
      status: 'PASS',
    })
  }, 60_000)
})
