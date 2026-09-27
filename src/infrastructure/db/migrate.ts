import { join } from 'node:path'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { migrate as migrateWithNodePostgres } from 'drizzle-orm/node-postgres/migrator'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { migrate as migrateWithPglite } from 'drizzle-orm/pglite/migrator'

/**
 * 마이그레이션 폴더의 기본 위치다. 배포 절차, 로컬 DB 스크립트, 테스트는 모두 저장소 최상위 폴더에서 실행하므로, 같은
 * 폴더(drizzle/)의 파일을 적용한다.
 */
export function defaultMigrationsFolder(): string {
  return join(process.cwd(), 'drizzle')
}

/**
 * 운영과 미리보기 DB(Neon)에 마이그레이션을 적용한다. 직접 연결 주소(DATABASE_URL_UNPOOLED)로 만든 인스턴스를 사용하고,
 * 적용 기록은 drizzle.__drizzle_migrations에 남는다. 이미 적용한 파일은 다시 적용하지 않는다.
 */
export async function migrateNodePostgres(
  db: NodePgDatabase,
  migrationsFolder: string = defaultMigrationsFolder(),
): Promise<void> {
  await migrateWithNodePostgres(db, { migrationsFolder })
}

/** 테스트와 로컬 개발의 PGlite DB에 같은 마이그레이션 파일을 적용한다. */
export async function migratePglite(
  db: PgliteDatabase,
  migrationsFolder: string = defaultMigrationsFolder(),
): Promise<void> {
  await migrateWithPglite(db, { migrationsFolder })
}
