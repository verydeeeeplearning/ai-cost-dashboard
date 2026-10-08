import { createHash, randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrateNodePostgres } from '@/infrastructure/db/migrate'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { DrizzleEnterpriseReviewExportUnitOfWork } from '@/infrastructure/db/enterprise-review-export-unit-of-work'
import { ChromiumEnterpriseReviewPdfRenderer } from '@/infrastructure/enterprise/enterprise-review-pdf'
import { HmacEnterpriseReviewCursor } from '@/infrastructure/enterprise/enterprise-review-cursor'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createUiExportFixture, crossContext, crossScope } from './enterprise-ui-export-fixture'
import { seedUiExportPortfolio } from './enterprise-ui-export-portfolio'
import { evidenceIdentity, fixedEvidenceRevision } from './enterprise-evidence'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import { ORG_ID, USER_ID } from './platform-db'

/** 이 시험 전용 localhost DB만 사용한다. 환경 connectionString은 읽지 않는다. */
export async function createEvidenceAcceptancePg() {
  if (process.env.ENTERPRISE_EVIDENCE_NATIVE_PG !== '1')
    throw new Error('전용 PostgreSQL 시험은 명시적 opt-in이 필요합니다.')
  const options = {
    host: '127.0.0.1',
    port: 5549,
    database: 'acdb_integration',
    user: 'postgres',
    password: '',
    ssl: false,
    max: 1,
    connectionTimeoutMillis: 5000,
    application_name: 'enterprise-evidence-acceptance',
  } as const
  const a = new Pool(options),
    b = new Pool(options)
  const db = drizzle(a),
    dbB = drizzle(b)
  const fixture = await createUiExportFixture()
  try {
    const infoA = (
      await a.query(
        "select pg_backend_pid() pid, version() version, current_database() database, current_setting('server_version') server_version",
      )
    ).rows[0]
    const infoB = (await b.query('select pg_backend_pid() pid, current_database() database'))
      .rows[0]
    if (
      infoA.pid === infoB.pid ||
      infoA.database !== 'acdb_integration' ||
      infoB.database !== 'acdb_integration'
    )
      throw new Error('독립 연결 또는 전용 DB 확인 실패')
    await migrateNodePostgres(db)
    // 합성 identity만 저장하며 운영 계정이나 고객 연결은 사용하지 않는다.
    await a.query(
      "insert into users(id,clerk_user_id,email,display_name) values($1,'acceptance-native-pg','native-pg@example.invalid','합성 PG 관리자') on conflict(id) do nothing",
      [USER_ID],
    )
    await a.query(
      "insert into organizations(id,name,kind,created_by) values($1,'합성 native PG 시험','team',$2) on conflict(id) do nothing",
      [ORG_ID, USER_ID],
    )
    await a.query(
      "insert into memberships(organization_id,user_id,roles,status) values($1,$2,array['admin']::text[],'active') on conflict(organization_id,user_id) do nothing",
      [ORG_ID, USER_ID],
    )
    await a.query(
      'insert into organization_usage(organization_id,revision_count,stored_bytes) values($1,0,0) on conflict(organization_id) do nothing',
      [ORG_ID],
    )
    const uow = new DrizzleEnterpriseUnitOfWork(db),
      uowB = new DrizzleEnterpriseUnitOfWork(dbB)
    const evidenceContext = fixture.source.context
    const canonical = await new DrizzleEnterpriseUnitOfWork(fixture.database.db).readSnapshot(
      async (tx) => {
        const control = await tx.evidence.getSourceControl(evidenceContext, fixture.source.id)
        if (!control?.currentRightsRevisionId || !control.currentStateRevisionId)
          throw new Error('fixture control 없음')
        const rights = await tx.evidence.getRightsRevision(
          evidenceContext,
          control.currentRightsRevisionId,
        )
        const state = await tx.evidence.getSourceState(
          evidenceContext,
          control.currentStateRevisionId,
        )
        const capture = await tx.evidence.getCapture(
          evidenceContext,
          fixture.evidence.captureRevisionId,
        )
        const bytes = await tx.evidence.readCaptureBytes(
          evidenceContext,
          fixture.evidence.captureRevisionId,
          crossContext.now.toISOString(),
        )
        if (!rights || !state || !capture || !bytes) throw new Error('canonical fixture 없음')
        return { rights, state, capture, bytes }
      },
    )
    // 재실행은 시험 소유 자료를 삭제하지 않고 새 identity와 canonical hash를 만든다.
    const replacements = new Map<string, string>()
    for (const revision of [
      fixture.service,
      fixture.definition,
      fixture.source,
      fixture.evidence,
      canonical.rights,
      canonical.state,
      canonical.capture,
    ]) {
      replacements.set(revision.id, randomUUID())
      replacements.set(revision.entityId, randomUUID())
    }
    function remap<T>(value: T): T {
      return JSON.parse(JSON.stringify(value), (_key, item) =>
        typeof item === 'string' ? (replacements.get(item) ?? item) : item,
      ) as T
    }
    const serviceInput = remap(fixture.service)
    fixture.service = {
      ...serviceInput,
      payloadHash: computeBusinessServiceRevisionHash(serviceInput),
    }
    const definitionInput = remap(fixture.definition)
    fixture.definition = {
      ...definitionInput,
      payloadHash: enterpriseMeasurementRevisionHash(definitionInput),
    }
    fixture.source = fixedEvidenceRevision(remap(fixture.source))
    fixture.evidence = fixedEvidenceRevision(remap(fixture.evidence))
    fixture.applicability = fixedEvidenceRevision(remap(fixture.applicability))
    canonical.rights = fixedEvidenceRevision(remap(canonical.rights))
    canonical.state = fixedEvidenceRevision(remap(canonical.state))
    canonical.capture = fixedEvidenceRevision(remap(canonical.capture))
    await uow.writeSnapshot(async (tx) => {
      await tx.services.insert({
        ...crossScope,
        id: fixture.service.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: fixture.service.createdAt,
        updatedAt: fixture.service.createdAt,
        createdBy: USER_ID,
        archivedAt: null,
      })
      if (
        !(await tx.services.saveRevision(crossScope, {
          serviceId: fixture.service.entityId,
          revision: fixture.service,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('service seed 충돌')
      await tx.measurements.insertOutcomeDefinition(fixture.definition)
      await tx.evidence.insertSource({ ...remap(evidenceIdentity), context: evidenceContext })
      if (
        !(await tx.evidence.saveSourceRevision(evidenceContext, {
          revision: fixture.source,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('source seed 충돌')
      if (
        !(await tx.evidence.saveRightsRevision(evidenceContext, {
          revision: canonical.rights,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('rights seed 충돌')
      if (
        !(await tx.evidence.saveSourceState(evidenceContext, {
          revision: canonical.state,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }))
      )
        throw new Error('state seed 충돌')
      await tx.evidence.insertCapture(canonical.capture, canonical.bytes)
      await tx.evidence.insertEvidence(fixture.evidence)
      await tx.evidence.insertApplicability(fixture.applicability)
    })
    const parsed = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@127.0.0.1:5549/acdb_integration?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!parsed.ok) throw new Error('합성 config 실패')
    const deps = {
      ...fixture.dependencies,
      unitOfWork: uow,
      config: parsed.config,
      requestId: randomUUID,
      now: () => 0,
      requestNow: () => crossContext.now,
      currentActor: { current: async () => crossContext.actor },
      log: () => {},
      currentAccess: new DrizzleEnterpriseCurrentAccessReader(db),
      capabilities: enterpriseCapabilities({
        services: true,
        decisions: true,
        decision_evaluations: true,
        portfolios: true,
      }),
      idempotency: {
        unitOfWork: uow,
        store: new DrizzleIdempotencyStore(db),
        hasher: fixture.dependencies.hasher,
      },
    }
    // 기존 seed helper의 PGlite 전용 fixture 타입만 좁혀 연결한다. 실제 모든 PF-Q4 질의는 native db로 간다.
    const nativeFixture = {
      ...fixture,
      database: { db, client: a, close: async () => {} },
    } as unknown as typeof fixture
    const portfolio = await seedUiExportPortfolio(nativeFixture, deps)
    const exportUow = new DrizzleEnterpriseReviewExportUnitOfWork(db)
    const exportDeps = {
      ...deps,
      unitOfWork: exportUow,
      idempotency: { ...deps.idempotency, unitOfWork: exportUow },
      cursorSigner: new HmacEnterpriseReviewCursor(new Uint8Array(32).fill(101)),
      authorizationNow: () => crossContext.now,
      exportWriterEnabled: true,
      ids: { next: randomUUID },
      pdfRenderer: new ChromiumEnterpriseReviewPdfRenderer(),
      artifactHasher: {
        sha256Bytes: async (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex'),
      },
    }
    let rights = canonical.rights
    async function reportPermission(permission: 'allowed' | 'denied') {
      const next = fixedEvidenceRevision({
        ...rights,
        id: randomUUID(),
        parentRevisionId: rights.id,
        revisionNo: rights.revisionNo + 1,
        permissions: { ...rights.permissions, internal_report: permission },
      })
      if (
        !(await uowB.writeSnapshot((tx) =>
          tx.evidence.saveRightsRevision(evidenceContext, {
            revision: next,
            expectedRevisionId: rights.id,
            expectedGeneration: rights.revisionNo,
          }),
        ))
      )
        throw new Error('B rights 변경 충돌')
      rights = next
      return next
    }
    return {
      a,
      b,
      db,
      dbB,
      uow,
      uowB,
      portfolio,
      exportDeps,
      exportUow,
      evidenceContext,
      source: fixture.source,
      infoA,
      infoB,
      reportPermission,
      close: async () => {
        await fixture.close()
        await a.end()
        await b.end()
      },
    }
  } catch (error) {
    await fixture.close()
    await a.end()
    await b.end()
    throw error
  }
}
