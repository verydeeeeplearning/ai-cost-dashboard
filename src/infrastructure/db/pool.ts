import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres'
import { Pool, type PoolConfig } from 'pg'
import type { DatabaseSettings } from '@/infrastructure/config/platform-config'
import { databaseErrorLogFields, databaseLogEntries } from '@/infrastructure/db/errors'

/**
 * 사용하지 않는 연결은 5초 뒤에 닫는다. Vercel 함수 인스턴스가 유휴 연결을 오래 보유하면, Neon의 연결 수와 계산 시간을
 * 사용하기 때문이다.
 */
export const POOL_IDLE_TIMEOUT_MS = 5_000

/** 연결을 얻는 데 10초를 넘으면, 요청을 저장소 사용 불가로 처리한다. */
export const POOL_CONNECTION_TIMEOUT_MS = 10_000

/** Drizzle ORM의 DB 인스턴스다. 저장소 어댑터만 DB 인스턴스를 사용한다. */
export type Database = NodePgDatabase

/** 연결 풀 생성 함수다. 테스트는 설정 값을 확인하도록 다른 함수를 주입한다. */
export type PoolFactory = (config: PoolConfig) => Pool

/** DB 설정으로 연결 풀 설정을 만든다. */
export function poolConfigFor(settings: Pick<DatabaseSettings, 'url' | 'poolMax'>): PoolConfig {
  return {
    connectionString: settings.url,
    max: settings.poolMax,
    idleTimeoutMillis: POOL_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: POOL_CONNECTION_TIMEOUT_MS,
  }
}

/**
 * 연결 풀을 만든다. 연결 풀은 첫 질의에서 연결하므로, 만드는 시점에는 DB에 접속하지 않는다. pool.ts 모듈은 server-only를
 * 가져오지 않으므로, 배포 스크립트와 테스트도 사용할 수 있다.
 */
export function createPool(
  settings: Pick<DatabaseSettings, 'url' | 'poolMax'>,
  factory: PoolFactory = (config) => new Pool(config),
): Pool {
  return factory(poolConfigFor(settings))
}

/**
 * 연결 풀의 'error' 이벤트를 로그 한 줄로 기록한다. pg 연결 풀은 유휴 연결이 끊기면(예를 들어 Neon compute의 재시작)
 * 'error' 이벤트를 발생시키고, 수신기가 없으면 Node.js가 예외를 발생시켜 프로세스를 종료한다. 또한 오류 객체에는 연결
 * 정보(사용자 이름, 호스트)가 추가되므로, 로그에는 DB 오류 코드, 제약 이름, 테이블 이름만 기록한다.
 */
export function logPoolErrors(pool: Pool, log: (line: string) => void): void {
  pool.on('error', (error) => {
    log(
      JSON.stringify({
        event: 'db_pool_error',
        ...databaseLogEntries(databaseErrorLogFields(error)),
      }),
    )
  })
}

/** 연결 풀로 Drizzle 인스턴스를 만든다. */
export function createDatabase(pool: Pool): Database {
  return drizzle({ client: pool })
}
