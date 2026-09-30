import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '@/domain/platform/access/authorize'
import { DbScheduledCheckStore } from '@/infrastructure/db/repositories/scheduled-check-store'
import { catalogApi } from '../../support/catalog-http'
import { ORG_ID, SECOND_USER_ID, USER_ID } from '../../support/platform-db'
import { createProjectHttpFixture } from '../../support/project-http'

const PUBLISHER: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'owner@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
  platformRoles: ['price_publisher'],
}
const EDITOR: Actor = {
  kind: 'user',
  userId: SECOND_USER_ID,
  verifiedEmail: 'member@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['editor'] }],
  platformRoles: [],
}

describe('예약 확인 결과 조회 API I7(2D 7-4)', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let api: ReturnType<typeof catalogApi>

  beforeEach(async () => {
    f = await createProjectHttpFixture()
    api = catalogApi(f)
    await f.database.client.query(
      "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment')",
      [USER_ID],
    )
    const store = new DbScheduledCheckStore(f.database.db)
    await store.save('aggregator_cross_check', '2026-09-30', { summary: { warnings: 0 } })
    await store.save('aggregator_cross_check', '2026-10-01', {
      summary: { warnings: 1 },
      report: { warnings: [{ provider: 'SambaNova' }] },
    })
  })
  afterEach(async () => f.database.close())

  it('가격 관리 권한이 있으면 확인 종류별 최신 결과를 반환하고, 결과가 없는 종류는 null이다', async () => {
    // Arrange
    f.setActor(PUBLISHER)

    // Act
    const response = await api('I7', '/api/ingestion/checks')

    // Assert
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(response.body).toMatchObject({
      items: [
        {
          checkType: 'aggregator_cross_check',
          latest: {
            checkedOn: '2026-10-01',
            payload: {
              summary: { warnings: 1 },
              report: { warnings: [{ provider: 'SambaNova' }] },
            },
          },
        },
        { checkType: 'model_performance_source', latest: null },
      ],
    })
  })

  it('가격 관리 권한이 없으면 403이다', async () => {
    // Arrange
    f.setActor(EDITOR)

    // Act
    const response = await api('I7', '/api/ingestion/checks')

    // Assert
    expect(response.status).toBe(403)
  })
})
