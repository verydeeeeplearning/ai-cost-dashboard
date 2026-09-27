export interface VerifiedProfile {
  readonly verifiedEmail: string | null
  readonly displayName: string | null
}

/** 확인된 기본 이메일을 신원 공급자에서 다시 조회한다. */
export interface IdentityProvider {
  verifiedProfile(clerkUserId: string): Promise<VerifiedProfile>
}
