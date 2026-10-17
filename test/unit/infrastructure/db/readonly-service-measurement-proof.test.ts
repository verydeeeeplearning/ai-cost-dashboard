import { afterEach, expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import { sql, type SQL } from 'drizzle-orm'
import {
  measurementDefinition,
  measurementRequirement,
} from '../../../support/enterprise-measurements'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import { DrizzleEnterpriseMeasurementRepository } from '@/infrastructure/db/repositories/enterprise-measurement-repository'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import {
  businessServiceRevisionSchema,
  computeBusinessServiceRevisionHash,
} from '@/infrastructure/persistence/business-service-schema'
import {
  enterpriseMeasurementRevisionHash,
  outcomeDefinitionRevisionSchema,
  workloadRequirementRevisionSchema,
} from '@/infrastructure/persistence/enterprise-measurement-schema'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'

afterEach(() => vi.restoreAllMocks())
const fixed = <T extends Parameters<typeof enterpriseMeasurementRevisionHash>[0]>(value: T) => ({
  ...value,
  payloadHash: enterpriseMeasurementRevisionHash(value),
})
const row = (value: typeof measurementDefinition | typeof measurementRequirement) => ({
  id: value.id,
  entity_id: value.entityId,
  organization_id: value.organizationId,
  data_mode: value.dataMode,
  service_id: value.serviceId,
  revision_no: value.revisionNo,
  parent_revision_id: value.parentRevisionId,
  schema_version: value.schemaVersion,
  payload_hash: value.payloadHash,
  payload: value,
  created_at: new Date(value.createdAt),
  created_by: value.createdBy,
  status: value.status,
  unit: value.unit,
  population_id: value.populationId,
  period_start: new Date(value.period.start),
  period_end: new Date(value.period.end),
  time_zone: value.period.timeZone,
})
function fixture() {
  const definition = fixed(measurementDefinition),
    requirement = fixed(measurementRequirement)
  const rows = {
    definition: {
      ...row(definition),
      outcome_kind: definition.outcomeKind,
      outcome_unit: definition.outcomeUnit,
    },
    requirement: { ...row(requirement), definition_revision_id: requirement.definitionRevisionId },
  }
  const execute = vi.fn(async (statement: SQL) => ({
    rows: new PgDialect().sqlToQuery(statement).sql.includes('workload_requirement_revisions')
      ? [rows.requirement]
      : [rows.definition],
  }))
  return { rows, definition, requirement, database: { execute } as unknown as PlatformDatabase }
}
it('업무 결과 정의·요구 조건의 같은 원문은 snapshot마다 한 번만 복원합니다', async () => {
  const f = fixture()
  const definitionParse = vi.spyOn(outcomeDefinitionRevisionSchema, 'safeParse')
  const requirementParse = vi.spyOn(workloadRequirementRevisionSchema, 'safeParse')
  for (let run = 0; run < 2; run++) {
    const snapshot = createReadonlyQuerySnapshot(f.database)
    const repo = new DrizzleEnterpriseMeasurementRepository(snapshot.database)
    expect(await repo.getRequirement(f.definition, f.requirement.id)).toEqual(f.requirement)
    expect(await repo.getRequirement(f.definition, f.requirement.id)).toEqual(f.requirement)
    expect(await repo.getOutcomeDefinition(f.definition, f.definition.id)).toEqual(f.definition)
    expect(definitionParse).toHaveBeenCalledTimes(run + 1)
    expect(requirementParse).toHaveBeenCalledTimes(run + 1)
    snapshot.close()
  }
  const write = new DrizzleEnterpriseMeasurementRepository(f.database, true)
  await write.getRequirement(f.definition, f.requirement.id)
  await write.getRequirement(f.definition, f.requirement.id)
  expect(definitionParse).toHaveBeenCalledTimes(4)
  expect(requirementParse).toHaveBeenCalledTimes(4)
})
it('reset 뒤 같은 ID·주장 hash의 손상된 결과 정의를 이전 성공으로 가리지 않습니다', async () => {
  const f = fixture(),
    snapshot = createReadonlyQuerySnapshot(f.database)
  const repo = new DrizzleEnterpriseMeasurementRepository(snapshot.database)
  await repo.getOutcomeDefinition(f.definition, f.definition.id)
  f.rows.definition.payload = { ...f.definition, completionRule: '변조된 완료 기준' }
  await snapshot.database.execute(sql`select set_config('app.scope','changed',true)`)
  await expect(repo.getOutcomeDefinition(f.definition, f.definition.id)).rejects.toMatchObject({
    code: 'INTEGRITY_VIOLATION',
  })
  snapshot.close()
})
it('서비스 고정 개정의 순수 복원도 RO snapshot에서만 공유합니다', async () => {
  const value: BusinessServiceRevision = {
    organizationId: measurementDefinition.organizationId,
    dataMode: measurementDefinition.dataMode,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: measurementDefinition.createdAt,
    createdBy: measurementDefinition.createdBy,
    id: '00000000-0000-4000-8000-000000009901',
    entityId: measurementDefinition.serviceId,
    name: '합성 상담 업무',
    purpose: '합성 시험',
    ownerRole: 'admin',
    organizationalUnitId: null,
    consumerScope: '합성 담당자',
    lifecycleState: 'proposed',
    effectivePeriod: measurementDefinition.period,
    outcomeDefinitionRevisionIds: [],
    operatingModelRevisionId: null,
    requirementRevisionId: null,
  }
  const service = { ...value, payloadHash: computeBusinessServiceRevisionHash(value) }
  const raw = {
    ...row(measurementDefinition),
    id: service.id,
    service_id: service.entityId,
    payload: service,
    payload_hash: service.payloadHash,
    name: service.name,
    lifecycle_state: service.lifecycleState,
  }
  const database = { execute: vi.fn(async () => ({ rows: [raw] })) } as unknown as PlatformDatabase
  const parse = vi.spyOn(businessServiceRevisionSchema, 'safeParse')
  const snapshot = createReadonlyQuerySnapshot(database),
    repo = new DrizzleBusinessServiceRepository(snapshot.database)
  await repo.getRevision(service, service.id)
  await repo.getRevision(service, service.id)
  expect(parse).toHaveBeenCalledTimes(1)
  snapshot.close()
  await new DrizzleBusinessServiceRepository(database, true).getRevision(service, service.id)
  await new DrizzleBusinessServiceRepository(database, true).getRevision(service, service.id)
  expect(parse).toHaveBeenCalledTimes(3)
})
