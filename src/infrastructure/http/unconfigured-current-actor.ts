import 'server-only'
import { PlatformError } from '@/application/platform/platform-errors'
import type { CurrentActorPort } from '@/application/platform/ports/current-actor'
import type { Actor } from '@/domain/platform/access/authorize'

/** Clerk 설치 전에는 보호된 경로를 설정 누락으로 거부한다. */
export class UnconfiguredCurrentActor implements CurrentActorPort {
  async current(): Promise<Actor> {
    throw new PlatformError('PLATFORM_NOT_CONFIGURED')
  }
}
