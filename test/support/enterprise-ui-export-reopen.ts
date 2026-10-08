import { readFile, writeFile } from 'node:fs/promises'
import { resolve, relative, isAbsolute } from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { DrizzleEnterpriseReviewExportUnitOfWork } from '@/infrastructure/db/enterprise-review-export-unit-of-work'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { HmacEnterpriseReviewCursor } from '@/infrastructure/enterprise/enterprise-review-cursor'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { createEnterpriseReviewExportRoutes } from '@/infrastructure/http/routes/enterprise-review-exports-api'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import type { EnterpriseReviewExportReceipt } from '@/application/enterprise/ports/enterprise-review-export'
import { crossContext } from './enterprise-ui-export-fixture'
/** 종료한 UI 전용 DB를 다시 열고 공통 read handler로 원본 bytes를 복원한다. */
async function main() {
  const path = 'output/enterprise-ui-exports/evidence/01-pdf.json'
  const proof = JSON.parse(await readFile(path, 'utf8')) as {
    stats: { dataDirectory: string }
    extra: { pdf: { receipt: EnterpriseReviewExportReceipt } }
  }
  const owned = resolve('.data/ui-exports'),
    directory = resolve(proof.stats.dataDirectory),
    suffix = relative(owned, directory)
  assert.ok(
    suffix && !suffix.startsWith('..') && !isAbsolute(suffix),
    'UI 전용 DB 밖의 경로는 열지 않습니다.',
  )
  const client = new PGlite(directory)
  await client.waitReady
  try {
    const db = drizzle({ client }),
      unitOfWork = new DrizzleEnterpriseReviewExportUnitOfWork(db),
      hasher = new Sha256Hasher()
    const config = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:3188/postgres?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    assert.ok(config.ok)
    let rendererCalls = 0
    const routes = createEnterpriseReviewExportRoutes({
      config: config.config,
      unitOfWork,
      hasher,
      ids: { next: randomUUID },
      artifactHasher: { sha256Bytes: async (b) => createHash('sha256').update(b).digest('hex') },
      exportWriterEnabled: false,
      pdfRenderer: {
        render: async () => {
          rendererCalls++
          throw new Error('renderer disabled during reopen')
        },
      },
      cursorSigner: new HmacEnterpriseReviewCursor(new Uint8Array(32).fill(101)),
      requestId: randomUUID,
      now: () => 0,
      requestNow: () => crossContext.now,
      authorizationNow: () => crossContext.now,
      currentActor: { current: async () => crossContext.actor },
      log: () => {},
      idempotency: { unitOfWork, store: new DrizzleIdempotencyStore(db), hasher },
    })
    const counts = async () =>
      (
        await client.query(
          `select (select count(*)::int from enterprise_review_export_receipts) receipts,(select count(*)::int from enterprise_review_export_artifacts) artifacts,(select count(*)::int from audit_events) audit,(select count(*)::int from idempotency_keys where status='completed') completed_keys`,
        )
      ).rows[0]
    const before = await counts(),
      expected = proof.extra.pdf.receipt
    const base = `http://127.0.0.1:3188/api/organizations/${expected.organizationId}/enterprise/review-exports/${expected.id}?dataMode=demo`
    const context = {
      params: Promise.resolve({ organizationId: expected.organizationId, exportId: expected.id }),
    }
    const receiptResponse = await routes.receiptRead(
      new Request(base, { headers: { Authorization: 'Bearer synthetic-session' } }),
      context,
    )
    assert.equal(receiptResponse.status, 200)
    const actual = (await receiptResponse.json()) as EnterpriseReviewExportReceipt
    assert.deepEqual(actual, expected)
    const downloadResponse = await routes.download(
      new Request(base.replace('?', '/download?'), {
        headers: { Authorization: 'Bearer synthetic-session' },
      }),
      context,
    )
    assert.equal(downloadResponse.status, 200)
    assert.equal(downloadResponse.headers.get('Cache-Control'), 'private, no-store')
    const bytes = Buffer.from(await downloadResponse.arrayBuffer()),
      hash = createHash('sha256').update(bytes).digest('hex')
    assert.equal(hash, expected.contentHash)
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-')
    assert.deepEqual(bytes, await readFile('output/enterprise-ui-exports/evidence/pf-q4-full.pdf'))
    const after = await counts()
    assert.deepEqual(after, before)
    assert.equal(rendererCalls, 0)
    await writeFile('output/enterprise-ui-exports/evidence/reopened-original.pdf', bytes)
    await writeFile(
      'output/enterprise-ui-exports/evidence/reopened-original.json',
      JSON.stringify(
        {
          mode: 'actual_in_process_http_handler_pglite_reopen',
          syntheticDependency: true,
          directory,
          writerEnabled: false,
          rendererCalls,
          receipt: actual,
          status: receiptResponse.status,
          downloadStatus: downloadResponse.status,
          headers: Object.fromEntries(downloadResponse.headers),
          sha256: hash,
          byteLength: bytes.length,
          before,
          after,
        },
        null,
        2,
      ),
    )
    process.stdout.write(
      `Reopened stored PDF: ${bytes.length} bytes; receipt/hash unchanged; writer off; rendererCalls=0; counts unchanged\n`,
    )
  } finally {
    await client.close()
  }
}
void main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
