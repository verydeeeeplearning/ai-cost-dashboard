import { readFile } from 'node:fs/promises'
import { sql } from 'drizzle-orm'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import type {
  OperatingUnitOfWork,
  OperatingAuditRecorder,
  OperatingReadPorts,
  OperatingTransactionalPorts,
} from '@/application/enterprise/ports/operating-unit-of-work'
import type {
  OperatingSourcePorts,
  OperatingExecutionReader,
} from '@/application/enterprise/ports/operating-repository'
import {
  createEnterpriseReadPorts,
  createEnterpriseTransactionalPorts,
  DrizzleEnterpriseUnitOfWork,
} from '@/infrastructure/db/enterprise-unit-of-work'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { DrizzleEnterpriseOperatingRepository } from '@/infrastructure/db/repositories/enterprise-operating-repository'
import { createProjectHttpFixture } from './project-http'
import { operatingPeriod, operatingRecordFixture } from './enterprise-operations-fixtures'
import { ORG_ID } from './platform-db'
/** 시험 전용 합성 조립. 공통 production UoW를 수정하지 않는다. 모든 포트는 동일 tx 객체를 받는다. */
export async function createOperatingFixture(
  input: {
    onQuery?: (query: string) => void
    sources?: (base: OperatingSourcePorts) => OperatingSourcePorts
    executions?: OperatingExecutionReader
    auditFails?: boolean
  } = {},
) {
  const f = await createProjectHttpFixture(input.onQuery),
    now = new Date('2026-10-07T00:00:00.000Z')
  const presence = await f.database.client.query<{ name: string | null }>(
    "select to_regclass('enterprise_operating_records') as name",
  )
  if (!presence.rows[0]?.name)
    await f.database.client.exec(
      await readFile(
        'docs/operations/enterprise-ai-economics/operations/operations-schema.sql',
        'utf8',
      ),
    )
  await f.database.client.exec(
    'create table operations_audit_fixture (revision_id uuid primary key references enterprise_operating_revisions(id), actor_id uuid not null, change jsonb not null)',
  )
  const scope = { organizationId: ORG_ID, dataMode: 'demo' as const },
    context = { actor: await f.deps.currentActor.current(), requestId: 'operations-fixture', now }
  const service = await new BusinessServices({
    ...f.deps,
    unitOfWork: new DrizzleEnterpriseUnitOfWork(f.database.db),
    capabilities: enterpriseCapabilities({ services: true }),
  }).create(context, {
    scope,
    fields: {
      name: '합성 운영 업무',
      purpose: '운영공수 저장 검증',
      ownerRole: 'operator',
      consumerScope: '합성 문의',
      organizationalUnitId: null,
      effectivePeriod: operatingPeriod,
    },
  })
  const sources = (base: OperatingSourcePorts) => input.sources?.(base) ?? base
  const unitOfWork: OperatingUnitOfWork = {
    readSnapshot: (work) =>
      f.database.db.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read only`)
        const common = createEnterpriseReadPorts(db),
          repo = new DrizzleEnterpriseOperatingRepository(
            db,
            false,
            sources(common),
            () => now.toISOString(),
            input.executions,
          )
        const ports: OperatingReadPorts = {
          ...common,
          operations: {
            getById: repo.getById.bind(repo),
            getRevision: repo.getRevision.bind(repo),
            list: repo.list.bind(repo),
            listRevisions: repo.listRevisions.bind(repo),
            validateSources: repo.validateSources.bind(repo),
          },
        }
        return work(ports)
      }),
    writeSnapshot: (work) =>
      f.database.db.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read write`)
        const common = createEnterpriseTransactionalPorts(db),
          repo = new DrizzleEnterpriseOperatingRepository(
            db,
            true,
            sources(common),
            () => now.toISOString(),
            input.executions,
          )
        const ports: OperatingTransactionalPorts = { ...common, operations: repo }
        const audit: OperatingAuditRecorder = async (ctx, change) => {
          if (input.auditFails) throw new Error('합성 감사 실패')
          if (ctx.actor.kind !== 'user') throw new Error('사용자 감사가 필요합니다.')
          await db.execute(
            sql`insert into operations_audit_fixture(revision_id,actor_id,change) values (${change.afterRevisionId},${ctx.actor.userId},${JSON.stringify(change)}::jsonb)`,
          )
        }
        audits.set(ports, audit)
        return work(ports)
      }),
    run: (work) => unitOfWork.writeSnapshot(work),
  }
  const audits = new WeakMap<OperatingTransactionalPorts, OperatingAuditRecorder>()
  const audit: OperatingAuditRecorder = (ctx, change, tx) => {
    const recorder = audits.get(tx)
    if (!recorder) throw new Error('감사는 같은 transaction이 필요합니다.')
    return recorder(ctx, change, tx)
  }
  const record = operatingRecordFixture(),
    { scope: unusedModelScope, ...model } = record.model,
    { scope: unusedAssistedScope, ...assisted } = record.assisted
  void unusedModelScope
  void unusedAssistedScope
  const fields = {
    name: record.name,
    serviceId: service.service.id,
    serviceRevisionId: service.revision.id,
    model,
    assisted,
    laborDatasetRevisionId: null,
    pricing: null,
    evidenceRefs: [],
  }
  const deps = {
    ...f.deps,
    requestNow: () => now,
    unitOfWork,
    idempotency: { ...f.deps.idempotency, unitOfWork },
    writerEnabled: true,
    audit,
  }
  return {
    ...f,
    deps,
    unitOfWork,
    scope,
    context,
    service,
    fields,
    record: { ...record, serviceId: service.service.id, serviceRevisionId: service.revision.id },
  }
}
