import { expect, it } from 'vitest'
import { createTestDatabase } from '../../../support/db'
import { createPresentationReadUnitOfWork } from '../../../support/presentation-read-unit-of-work'
import { readonlyQuerySnapshotDiagnostics } from '@/infrastructure/db/readonly-query-snapshot'
import { seedPlatformIdentity, USER_ID, ORG_ID } from '../../../support/platform-db'
it('목록 묶음은 같은 읽기 snapshot을 재사용하고 다음 묶음에서는 회수한 역할을 다시 읽습니다', async () => {
  const db = await createTestDatabase()
  try {
    await seedPlatformIdentity(db)
    const uow = createPresentationReadUnitOfWork(db.db)
    const options = { queryPlanKey: 'f'.repeat(64) }
    const actor = {
      kind: 'user' as const,
      userId: USER_ID,
      verifiedEmail: null,
      memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
      platformRoles: [],
    }
    let hits = 0
    readonlyQuerySnapshotDiagnostics.report = (value) => {
      hits += value.hits
    }
    await uow.readGroup(async (group) => {
      for (let i = 0; i < 3; i++)
        await group.readSnapshot((tx) =>
          tx.currentAccess.requireReadAccess({
            actor,
            organizationId: ORG_ID,
            action: 'enterprise.write',
          }),
        )
      await expect(group.writeSnapshot(async () => 1)).rejects.toThrow()
    }, options)
    expect(hits).toBeGreaterThanOrEqual(2)
    await db.client.query(
      "update memberships set roles = '{viewer}' where user_id=$1 and organization_id=$2",
      [USER_ID, ORG_ID],
    )
    await expect(
      uow.readGroup(
        (group) =>
          group.readSnapshot((tx) =>
            tx.currentAccess.requireReadAccess({
              actor,
              organizationId: ORG_ID,
              action: 'enterprise.write',
            }),
          ),
        options,
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  } finally {
    readonlyQuerySnapshotDiagnostics.report = undefined
    await db.client.close()
  }
})
