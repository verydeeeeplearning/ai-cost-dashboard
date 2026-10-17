import { afterEach, expect, it, vi } from 'vitest'
import { PgDialect } from 'drizzle-orm/pg-core'
import { sql, type SQL } from 'drizzle-orm'
import { providerHarness } from '../../../support/provider-offering'
import {
  measurementDefinition,
  measurementDataset,
  outcomeRow,
} from '../../../support/enterprise-measurements'
import { createReadonlyQuerySnapshot } from '@/infrastructure/db/readonly-query-snapshot'
import { DrizzleProviderOfferingRepository } from '@/infrastructure/db/repositories/provider-offering-repository'
import { DrizzleEnterpriseMeasurementRepository } from '@/infrastructure/db/repositories/enterprise-measurement-repository'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import {
  providerOfferingRevisionSchema,
  providerOfferingIdentitySchema,
} from '@/infrastructure/persistence/provider-offering-schema'
import {
  enterpriseMeasurementRevisionHash,
  measurementDatasetRevisionSchema,
} from '@/infrastructure/persistence/enterprise-measurement-schema'
import type { EnterpriseRevision } from '@/domain/enterprise/revision'
import type { EnterpriseScope } from '@/domain/enterprise/context'
afterEach(() => vi.restoreAllMocks())
const revisionRow = (v: EnterpriseRevision & EnterpriseScope) => ({
  id: v.id,
  entity_id: v.entityId,
  organization_id: v.organizationId,
  data_mode: v.dataMode,
  revision_no: v.revisionNo,
  parent_revision_id: v.parentRevisionId,
  schema_version: v.schemaVersion,
  payload_hash: v.payloadHash,
  created_at: new Date(v.createdAt),
  created_by: v.createdBy,
  payload: v,
})

it('공급 revision의 고정 decode만 공유하고 현재 offering head 검증은 매번 수행한다', async () => {
  const h = providerHarness(),
    o = await h.create()
  const owner = {
    id: o.offering.id,
    organization_id: h.scope.organizationId,
    data_mode: h.scope.dataMode,
    current_revision_id: o.revision.id,
    generation: o.revision.revisionNo,
    created_by: o.offering.createdBy,
    created_at: new Date(o.offering.createdAt),
    updated_at: new Date(o.offering.createdAt),
  }
  const execute = vi.fn(async (statement: SQL) => ({
    rows: new PgDialect().sqlToQuery(statement).sql.includes('provider_offering_revisions')
      ? [revisionRow(o.revision)]
      : [owner],
  }))
  const db = { execute } as unknown as PlatformDatabase,
    snapshot = createReadonlyQuerySnapshot(db)
  const decode = vi.spyOn(providerOfferingRevisionSchema, 'safeParse'),
    head = vi.spyOn(providerOfferingIdentitySchema, 'safeParse')
  const repo = new DrizzleProviderOfferingRepository(snapshot.database)
  await repo.getOffering(h.scope, o.offering.id)
  await repo.getOffering(h.scope, o.offering.id)
  expect(decode).toHaveBeenCalledTimes(1)
  expect(head).toHaveBeenCalledTimes(2)
  snapshot.close()
  await new DrizzleProviderOfferingRepository(createReadonlyQuerySnapshot(db).database).getOffering(
    h.scope,
    o.offering.id,
  )
  expect(decode).toHaveBeenCalledTimes(2)
  await new DrizzleProviderOfferingRepository(db).getRevision(h.scope, o.revision.id)
  await new DrizzleProviderOfferingRepository(db).getRevision(h.scope, o.revision.id)
  expect(decode).toHaveBeenCalledTimes(4)
})

it('측정 dataset의 정확한 row·고정 정의 검증은 같은 RO snapshot 안에서만 공유한다', async () => {
  const definition = {
    ...measurementDefinition,
    payloadHash: enterpriseMeasurementRevisionHash(measurementDefinition),
  }
  const base = measurementDataset([outcomeRow()]),
    dataset = { ...base, payloadHash: enterpriseMeasurementRevisionHash(base) }
  const definitionRow = {
    ...revisionRow(definition),
    service_id: definition.serviceId,
    unit: definition.unit,
    population_id: definition.populationId,
    period_start: new Date(definition.period.start),
    period_end: new Date(definition.period.end),
    time_zone: definition.period.timeZone,
    status: definition.status,
    outcome_kind: definition.outcomeKind,
    outcome_unit: definition.outcomeUnit,
  }
  const datasetRow = {
    ...revisionRow(dataset),
    service_id: dataset.serviceId,
    definition_revision_id: dataset.definitionRevisionId,
    source_import_id: dataset.sourceImportId,
    source_hash: dataset.sourceHash,
    mapping_revision_id: dataset.mappingRevisionId,
    supersedes_revision_id: dataset.supersedesRevisionId,
    datum_basis: dataset.datumBasis,
    synthetic_dependency: dataset.provenance.syntheticDependency,
  }
  const execute = vi.fn(async (statement: SQL) => ({
    rows: new PgDialect().sqlToQuery(statement).sql.includes('measurement_dataset_revisions')
      ? [datasetRow]
      : [definitionRow],
  }))
  const db = { execute } as unknown as PlatformDatabase,
    snapshot = createReadonlyQuerySnapshot(db),
    repo = new DrizzleEnterpriseMeasurementRepository(snapshot.database)
  const parse = vi.spyOn(measurementDatasetRevisionSchema, 'safeParse')
  const first = await repo.getDatasetRevision(dataset, dataset.id)
  ;(first!.records as unknown[]).length = 0
  expect((await repo.getDatasetRevision(dataset, dataset.id))!.records).toHaveLength(1)
  expect(parse).toHaveBeenCalledTimes(1)
  snapshot.close()
  await new DrizzleEnterpriseMeasurementRepository(
    createReadonlyQuerySnapshot(db).database,
  ).getDatasetRevision(dataset, dataset.id)
  expect(parse).toHaveBeenCalledTimes(2)
})

it('관측된 dataset raw SELECT도 같은 RO snapshot 안에서만 공유한다', async () => {
  const execute = vi.fn(async () => ({ rows: [] }))
  const snapshot = createReadonlyQuerySnapshot({ execute } as unknown as PlatformDatabase)
  const query = sql`select * from measurement_dataset_revisions where id=${'fixed'} and organization_id=${'org'} and data_mode=${'demo'}`
  await snapshot.database.execute(query)
  await snapshot.database.execute(query)
  expect(execute).toHaveBeenCalledTimes(1)
})
