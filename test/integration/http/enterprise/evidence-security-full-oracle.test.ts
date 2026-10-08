import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { IssuedPublicLinkDto, SharedRevisionDto } from '@/application/platform/dtos/sharing'
import type { ProjectDto } from '@/application/platform/dtos/projects'
import type { WorkloadRegistration } from '@/domain/enterprise/workload-mapping'
import type { WorkloadBindingView } from '@/application/enterprise/dtos/workload-mapping'
import { enterpriseEvidenceRevisionHash } from '@/infrastructure/persistence/enterprise-evidence-schema'
import { UrlShareStateCodec } from '@/infrastructure/persistence/url-share-state-codec'
import { ReviewEnterpriseSourceRights } from '@/application/enterprise/use-cases/review-source-rights'
import { rawCatalogRoute } from '../../../support/catalog-http'
import { seedEvidence } from '../../../support/publication-db'
import { callRoute } from '../../../support/http'
import { HTTP_INPUT } from '../../../support/project-http'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'
import {
  createSecurityFullOracleFixture,
  SECURITY_RAW,
  securityHash,
  securityProof,
} from '../../../support/enterprise-evidence-security-full-oracle'

// 공통 test/support/db와 제품 파일은 수정하지 않고 이 파일만 디스크 DB를 사용합니다.
vi.mock('../../../support/db', async () => {
  const { PGlite } = await import('@electric-sql/pglite')
  const { drizzle } = await import('drizzle-orm/pglite')
  const { migratePglite } = await import('@/infrastructure/db/migrate')
  return {
    createTestDatabase: async (onQuery?: (query: string) => void) => {
      const path = join(
        process.cwd(),
        '.data',
        'evidence-acceptance-v1-v2-followup',
        'security-db',
        randomUUID(),
      )
      await mkdir(path, { recursive: true })
      const client = new PGlite(path)
      await client.waitReady
      const db = drizzle({
        client,
        logger: onQuery ? { logQuery: (query: string) => onQuery(query) } : false,
      })
      await migratePglite(db)
      return { client, db, close: () => client.close() }
    },
  }
})
let f: Awaited<ReturnType<typeof createSecurityFullOracleFixture>> | undefined
afterEach(async () => {
  await f?.database.close()
  f = undefined
})
const base = '/api/organizations/' + ORG_ID + '/enterprise'
async function setup() {
  f = await createSecurityFullOracleFixture()
  return f
}
function publicRequest(token: string, suffix = '') {
  return new Request('https://example.test/api/shared-revision' + suffix, {
    headers: { 'X-Share-Token': token },
  })
}
function withoutRequestId(body: unknown) {
  const { requestId: unused, ...other } = body as Record<string, unknown>
  void unused
  return other
}

