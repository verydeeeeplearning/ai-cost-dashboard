import 'server-only'
import { attachDatabasePool } from '@vercel/functions'
import type { Pool } from 'pg'
import type { PlatformConfig } from '@/infrastructure/config/platform-config'
import {
  createDatabase,
  createPool,
  logPoolErrors,
  type Database,
  type PoolFactory,
} from '@/infrastructure/db/pool'

/** DB 인스턴스 요청 결과다. DB 설정이 없으면, 연결을 만들지 않고, PLATFORM_NOT_CONFIGURED를 반환한다. */
export type DatabaseResult =
  | { readonly ok: true; readonly db: Database }
  | { readonly ok: false; readonly code: 'PLATFORM_NOT_CONFIGURED' }

export interface DatabaseClientDependencies {
  /** 연결 풀 생성 함수다. createPool을 지정하지 않으면, pg의 Pool을 사용한다. */
  readonly createPool?: PoolFactory
  /**
   * 연결 풀을 Vercel 함수의 종료 처리에 연결하는 함수다. attach를 지정하지 않으면, @vercel/functions의
   * attachDatabasePool을 사용해, 함수 인스턴스가 일시 중단되기 전에 유휴 연결을 닫는다.
   */
  readonly attach?: (pool: Pool) => void
  /** 연결 풀 오류의 로그 한 줄을 기록하는 함수다. log를 지정하지 않으면, 표준 오류 출력에 기록한다. */
  readonly log?: (line: string) => void
}

export interface DatabaseClient {
  getDatabase(config: PlatformConfig): DatabaseResult
  close(): Promise<void>
}

const NOT_CONFIGURED: DatabaseResult = Object.freeze({ ok: false, code: 'PLATFORM_NOT_CONFIGURED' })

/**
 * 연결 풀을 첫 요청에서 만들고, 같은 프로세스의 다음 요청에 재사용하는 DB 클라이언트를 만든다. 연결 풀을 Proxy 객체로
 * 감싸지 않고, 일반 함수로 지연 생성한다. 설정은 프로세스 안에서 바뀌지 않으므로, 첫 요청의 설정으로 만든 풀을 유지한다.
 */
export function createDatabaseClient(
  dependencies: DatabaseClientDependencies = {},
): DatabaseClient {
  const attach = dependencies.attach ?? attachDatabasePool
  const log = dependencies.log ?? ((line: string) => console.error(line))
  let current: { readonly pool: Pool; readonly db: Database } | null = null
  return {
    getDatabase(config) {
      if (config.database === null) {
        return NOT_CONFIGURED
      }
      if (current === null) {
        const pool = createPool(config.database, dependencies.createPool)
        logPoolErrors(pool, log)
        attach(pool)
        current = { pool, db: createDatabase(pool) }
      }
      return { ok: true, db: current.db }
    },
    async close() {
      const closing = current
      current = null
      await closing?.pool.end()
    },
  }
}

const serverClient = createDatabaseClient()

/** 서버 구성 루트가 사용하는 DB 인스턴스를 반환한다. 첫 요청에서 연결 풀을 만든다. */
export function getDatabase(config: PlatformConfig): DatabaseResult {
  return serverClient.getDatabase(config)
}
