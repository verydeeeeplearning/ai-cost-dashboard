import { createHash, randomUUID } from 'node:crypto'
import type { EnterpriseEvidenceUnitOfWork } from '@/application/enterprise/ports/evidence-unit-of-work'
import type { EnterpriseEvidenceReadUnitOfWork } from '@/application/enterprise/ports/evidence-read-unit-of-work'
import type { TransactionalPorts, UnitOfWork } from '@/application/platform/ports/unit-of-work'
import type { EnterpriseEvidenceWriteContext } from '@/application/enterprise/ports/evidence-unit-of-work'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { DrizzleEnterpriseEvidenceRepository } from '@/infrastructure/db/repositories/enterprise-evidence-repository'
import { DrizzleEnterpriseEvidenceAccessReader } from '@/infrastructure/db/repositories/enterprise-evidence-access-reader'
import { DrizzleEnterpriseCurrentAccessReader } from '@/infrastructure/db/repositories/enterprise-current-access-reader'
import { DrizzleAuditLog } from '@/infrastructure/db/repositories/audit-log'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { DrizzleBusinessServiceRepository } from '@/infrastructure/db/repositories/business-service-repository'
import { computeBusinessServiceRevisionHash } from '@/infrastructure/persistence/business-service-schema'
import type { BusinessServiceRevision } from '@/domain/enterprise/business-service'
import type { EnterpriseApplicabilityRevision } from '@/domain/enterprise/evidence-source'
import { createTestDatabase } from './db'
import { seedPlatformIdentity, USER_ID, ORG_ID } from './platform-db'
import {
  evidenceIdentity,
  evidenceSource,
  evidenceRights,
  evidenceAvailable,
  evidenceCapture,
  evidenceBytes,
  evidenceRevision,
  evidenceId,
  fixedEvidenceRevision,
  EVIDENCE_TIME,
} from './enterprise-evidence'
export async function createEnterpriseEvidenceFlow() {
  const database = await createTestDatabase()
  await seedPlatformIdentity(database)
  const scope = { organizationId: ORG_ID, dataMode: 'demo' as const },
    context = { scope: 'organization' as const, ...scope }
  const actor = {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  }
  const run: UnitOfWork<TransactionalPorts & EnterpriseEvidenceWriteContext>['run'] = (work) =>
    database.db.transaction(
      (raw) => {
        const db = raw as unknown as PlatformDatabase
        return work({
          evidence: new DrizzleEnterpriseEvidenceRepository(db, true),
          evidenceAccess: new DrizzleEnterpriseEvidenceAccessReader(db, true),
          audit: new DrizzleAuditLog(db),
          idempotency: new DrizzleIdempotencyStore(db),
        })
      },
      { isolationLevel: 'repeatable read' },
    )
  const uow: EnterpriseEvidenceUnitOfWork = { run }
  const readUow: EnterpriseEvidenceReadUnitOfWork = {
    readSnapshot: (work) =>
      database.db.transaction(
        (raw) => {
          const db = raw as unknown as PlatformDatabase
          return work({
            evidence: new DrizzleEnterpriseEvidenceRepository(db),
            currentAccess: new DrizzleEnterpriseCurrentAccessReader(db),
          })
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      ),
  }
  const deps = {
    uow,
    clock: { now: () => EVIDENCE_TIME },
    ids: { next: randomUUID },
    hasher: {
      sha256Hex: async (value: string) => createHash('sha256').update(value).digest('hex'),
    },
  }
  const source = fixedEvidenceRevision({ ...evidenceSource, context })
  const capture = fixedEvidenceRevision({ ...evidenceCapture, context })
  const evidence = fixedEvidenceRevision({ ...evidenceRevision, context })
  const state = fixedEvidenceRevision({ ...evidenceAvailable, context })
  const serviceValue: BusinessServiceRevision = {
    ...scope,
    id: evidenceId(4301),
    entityId: evidenceId(4302),
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: EVIDENCE_TIME,
    createdBy: USER_ID,
    name: '합성 근거 업무',
    purpose: '근거 고정 조회 시험',
    ownerRole: '업무 책임자',
    organizationalUnitId: null,
    consumerScope: '합성 시험',
    lifecycleState: 'proposed',
    effectivePeriod: {
      start: '2026-10-01T00:00:00Z',
      end: '2026-11-01T00:00:00Z',
      timeZone: 'Asia/Seoul',
    },
    outcomeDefinitionRevisionIds: [],
    operatingModelRevisionId: null,
    requirementRevisionId: null,
  }
  const service = { ...serviceValue, payloadHash: computeBusinessServiceRevisionHash(serviceValue) }
  const applicability: EnterpriseApplicabilityRevision = fixedEvidenceRevision({
    ...evidence,
    id: evidenceId(4303),
    entityId: evidenceId(4304),
    evidenceContext: context,
    evidenceRevisionId: evidence.id,
    target: {
      type: 'business_service' as const,
      entityId: service.entityId,
      revisionId: service.id,
    },
    status: 'exact' as const,
    reviewedAs: 'general_reference' as const,
    differences: [],
    reason: '합성 시험의 같은 업무·기간 참고',
    reviewerId: USER_ID,
    reviewedAt: EVIDENCE_TIME,
  })
  const cleanApplicability: EnterpriseApplicabilityRevision = fixedEvidenceRevision({
    id: applicability.id,
    entityId: applicability.entityId,
    revisionNo: 1,
    parentRevisionId: null,
    schemaVersion: 1,
    payloadHash: '0'.repeat(64),
    createdAt: EVIDENCE_TIME,
    createdBy: USER_ID,
    context,
    evidenceContext: context,
    evidenceRevisionId: evidence.id,
    target: applicability.target,
    status: applicability.status,
    reviewedAs: applicability.reviewedAs,
    differences: [],
    reason: applicability.reason,
    reviewerId: USER_ID,
    reviewedAt: EVIDENCE_TIME,
  })
  async function seed() {
    await database.db.transaction(async (raw) => {
      const db = raw as unknown as PlatformDatabase,
        services = new DrizzleBusinessServiceRepository(db, true)
      await services.insert({
        ...scope,
        id: service.entityId,
        currentRevisionId: null,
        generation: 0,
        createdAt: EVIDENCE_TIME,
        updatedAt: EVIDENCE_TIME,
        createdBy: USER_ID,
        archivedAt: null,
      })
      await services.saveRevision(scope, {
        serviceId: service.entityId,
        revision: service,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
    })
    await uow.run(async ({ evidence: repo }) => {
      await repo.insertSource({ ...evidenceIdentity, context })
      await repo.saveSourceRevision(context, {
        revision: source,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.saveRightsRevision(context, {
        revision: evidenceRights,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.saveSourceState(context, {
        revision: state,
        expectedRevisionId: null,
        expectedGeneration: 0,
      })
      await repo.insertCapture(capture, evidenceBytes)
      await repo.insertEvidence(evidence)
      await repo.insertApplicability(cleanApplicability)
    })
  }
  const query = {
    ref: {
      ...scope,
      scope: 'organization' as const,
      dataType: 'telemetry' as const,
      revisionId: evidence.id,
      applicabilityRevisionId: cleanApplicability.id,
    },
    targetRevisionId: service.id,
    applicabilityScope: 'organization' as const,
  }
  return {
    database,
    actor,
    scope,
    context,
    uow,
    run,
    readUow,
    deps,
    source,
    capture,
    evidence,
    state,
    applicability: cleanApplicability,
    query,
    seed,
    currentAccess: new DrizzleEnterpriseCurrentAccessReader(
      database.db as unknown as PlatformDatabase,
    ),
  }
}
