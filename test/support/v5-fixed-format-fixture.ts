import { createHash, randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { createEnterpriseReviewFixture } from './enterprise-reviews'
import { seedReviewFixedEngines } from './enterprise-reviews-fixed-engines'
import { EnterpriseReviewExports } from '@/application/enterprise/use-cases/enterprise-review-exports'
import { DrizzleEnterpriseReviewExportUnitOfWork } from '@/infrastructure/db/enterprise-review-export-unit-of-work'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import type { EnterpriseReviewReportKind } from '@/application/enterprise/dtos/enterprise-reviews'

export const V5_EVIDENCE_DIRECTORY =
  process.env.V5_EVIDENCE_DIRECTORY ?? 'docs/operations/enterprise-ai-economics/v5-format-restore'
export const V5_BACKUP_PASSPHRASE = 'v5-isolated-synthetic-archive-only'
export const v5Hash = (bytes: Uint8Array | string) =>
  createHash('sha256').update(bytes).digest('hex')
export async function createV5FixedFixture() {
  const f = await createEnterpriseReviewFixture('demo')
  try {
    const engines = await seedReviewFixedEngines(f)
    const unitOfWork = new DrizzleEnterpriseReviewExportUnitOfWork(f.database.db)
    const dependencies = {
      ...f.dependencies,
      unitOfWork,
      ids: { next: randomUUID },
      exportWriterEnabled: true,
      artifactHasher: { sha256Bytes: async (bytes: Uint8Array) => v5Hash(bytes) },
      pdfRenderer: {
        render: async () => {
          throw new Error('CSV 시험은 PDF renderer를 호출하지 않는다.')
        },
      },
    }
    const exports = new EnterpriseReviewExports(dependencies)
    const fixed = [
      {
        kind: 'portfolio' as const,
        runId: f.frozen.id,
        fingerprint: f.frozen.document.fingerprint,
        document: f.frozen.document,
      },
      {
        kind: 'decision' as const,
        runId: f.evaluation.id,
        fingerprint: f.evaluation.document.fingerprint,
        document: f.evaluation.document,
      },
      {
        kind: 'tca' as const,
        runId: engines.tca.id,
        fingerprint: engines.tca.document.fingerprint,
        document: engines.tca.document,
      },
      {
        kind: 'economic' as const,
        runId: engines.economic.id,
        fingerprint: engines.economic.payloadHash,
        document: engines.economic.document,
      },
    ]
    async function saveCsv(kind: EnterpriseReviewReportKind) {
      const ref = fixed.find((row) => row.kind === kind)!
      const input = {
        scope: f.scope,
        kind,
        runId: ref.runId,
        expectedFingerprint: ref.fingerprint,
        projection: 'full' as const,
        logicalCommandId: randomUUID(),
        artifactFormat: 'csv' as const,
      }
      const prepared = await exports.prepare(f.context, input)
      const receipt = await exports.commit(f.context, input, prepared)
      return { receipt, input, prepared }
    }
    return {
      ...f,
      engines,
      exportDependencies: dependencies,
      exportUnitOfWork: unitOfWork,
      exports,
      fixed,
      saveCsv,
    }
  } catch (error) {
    await f.database.close()
    throw error
  }
}
/** pg_dump가 남긴 자체 시험 연결의 읽기 transaction·search_path만 정리한다. archive는 실제 production 함수 그대로다. */
export async function createV5Archive(client: PGlite) {
  try {
    return await createPgliteBackup(client, V5_BACKUP_PASSPHRASE)
  } finally {
    await client.exec('COMMIT')
    await client.exec('SET search_path TO public,drizzle')
  }
}
/** 실제 strict restore를 먼저 검증하고, 복원 후 현재 권한·writer-off 조회를 위해 같은 archive를 자체 새 메모리 DB에 유지한다. */
export async function restoreV5Retained(archive: Buffer) {
  const snapshot = await restoreBackup(archive, V5_BACKUP_PASSPHRASE)
  const payload = decryptBackup(archive, V5_BACKUP_PASSPHRASE)
  const client = new PGlite()
  try {
    await client.waitReady
    await client.exec('DROP SCHEMA public')
    await client.exec(payload.sql.replace(/^\\(?:unrestrict|restrict)\b[^\r\n]*(?:\r?\n|$)/gm, ''))
    await client.exec('COMMIT')
    await client.exec('SET search_path TO public,drizzle')
    return {
      client,
      db: drizzle({ client }),
      snapshot,
      originalSnapshot: payload.snapshot,
      close: () => client.close(),
    }
  } catch (error) {
    await client.close()
    throw error
  }
}
