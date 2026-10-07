import { afterEach, describe, expect, it } from 'vitest'
import { DrizzleEnterpriseOperatingUnitOfWork } from '@/infrastructure/db/enterprise-operating-unit-of-work'
import { recordEnterpriseOperatingAudit } from '@/infrastructure/enterprise/operating-audit-recorder'
import { computeOperatingRecordHash } from '@/infrastructure/db/repositories/enterprise-operating-repository'
import { createPgliteBackup, restoreBackup } from '@/infrastructure/db/backup'
import { createOperatingFixture } from '../../../support/enterprise-operations'
import { SECOND_ORG_ID } from '../../../support/platform-db'

describe('운영 공통 UoW·등록 감사·로컬 이행', () => {
  let f: Awaited<ReturnType<typeof createOperatingFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  async function ready() {
    f = await createOperatingFixture()
    const unitOfWork = new DrizzleEnterpriseOperatingUnitOfWork(f.database.db, () =>
      f.context.now.toISOString(),
    )
    const revision = { ...f.record, payloadHash: computeOperatingRecordHash(f.record) }
    const identity = {
      ...f.scope,
      id: revision.entityId,
      kind: revision.kind,
      serviceId: revision.serviceId,
      currentRevisionId: null,
      generation: 0,
      createdAt: revision.createdAt,
      updatedAt: revision.createdAt,
      createdBy: revision.createdBy,
      archivedAt: null,
    }
    const change = {
      kind: revision.kind,
      ...f.scope,
      serviceId: revision.serviceId,
      targetId: revision.entityId,
      beforeRevisionId: null,
      afterRevisionId: revision.id,
      generation: 1,
      eventId: null,
      stage: null,
    }
    return { unitOfWork, revision, identity, change }
  }
  it('migrated DB에 개정과 등록 감사를 원자 저장하고 readonly·격리를 확인한다', async () => {
    const { unitOfWork, revision, identity, change } = await ready()
    await unitOfWork.run(async (tx) => {
      await tx.operations.insert(identity)
      expect(
        await tx.operations.saveRevision(f.scope, {
          revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
      await recordEnterpriseOperatingAudit(f.context, change, tx)
    })
    await unitOfWork.readSnapshot(async (tx) => {
      expect('saveRevision' in tx.operations).toBe(false)
      expect('audit' in tx).toBe(false)
      expect(await tx.operations.getRevision(f.scope, revision.id)).toEqual(revision)
      expect(
        await tx.operations.getRevision({ ...f.scope, organizationId: SECOND_ORG_ID }, revision.id),
      ).toBeNull()
      expect(
        await tx.operations.getRevision({ ...f.scope, dataMode: 'customer' }, revision.id),
      ).toBeNull()
      expect(await tx.operations.list(f.scope, revision.serviceId, 10)).toHaveLength(1)
    })
    const events = await f.database.client.query<{ action: string; details: unknown }>(
      "select action,details from audit_events where action='enterprise.operating_model_revised'",
    )
    expect(events.rows).toEqual([
      {
        action: 'enterprise.operating_model_revised',
        details: {
          serviceId: revision.serviceId,
          revisionId: revision.id,
          generation: 1,
          dataMode: 'demo',
        },
      },
    ])
    await expect(
      f.database.client.exec('truncate enterprise_operating_revisions cascade'),
    ).rejects.toThrow()
    const passphrase = 'synthetic-local-operating-backup-2026'
    const archive = await createPgliteBackup(f.database.client, passphrase)
    expect(
      (await restoreBackup(archive, passphrase)).tables.some(
        (t) => t.name === 'enterprise_operating_revisions' && t.count === 1,
      ),
    ).toBe(true)
  })
  it('감사 사전 오류이면 identity·개정·감사를 모두 rollback한다', async () => {
    const { unitOfWork, revision, identity, change } = await ready()
    const before = (await f.database.client.query('select id from audit_events')).rows.length
    await expect(
      unitOfWork.run(async (tx) => {
        await tx.operations.insert(identity)
        await tx.operations.saveRevision(f.scope, {
          revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        })
        await recordEnterpriseOperatingAudit(f.context, { ...change, generation: 0 }, tx)
      }),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(
      (await f.database.client.query('select id from enterprise_operating_records')).rows,
    ).toHaveLength(0)
    expect(
      (await f.database.client.query('select id from enterprise_operating_revisions')).rows,
    ).toHaveLength(0)
    expect((await f.database.client.query('select id from audit_events')).rows).toHaveLength(before)
  })
})
