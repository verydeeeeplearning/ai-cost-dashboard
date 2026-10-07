import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { sql } from 'drizzle-orm'
import { createEnterpriseTransactionalPorts } from '@/infrastructure/db/enterprise-unit-of-work'
import { createTestDatabase } from './db'
import { seedPlatformIdentity, ORG_ID, USER_ID } from './platform-db'
import {
  MEASUREMENT_SERVICE_ID,
  MEASUREMENT_TIME,
  measurementDefinition,
  measurementDataset,
  outcomeRow,
} from './enterprise-measurements'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import { DrizzleEnterpriseMeasurementRepository } from '@/infrastructure/db/repositories/enterprise-measurement-repository'
import { DrizzleEnterpriseObservationRepository } from '@/infrastructure/db/repositories/enterprise-observation-repository'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleEnterpriseFixedReferenceReader } from '@/infrastructure/db/repositories/enterprise-fixed-reference-reader'
import { DrizzleDecisionCaseRepository } from '@/infrastructure/db/repositories/decision-case-repository'
import { DrizzleEnterpriseEvaluationRepository } from '@/infrastructure/db/repositories/enterprise-evaluation-repository'
import { DrizzleCostLedgerRepository } from '@/infrastructure/db/repositories/tca-ledger-repository'
import { DrizzleAuditLog } from '@/infrastructure/db/repositories/audit-log'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { EnterpriseMeasurementParser } from '@/infrastructure/enterprise/measurement-parser'
import { EnterpriseRevenueParser } from '@/infrastructure/enterprise/revenue-parser'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { enterpriseMeasurementRevisionHash } from '@/infrastructure/persistence/enterprise-measurement-schema'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
  ObservationReadPorts,
  ReviewConditionInput,
} from '@/application/enterprise/ports/observation-unit-of-work'
import type {
  ObservationDependencies,
  MeasurementPreviewFields,
} from '@/application/enterprise/use-cases/observations'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import type { EnterpriseSourceRightsRevision } from '@/domain/enterprise/source-rights'
export const observationScope = { organizationId: ORG_ID, dataMode: 'demo' as const }
export const observationContext = {
  actor: {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: 'owner@example.com',
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  },
  requestId: 'observation-fixture',
  now: new Date(MEASUREMENT_TIME),
}
export const observationDefinition = {
  ...measurementDefinition,
  ...observationScope,
  payloadHash: enterpriseMeasurementRevisionHash({ ...measurementDefinition, ...observationScope }),
}
export function observationMeasurementFields(): MeasurementPreviewFields {
  const d = measurementDataset([outcomeRow()])
  return {
    serviceId: d.serviceId,
    definitionRevisionId: d.definitionRevisionId,
    measurementKind: d.measurementKind,
    sourceRevisionId: 'synthetic-observation-v1',
    mappingRevisionId: randomUUID(),
    parserVersion: 'enterprise-measurement-json/1',
    period: d.period,
    populationId: d.populationId,
    unit: d.unit,
    cohort: d.cohort,
    datumBasis: 'assumed',
    provenance: { sourceKind: 'synthetic_fixture', syntheticDependency: true },
    completeness: { kind: 'complete' },
  }
}
export async function createObservationFixture() {
  const database = await createTestDatabase()
  await seedPlatformIdentity(database)
  const source = await readFile(
    'docs/operations/enterprise-ai-economics/observations/observations-schema.sql',
    'utf8',
  )
  if (
    (
      await database.client.query<{ name: string | null }>(
        "select to_regclass('observation_entities') as name",
      )
    ).rows[0]?.name === null
  )
    await database.client.exec(source)
  await database.client.exec(
    'create table observation_test_events(id uuid primary key,event jsonb not null)',
  )
  let projectedReviewData: ReviewConditionInput = {}
  let auditFailure = false,
    rightsRevoked = false,
    readRevoked = false
  let rights: EnterpriseSourceRightsRevision = {
    id: randomUUID(),
    entityId: randomUUID(),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdBy: USER_ID,
    createdAt: MEASUREMENT_TIME,
    sourceKind: 'synthetic_fixture',
    sourceRevisionId: 'synthetic-observation-v1',
    checkedAt: MEASUREMENT_TIME,
    evidenceLocation: 'synthetic-fixture-policy',
    permissions: {
      read: 'allowed',
      store: 'allowed',
      process: 'allowed',
      internal_report: 'allowed',
      external_report: 'denied',
      redistribute: 'denied',
    },
    validFrom: null,
    validUntil: null,
    attribution: null,
    restrictions: [],
  }
  rights = { ...rights, payloadHash: enterpriseMeasurementRevisionHash(rights) }
  const dbForPorts = new WeakMap<ObservationTransactionalPorts, PlatformDatabase>()
  const ports = (db: PlatformDatabase, write: boolean): ObservationTransactionalPorts => {
    const result: ObservationTransactionalPorts = {
      ...createEnterpriseTransactionalPorts(db),
      services: new DrizzleBusinessServiceRepository(db, write),
      measurements: new DrizzleEnterpriseMeasurementRepository(db, write),
      observations: new DrizzleEnterpriseObservationRepository(db, write),
      costLedgers: new DrizzleCostLedgerRepository(db, write),
      currentAccess: new DrizzleEnterpriseCurrentAccessReader(db, write),
      cases: new DrizzleDecisionCaseRepository(db, write),
      evaluations: new DrizzleEnterpriseEvaluationRepository(db, write),
      fixedReferences: new DrizzleEnterpriseFixedReferenceReader(db),
      audit: new DrizzleAuditLog(db),
      idempotency: new DrizzleIdempotencyStore(db),
      observationRights: {
        current: async (scope, id) => {
          if (
            scope.organizationId !== ORG_ID ||
            scope.dataMode !== 'demo' ||
            id !== rights.sourceRevisionId
          )
            throw new Error('fixture rights scope')
          const current = {
            ...rights,
            permissions: {
              ...rights.permissions,
              process: rightsRevoked ? ('denied' as const) : rights.permissions.process,
              read: readRevoked ? ('denied' as const) : rights.permissions.read,
            },
          }
          return { ...current, payloadHash: enterpriseMeasurementRevisionHash(current) }
        },
      },
      observationReferences: {
        reviewData: async () => projectedReviewData,
        require: async (scope, serviceId) => {
          if (
            scope.organizationId !== ORG_ID ||
            scope.dataMode !== 'demo' ||
            serviceId !== MEASUREMENT_SERVICE_ID
          )
            throw new Error('fixture reference scope')
        },
      },
    }
    dbForPorts.set(result, db)
    return result
  }
  const unitOfWork: EnterpriseObservationUnitOfWork = {
    readSnapshot: (work) =>
      database.db.transaction(async (tx) => {
        const db = tx as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read only`)
        return work(ports(db, false) as ObservationReadPorts)
      }),
    writeSnapshot: (work) =>
      database.db.transaction(async (tx) => {
        const db = tx as unknown as PlatformDatabase
        await db.execute(sql`set transaction isolation level repeatable read read write`)
        return work(ports(db, true))
      }),
    run: (work) => unitOfWork.writeSnapshot(work),
  }
  await unitOfWork.writeSnapshot(async (tx) => {
    await tx.services.insert({
      ...observationScope,
      id: MEASUREMENT_SERVICE_ID,
      currentRevisionId: null,
      generation: 0,
      createdAt: MEASUREMENT_TIME,
      updatedAt: MEASUREMENT_TIME,
      createdBy: USER_ID,
      archivedAt: null,
    })
    await tx.measurements.insertOutcomeDefinition(observationDefinition)
  })
  const dependencies: ObservationDependencies = {
    unitOfWork,
    hasher: new Sha256Hasher(),
    ids: { next: randomUUID },
    capabilities: enterpriseCapabilities({ measurements: true, values: true, revenue: true }),
    measurementParser: new EnterpriseMeasurementParser(),
    revenueParser: new EnterpriseRevenueParser(),
    recordObservationAudit: async (tx, _context, event) => {
      if (auditFailure) throw new Error('fixture audit failure')
      await dbForPorts
        .get(tx)!
        .execute(
          sql`insert into observation_test_events(id,event) values(${randomUUID()},${JSON.stringify(event)}::jsonb)`,
        )
    },
  }
  return {
    database,
    dependencies,
    unitOfWork,
    rights,
    ports: (write = false) => ports(database.db as unknown as PlatformDatabase, write),
    setReviewData: (value: ReviewConditionInput) => {
      projectedReviewData = value
    },
    setAuditFailure: (value: boolean) => {
      auditFailure = value
    },
    setReadRevoked: (value: boolean) => {
      readRevoked = value
    },
    setRightsRevoked: (value: boolean) => {
      rightsRevoked = value
    },
    sourceText: JSON.stringify([outcomeRow()]),
    close: () => database.close(),
  }
}
