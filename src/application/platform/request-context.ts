import type { Actor } from '@/domain/platform/access/authorize'

/** 요청 시작 시 확정한 행위자, 요청 ID, 시각을 유스케이스에 전달한다. */
export interface RequestContext {
  readonly actor: Actor
  readonly requestId: string
  readonly now: Date
}
