import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import { migrate as migrateWithNodePostgres } from 'drizzle-orm/node-postgres/migrator'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { migrate as migrateWithPglite } from 'drizzle-orm/pglite/migrator'

/** 마이그레이션 파일 1개의 적용 기준이다. when은 journal의 시각이고, hash는 파일 내용의 SHA-256이다. */
export interface ExpectedMigration {
  readonly tag: string
  readonly when: number
  readonly hash: string
}

/** DB의 적용 기록(drizzle.__drizzle_migrations) 1행이다. createdAt은 적용한 파일의 journal 시각이다. */
export interface AppliedMigration {
  readonly hash: string
  readonly createdAt: number
}

/** 적용 기록 조회 결과의 행이다. bigint 열은 드라이버에 따라 문자열, 숫자, BigInt로 반환된다. */
export interface AppliedMigrationRow {
  readonly hash: string
  readonly created_at: string | number | bigint
}

/** 적용 기록을 시각 순서로 조회하는 SQL이다. 배포 절차와 통합 테스트가 같은 SQL을 사용한다. */
export const APPLIED_MIGRATIONS_QUERY =
  'select hash, created_at from drizzle.__drizzle_migrations order by created_at'

/** 적용 기록 조회 결과를 적용 기록으로 변환한다. */
export function toAppliedMigrations(rows: readonly AppliedMigrationRow[]): AppliedMigration[] {
  return rows.map((row) => ({ hash: row.hash, createdAt: Number(row.created_at) }))
}

/**
 * 마이그레이션 폴더의 파일마다 적용 기준(태그, journal 시각, 해시)을 만든다. 해시는 drizzle-orm의 적용 함수가 적용 기록에
 * 저장하는 값과 같도록, drizzle-orm의 readMigrationFiles로 계산한다.
 */
export function expectedMigrations(
  migrationsFolder: string = defaultMigrationsFolder(),
): ExpectedMigration[] {
  const journal = JSON.parse(
    readFileSync(join(migrationsFolder, 'meta', '_journal.json'), 'utf8'),
  ) as { entries: readonly { tag: string; when: number }[] }
  const files = readMigrationFiles({ migrationsFolder })
  return journal.entries.map((entry) => ({
    tag: entry.tag,
    when: entry.when,
    hash: files.find((file) => file.folderMillis === entry.when)?.hash ?? '',
  }))
}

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