describe('원문 oracle: 공개 s·첨부 다운로드·수입/매핑의 실제 격리', () => {
  it('C07 공개 고정 계획의 s 왕복·익명 JSON/CSV 첨부에는 같은 DB 내부 원문/근거와 조직 식별자가 없다', async () => {
    const f = await setup()
    const raw = await f.unitOfWork.readSnapshot((tx) =>
      tx.evidence.readCaptureBytes(
        f.evidence.context,
        f.evidence.evidence.captureRevisionId,
        f.context.now.toISOString(),
      ),
    )
    expect(new TextDecoder().decode(raw!)).toBe(SECURITY_RAW)
    const key = randomUUID(),
      path = '/api/scenario-revisions/' + f.saved.revision.id + '/public-links'
    const issue = await callRoute(
      f.sharing.G2,
      f.request(path, 'POST', { acknowledged: true }, key),
      { revisionId: f.saved.revision.id },
    )
    expect(issue.status, JSON.stringify(issue.body)).toBe(201)
    const issued = issue.body as IssuedPublicLinkDto
    expect(issued.url).toContain('/shared#link=')
    const view = await f.sharing.G5(publicRequest(issued.token!), { params: Promise.resolve({}) })
    expect(view.status).toBe(200)
    expect(view.headers.get('Cache-Control')).toBe('no-store')
    expect(view.headers.get('Referrer-Policy')).toBe('no-referrer')
    expect(view.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
    const shared = (await view.json()) as SharedRevisionDto
    expect(shared.run?.status).toBe('completed')
    const codec = new UrlShareStateCodec()
    const s = await codec.encodePublic({ version: 1, scenario: shared.input })
    expect((await codec.decodePublic(s)).scenario).toEqual(shared.input)
    const outputs = [JSON.stringify(shared), Buffer.from(s, 'base64url').toString('utf8')]
    const downloads: { format: string; bytes: number; hash: string }[] = []
    for (const format of ['json', 'csv']) {
      const response = await f.sharing.G6(
        publicRequest(issued.token!, '/export?format=' + format),
        { params: Promise.resolve({}) },
      )
      expect(response.status).toBe(200)
      expect(response.headers.get('Content-Disposition')).toContain('attachment; filename=')
      expect(response.headers.get('Cache-Control')).toBe('no-store')
      const content = await response.text()
      expect(content.length).toBeGreaterThan(100)
      outputs.push(content)
      downloads.push({ format, bytes: Buffer.byteLength(content), hash: securityHash(content) })
    }
    for (const text of outputs) {
      for (const canary of [
        SECURITY_RAW,
        f.evidence.source.id,
        f.evidence.evidence.id,
        ORG_ID,
        f.saved.revision.id,
      ])
        expect(text).not.toContain(canary)
    }
    const replay = await callRoute(
      f.sharing.G2,
      f.request(path, 'POST', { acknowledged: true }, key),
      { revisionId: f.saved.revision.id },
    )
    expect(replay).toMatchObject({ status: 201, body: { token: null, url: null } })
    const stored = await f.database.client.query(
      'select response_body from idempotency_keys where key=$1',
      [key],
    )
    expect(JSON.stringify(stored.rows)).not.toContain(issued.token!)
    await securityProof('public-s-and-downloads', {
      publicRelease: shared.release,
      privateRawPositiveHash: securityHash(raw!),
      sDecodedHash: securityHash(outputs[1]!),
      downloads,
      replayTokenStored: false,
    })
  })

  it.each(['contract', 'organization_fx'] as const)(
    'C07 내부 %s 참조는 s 생성·수동 주입 s 읽기에서 모두 거부된다',
    async (kind) => {
      const f = await setup()
      const scenario = {
        ...f.saved.revision.input,
        schemaVersion: 6 as const,
        references: {
          publicReleaseId: f.saved.revision.referenceReleaseId,
          contractReleaseId: kind === 'contract' ? 'synthetic-private-contract' : null,
          contractPolicy:
            kind === 'contract' ? ('contract_required' as const) : ('public_only' as const),
          valuationDate: '2026-10-07',
          exchangeRateRevisionId: null,
          throughputSelections: [],
          ...(kind === 'organization_fx'
            ? {
                exchangeRate: {
                  rate: '1400',
                  asOf: '2026-10-07',
                  provider: 'organization' as const,
                },
              }
            : {}),
        },
      }
      const state = { version: 1 as const, scenario }
      const codec = new UrlShareStateCodec()
      const expected =
        kind === 'contract'
          ? 'SHARE_STATE_CONTRACT_BLOCKED'
          : 'SHARE_STATE_PRIVATE_REFERENCE_BLOCKED'
      await expect(codec.encodePublic(state)).rejects.toMatchObject({ code: expected })
      await expect(
        codec.decodePublic(Buffer.from(JSON.stringify(state)).toString('base64url')),
      ).rejects.toMatchObject({ code: expected })
      await securityProof('s-' + kind, {
        encoded: false,
        decoded: false,
        errorCode: expected,
        referenceMode: 'typed synthetic negative input; no real contract',
      })
    },
  )

  it('C07 폐기·잘못된·없는 공개 토큰의 조회와 JSON/CSV 첨부 오류는 존재 여부를 드러내지 않는다', async () => {
    const f = await setup()
    const issue = await callRoute(
      f.sharing.G2,
      f.request('/api/scenario-revisions/' + f.saved.revision.id + '/public-links', 'POST', {
        acknowledged: true,
      }),
      { revisionId: f.saved.revision.id },
    )
    expect(issue.status).toBe(201)
    const issued = issue.body as IssuedPublicLinkDto
    const revoked = await callRoute(
      f.sharing.G3,
      f.request('/api/public-links/' + issued.link.id + '/revoke', 'POST', {}),
      { linkId: issued.link.id },
    )
    expect(revoked.status).toBe(200)
    const matrix = []
    for (const suffix of ['', '/export?format=json', '/export?format=csv']) {
      const bodies = []
      for (const token of [issued.token!, 'X'.repeat(43), 'invalid']) {
        const response = await f.sharing[suffix ? 'G6' : 'G5'](publicRequest(token, suffix), {
          params: Promise.resolve({}),
        })
        expect(response.status).toBe(404)
        expect(response.headers.get('Cache-Control')).toBe('no-store')
        expect(response.headers.get('Content-Disposition')).toBeNull()
        const body = withoutRequestId(await response.json())
        expect(JSON.stringify(body)).not.toContain(SECURITY_RAW)
        bodies.push(body)
      }
      expect(bodies[0]).toEqual(bodies[1])
      expect(bodies[1]).toEqual(bodies[2])
      matrix.push({ suffix, uniform: bodies[0] })
    }
    await securityProof('public-revoked-nonexistence', matrix)
  })

  it('EE-DATA-09 보호 고정 근거는 다른 org/mode·익명·회수 역할과 존재하지 않는 ID를 대사한다', async () => {
    const f = await setup()
    const ref = f.evidence.refs[0]!
    const query =
      '?dataMode=demo&evidenceScope=organization&applicabilityScope=organization&dataType=telemetry&applicabilityRevisionId=' +
      ref.applicabilityRevisionId +
      '&targetRevisionId=' +
      f.services[0]!.revision.id
    const send = (organizationId = ORG_ID, revisionId = ref.revisionId, search = query) =>
      callRoute(
        f.evidenceRoutes.evidenceReadFixed,
        f.request(
          '/api/organizations/' + organizationId + '/enterprise/evidence/' + revisionId + search,
        ),
        { organizationId, evidenceRevisionId: revisionId },
      )
    const positive = await send()
    expect(positive.status, JSON.stringify(positive.body)).toBe(200)
    expect(positive.headers.get('Cache-Control')).toBe('private, no-store')
    const foreign = await send(SECOND_ORG_ID)
    const missing = await send(SECOND_ORG_ID, randomUUID())
    expect(foreign.status).toBe(404)
    expect(missing.status).toBe(404)
    expect(withoutRequestId(foreign.body)).toEqual(withoutRequestId(missing.body))
    const wrongMode = await send(
      ORG_ID,
      ref.revisionId,
      query.replace('dataMode=demo', 'dataMode=customer'),
    )
    expect(wrongMode.status).toBe(404)
    await f.role('editor')
    const role = await send()
    expect(role.status).toBe(403)
    f.setActor({ kind: 'anonymous' })
    const anonymous = await send()
    expect(anonymous.status).toBe(401)
    for (const response of [foreign, missing, wrongMode, role, anonymous]) {
      const text = JSON.stringify(response.body)
      for (const canary of [
        SECURITY_RAW,
        ref.revisionId,
        f.evidence.source.id,
        f.services[0]!.revision.id,
      ])
        expect(text).not.toContain(canary)
    }
    await securityProof('fixed-evidence-isolation', {
      positive: positive.status,
      foreign: foreign.status,
      missing: missing.status,
      wrongMode: wrongMode.status,
      role: role.status,
      anonymous: anonymous.status,
    })
  })

  it('EE-DATA-09 원문 adapter의 org/mode 격리와 권리 회수는 보관 바이트·과거 개정 해시를 재작성하지 않는다', async () => {
    const f = await setup()
    const captureId = f.evidence.evidence.captureRevisionId
    const before = await f.unitOfWork.readSnapshot((tx) =>
      tx.evidence.getCapture(f.evidence.context, captureId),
    )
    expect(before).not.toBeNull()
    for (const context of [
      { ...f.evidence.context, organizationId: SECOND_ORG_ID },
      { ...f.evidence.context, dataMode: 'customer' as const },
      { scope: 'public' as const },
    ])
      expect(
        await f.unitOfWork.readSnapshot((tx) =>
          tx.evidence.readCaptureBytes(context, captureId, f.context.now.toISOString()),
        ),
      ).toBeNull()
    await new ReviewEnterpriseSourceRights({
      uow: f.unitOfWork,
      ids: f.deps.ids,
      clock: { now: () => f.context.now.toISOString() },
      hasher: f.deps.hasher,
    }).execute(
      await f.deps.currentActor.current(),
      f.evidence.context,
      f.evidence.source.id,
      {
        ...f.evidence.rights,
        permissions: { ...f.evidence.rights.permissions, read: 'denied' },
      },
      { revisionId: f.evidence.rights.id, generation: 1 },
    )
    await expect(
      f.unitOfWork.readSnapshot((tx) =>
        tx.evidence.readCaptureBytes(f.evidence.context, captureId, f.context.now.toISOString()),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    const after = await f.unitOfWork.readSnapshot((tx) =>
      tx.evidence.getCapture(f.evidence.context, captureId),
    )
    expect(after).toEqual(before)
    await securityProof('raw-adapter-isolation', {
      immutableCaptureHash: before!.payloadHash,
      rawHash: securityHash(SECURITY_RAW),
      foreignAndPublicBytes: null,
      currentRead: 'denied',
      boundary: 'repository actual; raw HTTP attachment route unavailable',
    })
  })

  it('C04/EE-DATA-09 실제 다른 조직 프로젝트로 수입한 것과 없는 프로젝트는 같은 404이며 입력·run·감사가 없다', async () => {
    const f = await setup()
    // 사용자 스냅숏의 조직 권한을 명시하여 실제 외부 조직 프로젝트를 생성한다.
    f.setActor({
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: null,
      memberships: [
        { organizationId: ORG_ID, roles: ['admin'] },
        { organizationId: SECOND_ORG_ID, roles: ['admin'] },
      ],
      platformRoles: [],
    })
    const foreignProject = await f.call('D2', '/api/projects', {}, 'POST', {
      organizationId: SECOND_ORG_ID,
      name: '조직 B 합성 수입 대상',
      defaultCurrency: 'USD',
    })
    expect(foreignProject.status).toBe(201)
    const foreignId = (foreignProject.body as ProjectDto).id
    const positiveBody = {
      items: [
        {
          clientId: 'positive',
          name: '명시적 계획 수입',
          scenario: {
            ...HTTP_INPUT,
            periods: HTTP_INPUT.periods.map((p, i) => (i === 0 ? { ...p, employees: '102' } : p)),
          },
        },
      ],
    }
    const positive = await callRoute(
      f.imports,
      f.request('/api/projects/' + f.project.id + '/imports', 'POST', positiveBody),
      { projectId: f.project.id },
    )
    expect(positive).toMatchObject({ status: 200, body: { created: 1 } })
    await f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [SECOND_ORG_ID, USER_ID],
    )
    const before = await f.businessCounts()
    const denied = []
    for (const id of [foreignId, randomUUID()]) {
      const response = await callRoute(
        f.imports,
        f.request('/api/projects/' + id + '/imports', 'POST', positiveBody),
        { projectId: id },
      )
      expect(response.status).toBe(404)
      expect(JSON.stringify(response.body)).not.toContain(foreignId)
      denied.push(withoutRequestId(response.body))
    }
    expect(denied[0]).toEqual(denied[1])
    expect(await f.businessCounts()).toEqual(before)
    await securityProof('scenario-import-foreign-project', {
      positive: positive.status,
      positiveCreated: 1,
      rejected: denied,
      businessUnchanged: before,
    })
  })

  it('C04/EE-DATA-09 동일 이름·템플릿의 다른 프로젝트 매핑 UUID와 다른 org·mode 근거를 확정하지 않는다', async () => {
    const f = await setup()
    const fields = await f.registrationFields()
    const registered = await callRoute(
      f.mapping.register,
      f.request(base + '/project-workloads', 'POST', { dataMode: 'demo', fields }),
      { organizationId: ORG_ID },
    )
    expect(registered.status).toBe(201)
    const registration = registered.body as WorkloadRegistration
    const bindingFields = f.bindingFields(registration)
    const secondProject = await f.newProject()
    const secondScenario = await f.scenario(secondProject.id)
    const source = await f.unitOfWork.readSnapshot((tx) =>
      tx.workloadMappings.readScenarioSource(f.scope, {
        projectId: secondProject.id,
        scenarioRevisionId: secondScenario.revision.id,
      }),
    )
    expect(source!.templateWorkloadIds[0]).toBe(fields.templateWorkloadId)
    expect(source!.registeredWorkloads).toEqual([])
    const before = await f.businessCounts()
    const foreignRegister = await callRoute(
      f.mapping.register,
      f.request(base + '/project-workloads', 'POST', {
        dataMode: 'demo',
        fields: {
          ...fields,
          projectId: secondProject.id,
          scenarioRevisionId: secondScenario.revision.id,
          expectedScenarioHeadRevisionId: source!.scenarioHeadRevisionId,
          expectedInputHash: source!.inputHash,
          projectWorkloadId: registration.projectWorkloadId,
        },
      }),
      { organizationId: ORG_ID },
    )
    expect(foreignRegister.status).toBe(404)
    const statuses = []
    for (const evidence of [
      [{ ...f.evidence.refs[0]!, organizationId: SECOND_ORG_ID }],
      [{ ...f.evidence.refs[0]!, dataMode: 'customer' }],
      [
        {
          scope: 'public',
          dataType: 'telemetry',
          revisionId: f.evidence.refs[0]!.revisionId,
          applicabilityRevisionId: f.evidence.refs[0]!.applicabilityRevisionId,
        },
      ],
    ]) {
      const response = await callRoute(
        f.mapping.createBinding,
        f.request(base + '/workload-bindings', 'POST', {
          dataMode: 'demo',
          fields: { ...bindingFields, evidence },
        }),
        { organizationId: ORG_ID },
      )
      expect([404, 422], JSON.stringify(response.body)).toContain(response.status)
      expect(JSON.stringify(response.body)).not.toContain(SECURITY_RAW)
      statuses.push(response.status)
    }
    expect(await f.businessCounts()).toEqual(before)
    const created = await callRoute(
      f.mapping.createBinding,
      f.request(base + '/workload-bindings', 'POST', { dataMode: 'demo', fields: bindingFields }),
      { organizationId: ORG_ID },
    )
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const binding = created.body as WorkloadBindingView
    const read = await callRoute(
      f.mapping.readBinding,
      f.request(
        base +
          '/workload-bindings/' +
          binding.binding.id +
          '?dataMode=demo&revisionId=' +
          binding.revision.id,
      ),
      { organizationId: ORG_ID, recordId: binding.binding.id },
    )
    expect(read).toMatchObject({ status: 200, body: { revision: binding.revision } })
    await securityProof('mapping-project-and-evidence-isolation', {
      registeredIdentityDistinctFromTemplate:
        registration.projectWorkloadId !== registration.templateWorkloadId,
      secondProjectImplicitBinding: false,
      crossProject: foreignRegister.status,
      evidenceStatuses: statuses,
      businessUnchanged: before,
      fixedReadRevision: binding.revision.id,
    })
  })
  it('C04/EE-SYS-03 실제 조직 복합 FK는 다른 org 업무 target과 미지원 target type을 거부한다', async () => {
    const f = await setup()
    const foreign = await f.serviceCommands.create(f.context, {
      scope: { ...f.scope, organizationId: SECOND_ORG_ID },
      fields: f.serviceFields,
    })
    const ref = f.evidence.refs[0]!
    const original = await f.database.client.query<{ row: Record<string, unknown> }>(
      'select to_jsonb(t) as row from enterprise_applicability_revisions t where id=$1 and scope_key=$2',
      [ref.applicabilityRevisionId, 'org:' + ORG_ID + ':demo'],
    )
    const row = original.rows[0]!.row
    const before = await f.businessCounts()
    const rejected = []
    for (const kind of ['foreign_service', 'wrong_type']) {
      const id = randomUUID(),
        entityId = randomUUID()
      const payload = structuredClone(row.payload) as Record<string, unknown> & {
        target: Record<string, unknown>
      }
      payload.id = id
      payload.entityId = entityId
      payload.target =
        kind === 'foreign_service'
          ? {
              type: 'business_service',
              entityId: foreign.service.id,
              revisionId: foreign.revision.id,
            }
          : { ...payload.target, type: 'provider_offering' }
      payload.payloadHash = enterpriseEvidenceRevisionHash(payload as never)
      const candidate = {
        ...row,
        id,
        entity_id: entityId,
        payload,
        payload_hash: payload.payloadHash,
        target_type: payload.target.type,
        target_entity_id: payload.target.entityId,
        target_revision_id: payload.target.revisionId,
        service_entity_id: payload.target.entityId,
        service_revision_id: payload.target.revisionId,
      }
      const expectedCode = kind === 'foreign_service' ? '23503' : '23514'
      const writable = await f.database.client.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_name='enterprise_applicability_revisions' and is_generated='NEVER'",
      )
      const values = Object.entries(candidate).filter(([key]) =>
        writable.rows.some((column) => column.column_name === key),
      )
      const columns = values.map(([key]) => key)
      expect(columns.every((key) => /^[a-z_]+$/.test(key))).toBe(true)
      await expect(
        f.database.client.query(
          'insert into enterprise_applicability_revisions (' +
            columns.join(',') +
            ') values (' +
            values.map((_, index) => '$' + (index + 1)).join(',') +
            ')',
          values.map(([, value]) => value),
        ),
      ).rejects.toMatchObject({ code: expectedCode })
      rejected.push({ kind, expectedSqlState: expectedCode })
    }
    expect(await f.businessCounts()).toEqual(before)
    expect(
      (
        await f.database.client.query(
          'select count(*)::int as count from enterprise_applicability_revisions',
        )
      ).rows[0],
    ).toEqual({ count: 2 })
    await securityProof('actual-composite-target-constraints', {
      positive: 'canonical existing exact applicability persisted for 2 services',
      rejected,
      businessUnchanged: before,
      native: 'PGlite PostgreSQL constraints; no native concurrent race claim',
    })
  })
  it('C07/EE-DATA-09 실제 catalog 원문 첨부는 관리자의 bytes 양성대조와 타조직·없는ID·editor·익명 비노출을 유지한다', async () => {
    const f = await setup()
    const text = SECURITY_RAW + '\nprivate-derived-cost,913725\n'
    const own = await seedEvidence(f.database.client, 'org:' + ORG_ID, text)
    const foreign = await seedEvidence(f.database.client, 'org:' + SECOND_ORG_ID, text)
    const raw = rawCatalogRoute({ ...f, project: f.newProject, deps: f.projectDeps })
    const positive = await raw('P18', '/api/catalog/evidence/' + own.evidenceId + '/file', {
      evidenceId: own.evidenceId,
    })
    expect(positive.status).toBe(200)
    expect(positive.headers.get('Content-Disposition')).toContain('attachment; filename=')
    expect(positive.headers.get('Cache-Control')).toBe('no-store')
    expect(positive.headers.get('X-Content-Type-Options')).toBe('nosniff')
    const bytes = new Uint8Array(await positive.arrayBuffer())
    expect(new TextDecoder().decode(bytes)).toBe(text)
    await f.role('editor')
    const before = await f.businessCounts()
    const denied = []
    for (const id of [foreign.evidenceId, randomUUID()]) {
      const response = await raw('P18', '/api/catalog/evidence/' + id + '/file', { evidenceId: id })
      expect(response.status).toBe(404)
      expect(response.headers.get('Cache-Control')).toBe('no-store')
      expect(response.headers.get('Content-Disposition')).toBeNull()
      const body = withoutRequestId(await response.json())
      expect(JSON.stringify(body)).not.toContain('913725')
      expect(JSON.stringify(body)).not.toContain(SECURITY_RAW)
      denied.push(body)
    }
    expect(denied[0]).toEqual(denied[1])
    const editor = await raw('P18', '/api/catalog/evidence/' + own.evidenceId + '/file', {
      evidenceId: own.evidenceId,
    })
    expect(editor.status).toBe(403)
    expect(await editor.text()).not.toContain('913725')
    f.setActor({ kind: 'anonymous' })
    const anonymous = await raw('P18', '/api/catalog/evidence/' + own.evidenceId + '/file', {
      evidenceId: own.evidenceId,
    })
    expect(anonymous.status).toBe(401)
    expect(await anonymous.text()).not.toContain('913725')
    const summaries = []
    for (const id of [own.evidenceId, randomUUID()]) {
      const response = await raw('P17', '/api/catalog/evidence/' + id + '/summary', {
        evidenceId: id,
      })
      expect(response.status).toBe(404)
      summaries.push(withoutRequestId(await response.json()))
    }
    expect(summaries[0]).toEqual(summaries[1])
    expect(await f.businessCounts()).toEqual(before)
    await securityProof('catalog-raw-attachment-isolation', {
      positiveBytes: bytes.byteLength,
      positiveHash: securityHash(bytes),
      foreignAndMissing: denied,
      editor: 403,
      anonymousFile: 401,
      anonymousSummary: summaries,
      downloadedAudit: 'catalog_evidence.downloaded; one authorized access only',
      businessUnchanged: before,
      actorBoundary: 'synthetic currentActor refreshed per role; production Clerk unproved',
      e02Boundary: 'legacy source_evidence P18 actual; E02 native captures have no raw HTTP mount',
    })
  })
})
