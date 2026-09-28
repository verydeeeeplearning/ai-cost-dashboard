import { PGlite } from '@electric-sql/pglite'
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite'
import { migratePglite } from '@/infrastructure/db/migrate'

/** 테스트 하나가 사용하는 PGlite DB다. PGlite 클라이언트는 트리거와 SQL을 직접 확인할 때 사용한다. */
export interface TestDatabase {
  readonly client: PGlite
  readonly db: PgliteDatabase
  close(): Promise<void>
}

let template: Promise<PGlite> | null = null

/**
 * 마이그레이션을 적용한 템플릿 DB를 테스트 파일마다 1회 만든다. Vitest는 테스트 파일마다 모듈을 새로 불러오므로, 템플릿은
 * 같은 파일의 테스트끼리만 공유한다.
 */
function migratedTemplate(): Promise<PGlite> {
  template ??= (async () => {
    const client = new PGlite()
    await client.waitReady
    await migratePglite(drizzle({ client }))
    return client
  })()
  return template
}

/** 템플릿을 복제한 새 DB를 만든다. 복제한 DB의 변경은 다른 복제 DB에 반영되지 않는다. */
export async function createTestDatabase(onQuery?: (query: string) => void): Promise<TestDatabase> {
  const client = (await (await migratedTemplate()).clone()) as PGlite
  return {
    client,
    db: drizzle({ client, logger: onQuery ? { logQuery: (query) => onQuery(query) } : false }),
    close: () => client.close(),
  }
}
