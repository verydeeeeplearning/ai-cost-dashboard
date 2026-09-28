import { describe, expect, it } from 'vitest'
import { revokePublicLink, type PublicLink } from '@/domain/platform/sharing/public-link'
import { quotaViolation } from '@/domain/platform/quotas'

describe('공개 링크 규칙', () => {
  it('첫 폐기만 기록하고, 이미 폐기한 링크는 같은 결과를 반환한다', () => {
    const link: PublicLink = {
      id: 'link',
      revisionId: 'revision',
      tokenHash: 'a'.repeat(64),
      createdBy: 'creator',
      createdAt: new Date(0),
      revokedBy: null,
      revokedAt: null,
    }
    const revoked = revokePublicLink(link, 'editor', new Date(1000))
    expect(revoked).toMatchObject({ revokedBy: 'editor', revokedAt: new Date(1000) })
    expect(revokePublicLink(revoked, 'admin', new Date(2000))).toBe(revoked)
    expect(link.revokedAt).toBeNull()
  })
  it('개정본의 활성 링크는 20개까지 발급할 수 있다', () => {
    expect(quotaViolation('activeLinksPerRevision', 19, 1)).toBeNull()
    expect(quotaViolation('activeLinksPerRevision', 20, 1)).toEqual({
      quota: 'activeLinksPerRevision',
      limit: 20,
    })
  })
})
