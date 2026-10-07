import { sql } from 'drizzle-orm'
import { createEnterpriseTransactionalPorts } from '@/infrastructure/db/enterprise-unit-of-work'
import type { PlatformDatabase } from '@/infrastructure/db/repositories/platform-database'
import { randomUUID } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { DrizzleWorkloadMappingUnitOfWork } from '@/infrastructure/db/enterprise-workload-mapping-unit-of-work'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { workloadMappingHash } from '@/infrastructure/persistence/enterprise-workload-mapping-schema'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
import type { WorkloadRegistration } from '@/domain/enterprise/workload-mapping'
import { createWorkloadMappingFixture } from '../../../support/enterprise-workload-mapping'
import { mappingSource } from '../../../support/workload-mapping-fixtures'
import { SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'

describe('매핑 공통 UoW·고정 자료·감사·로컬 복원', () => {
  let f: Awaited<ReturnType<typeof createWorkloadMappingFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  async function ready() {
    f = await createWorkloadMappingFixture()
    const uow = new DrizzleWorkloadMappingUnitOfWork(f.database.db, () =>
      f.context.now.toISOString(),
    )
    const source = await uow.readSnapshot((tx) =>
      tx.workloadMappings.readScenarioSource(f.scope, {
        projectId: f.project.id,
        scenarioRevisionId: f.saved.revision.id,
      }),
    )
    if (!source?.scenarioHeadRevisionId) throw new Error('고정 시나리오 자료가 필요합니다.')
    const projectWorkloadId = randomUUID()
    const workload = {
      ...f.scope,
      projectId: f.project.id,
      projectWorkloadId,
      scenarioRevisionId: f.saved.revision.id,
      templateWorkloadId: source.templateWorkloadIds[0]!,
      quantity: mappingSource.quantity,
    }
    const unpinned: WorkloadRegistration = {
      ...workload,
      id: randomUUID(),
      entityId: projectWorkloadId,
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      payloadHash: '0'.repeat(64),
      createdAt: f.context.now.toISOString(),
      createdBy: USER_ID,
      scenarioId: source.scenarioId,
      scenarioHeadRevisionId: source.scenarioHeadRevisionId,
      sourceInputHash: source.inputHash,
      quantityBasis: 'declared_assumption',
      assumptionReason: '합성 문의량 가정',
      syntheticDependency: true,
    }
    const revision = { ...unpinned, payloadHash: workloadMappingHash(unpinned) }
    const audit = {
      organizationId: f.scope.organizationId,
      action: 'enterprise.project_workload_registered' as const,
      targetId: projectWorkloadId,
      beforeRevisionId: null,
      afterRevisionId: revision.id,
      details: {
        projectId: workload.projectId,
        projectWorkloadId,
        scenarioRevisionId: workload.scenarioRevisionId,
        revisionId: revision.id,
        dataMode: f.scope.dataMode,
      },
    }
    return { uow, workload, revision, audit }
  }
  it('0034 DB에 고정 등록과 감사를 함께 저장하고 조회·격리·암호화 복원을 확인한다', async () => {
    const { uow, workload, revision, audit } = await ready()
    const before = await f.database.client.query(
      'select input::text,input_hash from scenario_revisions where id=$1',
      [workload.scenarioRevisionId],
    )
    await uow.run(async (tx) => {
      await tx.services.registerProjectWorkload(workload)
      await tx.workloadMappings.saveRegistration(revision)
      await recordAuditEvent(f.context, audit, tx.audit)
    })
    await uow.readSnapshot(async (tx) => {
      expect('saveRegistration' in tx.workloadMappings).toBe(false)
      expect('audit' in tx).toBe(false)
      expect(
        await tx.workloadMappings.getRegistration(
          f.scope,
          workload.projectWorkloadId,
          workload.scenarioRevisionId,
        ),
      ).toEqual(revision)
      expect(
        await tx.workloadMappings.getRegistration(
          { ...f.scope, organizationId: SECOND_ORG_ID },
          workload.projectWorkloadId,
          workload.scenarioRevisionId,
        ),
      ).toBeNull()
      expect(
        await tx.workloadMappings.getRegistration(
          { ...f.scope, dataMode: 'customer' },
          workload.projectWorkloadId,
          workload.scenarioRevisionId,
        ),
      ).toBeNull()
    })
    expect(
      (
        await f.database.client.query(
          'select input::text,input_hash from scenario_revisions where id=$1',
          [workload.scenarioRevisionId],
        )
      ).rows,
    ).toEqual(before.rows)
    expect(
      (
        await f.database.client.query(
          "select details from audit_events where action='enterprise.project_workload_registered'",
        )
      ).rows,
    ).toEqual([{ details: audit.details }])
    await expect(
      f.database.client.exec('truncate project_workload_registration_revisions cascade'),
    ).rejects.toThrow(/immutable/i)
    const passphrase = 'synthetic-local-mapping-backup-2026'
    const archive = await createPgliteBackup(f.database.client, passphrase)
    expect(
      (await restoreBackup(archive, passphrase)).tables.some(
        (t) => t.name === 'project_workload_registration_revisions' && t.count === 1,
      ),
    ).toBe(true)
  })
  it('고정 원천과 다른 수량의 자기일치 payload를 DB가 거부하고 등록 전체를 rollback한다', async () => {
    const { workload, revision } = await ready()
    const changed = { ...revision, quantity: { ...revision.quantity, value: '101' } }
    const forged = { ...changed, payloadHash: workloadMappingHash(changed) }
    await expect(
      f.database.db.transaction(async (tx) => {
        const common = createEnterpriseTransactionalPorts(tx as unknown as PlatformDatabase)
        await common.services.registerProjectWorkload(workload)
        await tx.execute(
          sql`insert into project_workload_registration_revisions(id,organization_id,data_mode,project_id,project_workload_id,scenario_revision_id,scenario_id,scenario_head_revision_id,source_input_hash,payload_hash,payload,created_by,created_at) values(${forged.id},${forged.organizationId},${forged.dataMode},${forged.projectId},${forged.projectWorkloadId},${forged.scenarioRevisionId},${forged.scenarioId},${forged.scenarioHeadRevisionId},${forged.sourceInputHash},${forged.payloadHash},${JSON.stringify(forged)}::jsonb,${forged.createdBy},${new Date(forged.createdAt)})`,
        )
      }),
    ).rejects.toMatchObject({ cause: { code: '23514' } })
    expect(
      (await f.database.client.query('select id from project_workload_registration_revisions'))
        .rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select project_workload_id from project_workload_mappings'))
        .rows,
    ).toHaveLength(0)
  })
  it('감사 사전 오류이면 등록과 감사가 모두 rollback한다', async () => {
    const { uow, workload, revision, audit } = await ready()
    const before = (await f.database.client.query('select id from audit_events')).rows.length
    await expect(
      uow.run(async (tx) => {
        await tx.services.registerProjectWorkload(workload)
        await tx.workloadMappings.saveRegistration(revision)
        await recordAuditEvent(f.context, { ...audit, afterRevisionId: null }, tx.audit)
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(
      (await f.database.client.query('select id from project_workload_registration_revisions'))
        .rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select project_workload_id from project_workload_mappings'))
        .rows,
    ).toHaveLength(0)
    expect((await f.database.client.query('select id from audit_events')).rows).toHaveLength(before)
  })
})
