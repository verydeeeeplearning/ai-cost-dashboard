import { sql, type SQL } from 'drizzle-orm'
import type { DatabaseHealth } from '@/application/platform/ports/database-health'

/** SQL을 실행하는 Drizzle 인스턴스의 최소 형식이다. node-postgres와 PGlite 인스턴스가 모두 만족한다. */
export interface SqlExecutor {
  execute(query: SQL): Promise<unknown>
}

/**
 * DB에 SELECT 1을 실행해 응답을 확인한다. 제한 시간을 넘으면, 질의가 끝나기를 기다리지 않고, unavailable을 반환한다.
 * 오류 내용은 상태 확인 응답에 포함하지 않는다.
 */
export class DrizzleDatabaseHealth implements DatabaseHealth {
  constructor(private readonly executor: SqlExecutor) {}

  async check(timeoutMs: number): Promise<'ok' | 'unavailable'> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('health check timeout')), timeoutMs)
    })
    try {
      await Promise.race([this.executor.execute(sql`select 1`), timeout])
      return 'ok'
    } catch {
      return 'unavailable'
    } finally {
      clearTimeout(timer)
    }
  }
}
