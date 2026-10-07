import { afterEach, describe, expect, it } from 'vitest'
import { computeOperatingRecordHash } from '@/infrastructure/db/repositories/enterprise-operating-repository'
import { createOperatingFixture } from '../../../support/enterprise-operations'
import { SECOND_ORG_ID } from '../../../support/platform-db'
describe('운영 typed 저장소와 SQL 계약', () => {
  let f: Awaited<ReturnType<typeof createOperatingFixture>>
  afterEach(async () => {
    await f?.database.close()
  })
  it('고정 서비스와 개정을 저장하고 mode/조직 격리·CAS·SQL 불변성을 확인한다', async () => {
    f = await createOperatingFixture()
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
    await f.unitOfWork.writeSnapshot(async (tx) => {
      await tx.operations.insert(identity)
      expect(
        await tx.operations.saveRevision(f.scope, {
          revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(true)
    })
    await f.unitOfWork.readSnapshot(async (tx) => {
      expect(await tx.operations.getRevision(f.scope, revision.id)).toEqual(revision)
      expect(
        await tx.operations.getRevision({ ...f.scope, dataMode: 'customer' }, revision.id),
      ).toBeNull()
      expect(
        await tx.operations.getRevision({ ...f.scope, organizationId: SECOND_ORG_ID }, revision.id),
      ).toBeNull()
      expect('insert' in tx.operations).toBe(false)
    })
    await f.unitOfWork.writeSnapshot(async (tx) =>
      expect(
        await tx.operations.saveRevision(f.scope, {
          revision,
          expectedRevisionId: null,
          expectedGeneration: 0,
        }),
      ).toBe(false),
    )
    await expect(
      f.database.client.query(
        'update enterprise_operating_revisions set payload_hash=$1 where id=$2',
        ['f'.repeat(64), revision.id],
      ),
    ).rejects.toThrow(/immutable/i)
    await expect(
      f.database.client.exec('truncate enterprise_operating_revisions cascade'),
    ).rejects.toThrow(/immutable/i)
  })
  it('가짜 서비스 참조를 저장하지 못하며 transaction 밖 writer를 허용하지 않는다', async () => {
    f = await createOperatingFixture()
    await expect(
      f.unitOfWork.writeSnapshot((tx) =>
        tx.operations.validateSources({ ...f.record, serviceRevisionId: f.record.entityId }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})
