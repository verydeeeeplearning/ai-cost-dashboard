import type { Actor } from '@/domain/platform/access/authorize'

export type CurrentActor =
  Actor | { readonly kind: 'registration_required'; readonly clerkUserId: string }

/** 세션과 저장된 사용자 행에서 요청 행위자를 만든다. */
export interface CurrentActorPort {
  current(): Promise<CurrentActor>
}
