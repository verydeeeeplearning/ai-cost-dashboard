import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { PgliteDatabase } from 'drizzle-orm/pglite'
import { valueOrThrow } from '@/application/errors'
import {
  LoadReferenceRelease,
  type LoadReferenceReleaseResult,
} from '@/application/platform/catalog/load-reference-release'
import { DrizzleReferenceReleaseStore } from '@/infrastructure/db/repositories/reference-release-store'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { BundledReferenceReleaseParser } from '@/infrastructure/parsers/reference-release-parser'
import workbookCatalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'

type DeployDatabase = NodePgDatabase | PgliteDatabase

/** 마이그레이션과 적용 기록 확인을 마친 뒤 번들 기준정보를 적재한다. */
export async function runDatabaseSetup(
  database: DeployDatabase,
  migrate: () => Promise<void>,
  verifyMigrations: () => Promise<void> = async () => {},
): Promise<LoadReferenceReleaseResult> {
  await migrate()
  await verifyMigrations()
  return valueOrThrow(
    await new LoadReferenceRelease({
      store: new DrizzleReferenceReleaseStore(database),
      parser: new BundledReferenceReleaseParser(),
      hasher: new Sha256Hasher(),
    }).execute({
      releaseDocument: workbookRelease,
      catalogDocument: workbookCatalog,
      isDefault: true,
    }),
  )
}
