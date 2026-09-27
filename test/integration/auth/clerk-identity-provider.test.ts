import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ClerkIdentityProvider } from '@/infrastructure/auth/clerk-identity-provider'

const clerk = vi.hoisted(() => ({ getUser: vi.fn(), clerkClient: vi.fn() }))
vi.mock('@clerk/nextjs/server', () => ({ clerkClient: clerk.clerkClient }))

describe('Clerk 신원 공급자 어댑터', () => {
  beforeEach(() => {
    clerk.getUser.mockReset()
    clerk.clerkClient.mockReset()
    clerk.clerkClient.mockResolvedValue({ users: { getUser: clerk.getUser } })
  })

  it('확인된 기본 이메일을 소문자로 반환한다', async () => {
    clerk.getUser.mockResolvedValue({
      primaryEmailAddress: {
        emailAddress: ' Owner+Test@Example.COM ',
        verification: { status: 'verified' },
      },
      fullName: '홍 길동',
    })
    const profile = await new ClerkIdentityProvider().verifiedProfile('clerk-user-1')
    expect(profile).toEqual({ verifiedEmail: 'owner+test@example.com', displayName: '홍 길동' })
    expect(clerk.getUser).toHaveBeenCalledWith('clerk-user-1')
  })

  it('기본 이메일이 확인되지 않았으면, null이다', async () => {
    clerk.getUser.mockResolvedValue({
      primaryEmailAddress: {
        emailAddress: 'unverified@example.com',
        verification: { status: 'unverified' },
      },
      fullName: null,
    })
    const profile = await new ClerkIdentityProvider().verifiedProfile('clerk-user-1')
    expect(profile).toEqual({ verifiedEmail: null, displayName: null })
  })

  it('Backend API 오류는 IDENTITY_PROVIDER_UNAVAILABLE이다', async () => {
    clerk.getUser.mockRejectedValue(new Error('backend failure'))
    await expect(new ClerkIdentityProvider().verifiedProfile('clerk-user-1')).rejects.toMatchObject(
      {
        code: 'IDENTITY_PROVIDER_UNAVAILABLE',
      },
    )
  })
})
