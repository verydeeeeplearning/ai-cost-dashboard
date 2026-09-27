import { describe, expect, it } from 'vitest'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { ClerkCurrentActor } from '@/infrastructure/auth/clerk-current-actor'
import { ClerkIdentityProvider } from '@/infrastructure/auth/clerk-identity-provider'
import { UnconfiguredCurrentActor } from '@/infrastructure/http/unconfigured-current-actor'
import { createIdentityFakes } from '../../../support/platform-identity-fakes'

describe('서버 구성 루트의 인증 어댑터 선택', () => {
  it('Clerk 설정이 없으면, 미설정 행위자 어댑터를 사용한다', () => {
    const container = createServerContainer({}, { log: () => undefined })
    const identity = container.identity(createIdentityFakes().unitOfWork)
    expect(identity.currentActor).toBeInstanceOf(UnconfiguredCurrentActor)
  })

  it('Clerk 설정이 있으면, Clerk 행위자와 신원 공급자 어댑터를 사용한다', () => {
    const container = createServerContainer(
      {
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_example',
        CLERK_SECRET_KEY: 'sk_test_example',
      },
      { log: () => undefined },
    )
    const identity = container.identity(createIdentityFakes().unitOfWork)
    expect(identity.currentActor).toBeInstanceOf(ClerkCurrentActor)
    expect(identity.identityProvider).toBeInstanceOf(ClerkIdentityProvider)
  })
})
