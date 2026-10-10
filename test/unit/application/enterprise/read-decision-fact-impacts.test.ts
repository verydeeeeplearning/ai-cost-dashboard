import { describe, expect, it } from 'vitest'
import { ReadDecisionFactImpacts } from '@/application/enterprise/use-cases/read-decision-fact-impacts'
import { factScope, makeDecisionFact } from '../../../support/decision-facts'
import { ORG_ID, USER_ID } from '../../../support/platform-db'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'

const context = {
  actor: {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
    platformRoles: [],
  },
  requestId: 'impacts',
  now: new Date('2026-10-11T00:00:00Z'),
}
describe('고정 원천의 영향 조회 경계', () => {
  it('원천 조회 권한을 확인하기 전에 영향 저장소를 읽지 않는다', async () => {
    let queried = false
    const tx = {
      currentAccess: {
        requireReadAccess: async () => {
          throw new Error('denied')
        },
      },
      factImpacts: {
        find: async () => {
          queried = true
          return []
        },
      },
    }
    const uow = {
      readSnapshot: async (work: (value: typeof tx) => unknown) => work(tx),
    } as unknown as EnterpriseUnitOfWork
    const reader = new ReadDecisionFactImpacts(uow, { sha256Hex: async () => 'a'.repeat(64) })
    await expect(
      reader.execute(context, {
        scope: factScope,
        sourceId: 'synthetic-test',
        key: makeDecisionFact(),
      }),
    ).rejects.toThrow('denied')
    expect(queried).toBe(false)
  })
})
