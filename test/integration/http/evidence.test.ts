import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Actor } from '@/domain/platform/access/authorize'
import { catalogApi, rawCatalogRoute } from '../../support/catalog-http'
import { ORG_ID, USER_ID } from '../../support/platform-db'
import { createProjectHttpFixture } from '../../support/project-http'
import { seedEvidence } from '../../support/publication-db'

const PUBLISHER: Actor = {
  kind: 'user',
  userId: USER_ID,
  verifiedEmail: 'owner@example.com',
  memberships: [{ organizationId: ORG_ID, roles: ['admin'] }],
  platformRoles: ['price_publisher'],
}
const TEXT = 'provider,rate\nOpenAI,2.5\n'

describe('원문 근거 API P17·P18', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let evidenceId: string

  beforeEach(async () => {
    f = await createProjectHttpFixture()
    evidenceId = (await seedEvidence(f.database.client, 'public', TEXT)).evidenceId
  })
  afterEach(async () => f.database.close())

  const summary = () =>
    catalogApi(f)('P17', `/api/catalog/evidence/${evidenceId}/summary`, { evidenceId })
  const file = () =>
    rawCatalogRoute(f)('P18', `/api/catalog/evidence/${evidenceId}/file`, { evidenceId })

  it('발행하지 않은 공개 근거는 익명에게 존재를 알리지 않고, 원문 파일은 로그인을 요구한다', async () => {
    // Arrange
    f.setActor({ kind: 'anonymous' })

    // Act
    const anonymousSummary = await summary()
    const anonymousFile = await file()

    // Assert
    expect(anonymousSummary).toMatchObject({ status: 404, body: { code: 'NOT_FOUND' } })
    expect(anonymousFile.status).toBe(401)
  })

  it('가격 게시 역할은 요약과 원문 파일을 받고, 파일은 첨부·nosniff·no-store로 전송하며 접근을 감사 기록에 남긴다', async () => {
    // Arrange
    f.setActor(PUBLISHER)

    // Act
    const found = await summary()
    const response = await file()
    const bytes = new Uint8Array(await response.arrayBuffer())

    // Assert
    expect(found).toMatchObject({
      status: 200,
      body: { id: evidenceId, contentType: 'text/csv', published: false },
    })
    expect(JSON.stringify(found.body)).not.toContain('OpenAI,2.5')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toContain('attachment')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(new TextDecoder().decode(bytes)).toBe(TEXT)
    const audit = await f.database.client.query<{ action: string }>(
      "select action from audit_events where action='catalog_evidence.downloaded'",
    )
    expect(audit.rows).toHaveLength(1)
  })
})
