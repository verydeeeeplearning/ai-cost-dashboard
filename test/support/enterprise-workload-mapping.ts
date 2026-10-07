import { recordWorkloadMappingAudit } from '@/application/enterprise/use-cases/workload-mappings'
import { DrizzleWorkloadMappingUnitOfWork } from '@/infrastructure/db/enterprise-workload-mapping-unit-of-work'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { createProjectHttpFixture } from './project-http'
import { ORG_ID } from './platform-db'
import { mappingPeriod as period } from './workload-mapping-fixtures'
/** 운영 UoW의 실제 트랜잭션 경로를 모든 owning 시험에서 사용한다. */
export function mappingUnitOfWork(database: PlatformDatabase, now: () => string) {
  return new DrizzleWorkloadMappingUnitOfWork(database, now)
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
  if (!presence.rows[0]?.name) {
    await f.database.close()
    throw new Error(
      '0034 migration이 적용된 DB가 필요합니다. 독립 fixture DDL은 실행하지 않습니다.',
    )
  }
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
