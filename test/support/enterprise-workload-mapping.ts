import { recordWorkloadMappingAudit } from '@/application/enterprise/use-cases/workload-mappings'
import { readFile } from 'node:fs/promises'
import { sql } from 'drizzle-orm'
import type {
  WorkloadMappingUnitOfWork,
  WorkloadMappingReadPorts,
  WorkloadMappingTransactionalPorts,
} from '@/application/enterprise/ports/workload-mapping-unit-of-work'
import {
  createEnterpriseReadPorts,
  createEnterpriseTransactionalPorts,
} from '@/infrastructure/db/enterprise-unit-of-work'
import { DrizzleWorkloadMappingRepository } from '@/infrastructure/db/repositories/workload-mapping-repository'
import { DrizzleWorkloadSplitPolicyRepository } from '@/infrastructure/db/repositories/workload-split-policy-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createProjectHttpFixture } from './project-http'
import { ORG_ID } from './platform-db'
import { mappingPeriod as period } from './workload-mapping-fixtures'
/** Production 공통 UoW 소유자의 연결 전 owning leaf 합성 조립. 모든 포트는 동일 tx다. */
export function mappingUnitOfWork(
  database: PlatformDatabase,
  now: () => string,
): WorkloadMappingUnitOfWork {
  const writeSnapshot = <T>(work: (tx: WorkloadMappingTransactionalPorts) => Promise<T>) =>
    database.transaction(async (transaction) => {
      const db = transaction as unknown as PlatformDatabase
      await db.execute(sql`set transaction isolation level repeatable read read write`)
      const common = createEnterpriseTransactionalPorts(db)
      return work({
        ...common,
        workloadMappings: new DrizzleWorkloadMappingRepository(db, true, common, now),
        splitPolicies: new DrizzleWorkloadSplitPolicyRepository(db, true, common.services),
      })
    })
  return {
    writeSnapshot,
    run: writeSnapshot,
    readSnapshot: <T>(work: (tx: WorkloadMappingReadPorts) => Promise<T>) =>
      database.transaction(async (transaction) => {
        const db = transaction as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read only`)
        const common = createEnterpriseReadPorts(db),
          m = new DrizzleWorkloadMappingRepository(db, false, common, now),
          p = new DrizzleWorkloadSplitPolicyRepository(db, false, common.services)
        return work({
          ...common,
          workloadMappings: {
            readScenarioSource: m.readScenarioSource.bind(m),
            getRegistration: m.getRegistration.bind(m),
            getBinding: m.getBinding.bind(m),
            validateEvidence: m.validateEvidence.bind(m),
          },
          splitPolicies: {
            getById: p.getById.bind(p),
            getRevision: p.getRevision.bind(p),
            listRevisions: p.listRevisions.bind(p),
          },
        })
      }),
  }
}
export async function createWorkloadMappingFixture(
  onQuery?: (query: string) => void,
  dataMode: 'demo' | 'customer' = 'demo',
) {
  const f = await createProjectHttpFixture(onQuery),
    now = new Date('2026-10-07T00:00:00.000Z')
  const presence = await f.database.client.query<{ name: string | null }>(
    "select to_regclass('workload_split_policies') as name",
  )
  if (!presence.rows[0]?.name)
    await f.database.client.exec(
      await readFile(
        'docs/operations/enterprise-ai-economics/workload-mapping/workload-mapping-schema.sql',
        'utf8',
      ),
    )
  const unitOfWork = mappingUnitOfWork(f.database.db, () => now.toISOString()),
    scope = { organizationId: ORG_ID, dataMode },
    context = { actor: await f.deps.currentActor.current(), requestId: 'mapping-fixture', now }
  const serviceCommands = new BusinessServices({
    ...f.deps,
    unitOfWork,
    capabilities: enterpriseCapabilities({ services: true }),
  })
  const fields = {
    name: '합성 분할 업무',
    purpose: '매핑 보존 검증',
    ownerRole: 'operator',
    consumerScope: '합성 문의',
    organizationalUnitId: null,
    effectivePeriod: period,
  }
  const services = await Promise.all([
    serviceCommands.create(context, { scope, fields }),
    serviceCommands.create(context, { scope, fields: { ...fields, name: '합성 두 번째 업무' } }),
  ])
  const project = await f.project(),
    saved = await f.scenario(project.id)
  return {
    ...f,
    newProject: f.project,
    serviceCommands,
    serviceFields: fields,
    projectDeps: f.deps,
    unitOfWork,
    scope,
    context,
    services,
    project,
    saved,
    deps: {
      ...f.deps,
      requestNow: () => now,
      unitOfWork,
      idempotency: { ...f.deps.idempotency, unitOfWork },
      capabilities: enterpriseCapabilities({ workload_mappings: true }),
      audit: recordWorkloadMappingAudit,
    },
  }
}
