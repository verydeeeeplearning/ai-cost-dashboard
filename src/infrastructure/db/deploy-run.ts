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
import {
  loadModelSampleCatalog,
  modelSampleRelease,
} from '@/infrastructure/reference-data/bundled-model-sample'

type DeployDatabase = NodePgDatabase | PgliteDatabase

/** UC47: 번들의 같은 해시를 확인하고, 초기 포인터만 추가하며 발행·출처 설정은 유지한다. */
export async function runDatabaseSetup(
  database: DeployDatabase,
  migrate: () => Promise<void>,
  verifyMigrations: () => Promise<void> = async () => {},
): Promise<LoadReferenceReleaseResult> {
  await migrate()
  await verifyMigrations()
  const loader = new LoadReferenceRelease({
    store: new DrizzleReferenceReleaseStore(database),
    parser: new BundledReferenceReleaseParser(),
    hasher: new Sha256Hasher(),
  })
  const initial = valueOrThrow(
    await loader.execute({
      releaseDocument: workbookRelease,
      catalogDocument: workbookCatalog,
      isDefault: true,
    }),
  )
  const sample = valueOrThrow(
    await loader.execute({
      releaseDocument: modelSampleRelease,
      catalogDocument: await loadModelSampleCatalog(),
      isDefault: false,
    }),
  )
  const added = initial.status === 'added' || sample.status === 'added'
  return {
    ...initial,
    status: added ? 'added' : 'unchanged',
    auditAction: added ? 'reference_release.loaded' : null,
  }
}
