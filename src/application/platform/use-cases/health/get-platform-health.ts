import type { PlatformHealthDto } from '@/application/platform/dtos/health'
import type { DatabaseHealth } from '@/application/platform/ports/database-health'

/** DB 응답 확인의 제한 시간이다. */
export const HEALTH_CHECK_TIMEOUT_MS = 2_000

const COMMIT_LENGTH = 7

export interface GetPlatformHealthDependencies {
  /** DB 응답 확인 포트다. DB 설정이 없으면, database 값은 null이다. */
  readonly database: DatabaseHealth | null
  readonly authConfigured: boolean
  readonly region: string | null
  readonly commitSha: string | null
  readonly timeoutMs?: number
}

/** U1: 설정 상태를 확인하고, DB가 제한 시간 안에 응답하는지 확인한다. 권한 확인이 없는 공개 조회다. */
export class GetPlatformHealth {
  constructor(private readonly dependencies: GetPlatformHealthDependencies) {}

  async execute(): Promise<PlatformHealthDto> {
    const { database, authConfigured, region, commitSha } = this.dependencies
    const databaseState =
      database === null
        ? 'not_configured'
        : await database.check(this.dependencies.timeoutMs ?? HEALTH_CHECK_TIMEOUT_MS)
    const commit = blankToNull(commitSha)
    return {
      status: databaseState === 'unavailable' ? 'degraded' : 'ok',
      database: databaseState,
      auth: authConfigured ? 'configured' : 'not_configured',
      region: blankToNull(region),
      commit: commit === null ? null : commit.slice(0, COMMIT_LENGTH),
    }
  }
}

function blankToNull(value: string | null): string | null {
  const trimmed = value?.trim()
  return trimmed === undefined || trimmed === '' ? null : trimmed
}
