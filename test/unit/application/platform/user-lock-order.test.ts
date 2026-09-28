import { expect, it } from 'vitest'
import { HandleClerkUserDeleted } from '@/application/platform/use-cases/identity/handle-clerk-user-deleted'
import type {
  ProjectTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import { createProjectFakes, PROJECT_NOW } from '../../../support/platform-project-fakes'

it('계정 삭제도 개정 저장과 같이 사용자 행을 조직 행보다 먼저 잠근다', async () => {
  const f = createProjectFakes()
  const order: string[] = []
  const unitOfWork: UnitOfWork<ProjectTransactionalPorts> = {
    run: (work) =>
      f.unitOfWork.run((tx) =>
        work({
          ...tx,
          users: {
            ...tx.users,
            findById: async (id, lock) => {
              if (lock) order.push('user')
              return tx.users.findById(id, lock)
            },
          },
          organizations: {
            ...tx.organizations,
            lockForUpdate: async (id) => {
              order.push('organization')
              return tx.organizations.lockForUpdate(id)
            },
          },
        }),
      ),
  }
  await new HandleClerkUserDeleted(unitOfWork).execute({
    svixId: 'lock-order-delete',
    clerkUserId: 'clerk-project-user',
    requestId: 'lock-order',
    now: PROJECT_NOW,
  })
  expect(order).toEqual(['user', 'organization'])
})
