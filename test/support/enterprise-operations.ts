import { recordOperatingAudit } from '@/application/enterprise/use-cases/enterprise-operations'
import { readFile } from 'node:fs/promises'
import { DrizzleEnterpriseOperatingUnitOfWork } from '@/infrastructure/db/enterprise-operating-unit-of-work'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { BusinessServices } from '@/application/enterprise/use-cases/services'
import type { OperatingAuditRecorder } from '@/application/enterprise/ports/operating-unit-of-work'
import type { OperatingExecutionReader } from '@/application/enterprise/ports/operating-repository'
import { DrizzleEnterpriseUnitOfWork } from '@/infrastructure/db/enterprise-unit-of-work'
import { createProjectHttpFixture } from './project-http'
import { operatingPeriod, operatingRecordFixture } from './enterprise-operations-fixtures'
import { ORG_ID } from './platform-db'
/** 시험 전용 합성 조립. 공통 production UoW를 수정하지 않는다. 모든 포트는 동일 tx 객체를 받는다. */
export async function createOperatingFixture(
  input: {
    onQuery?: (query: string) => void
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
  const unitOfWork = new DrizzleEnterpriseOperatingUnitOfWork(
    f.database.db,
    () => now.toISOString(),
    input.executions,
  )
  const audit: OperatingAuditRecorder = async (ctx, change, tx) => {
    await recordOperatingAudit(ctx, change, tx)
    if (input.auditFails) throw new Error('합성 감사 실패')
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
    capabilities: enterpriseCapabilities({ operations: true }),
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
