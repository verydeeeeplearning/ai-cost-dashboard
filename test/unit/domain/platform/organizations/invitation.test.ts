import { describe, expect, it } from 'vitest'
import {
  acceptInvitation,
  createInvitation,
  declineInvitation,
  isInvitationExpired,
  revokeInvitation,
} from '@/domain/platform/organizations/invitation'

const createdAt = new Date('2026-09-01T00:00:00.000Z')

function invitation() {
  return createInvitation({
    id: 'invite-1',
    organizationId: 'org-1',
    email: ' A+Clerk_Test@Example.COM ',
    roles: ['viewer'],
    createdAt,
  })
}

describe('초대 규칙', () => {
  it('생성 시각부터 7일이 지나면, 초대가 만료된다', () => {
    const subject = invitation()
    expect(subject.expiresAt.toISOString()).toBe('2026-09-08T00:00:00.000Z')
    expect(isInvitationExpired(subject, new Date('2026-09-07T23:59:59.999Z'))).toBe(false)
    expect(isInvitationExpired(subject, subject.expiresAt)).toBe(true)
    expect(() =>
      acceptInvitation(subject, 'a+clerk_test@example.com', subject.expiresAt),
    ).toThrowError(expect.objectContaining({ code: 'INVITATION_EXPIRED' }))
  })

  it('이메일의 앞뒤 공백을 제거하고, 소문자로 비교한다', () => {
    const subject = invitation()
    expect(subject.email).toBe('a+clerk_test@example.com')
    expect(acceptInvitation(subject, ' A+CLERK_TEST@EXAMPLE.COM ', createdAt).status).toBe(
      'accepted',
    )
    expect(declineInvitation(subject, ' A+CLERK_TEST@EXAMPLE.COM ').status).toBe('declined')
  })

  it('+ 뒤의 하위 주소를 제거하지 않고, 다른 이메일의 수락과 거절을 거부한다', () => {
    const subject = invitation()
    for (const change of [
      () => acceptInvitation(subject, 'a@example.com', createdAt),
      () => declineInvitation(subject, 'a@example.com'),
    ]) {
      expect(change).toThrowError(expect.objectContaining({ code: 'INVITATION_EMAIL_MISMATCH' }))
    }
  })

  it('대기 중인 초대만 수락, 거절, 취소할 수 있다', () => {
    const subject = invitation()
    const accepted = acceptInvitation(subject, subject.email, createdAt)
    const declined = declineInvitation(subject, subject.email)
    const revoked = revokeInvitation(subject)
    for (const settled of [accepted, declined, revoked]) {
      for (const change of [
        () => acceptInvitation(settled, subject.email, createdAt),
        () => declineInvitation(settled, subject.email),
        () => revokeInvitation(settled),
      ]) {
        expect(change).toThrowError(expect.objectContaining({ code: 'INVITATION_NOT_PENDING' }))
      }
    }
  })

  it('초대 역할을 정규화하고, 입력 객체는 변경하지 않는다', () => {
    const subject = createInvitation({
      id: 'invite-2',
      organizationId: 'org-1',
      email: ' test@example.com ',
      roles: ['editor', 'viewer', 'editor'],
      createdAt,
    })
    expect(subject.roles).toEqual(['editor'])
    expect(revokeInvitation(subject)).toEqual({ ...subject, status: 'revoked' })
    expect(subject.status).toBe('pending')
  })
})
