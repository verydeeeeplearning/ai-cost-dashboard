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
import { createEnterpriseReviewShareRoutes } from '@/infrastructure/http/routes/enterprise-review-shares-api'
import {
  createEnterpriseReviewExportRoutes,
  type EnterpriseReviewExportApiDependencies,
} from '@/infrastructure/http/routes/enterprise-review-exports-api'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import type { EnterpriseReviewShareView } from '@/infrastructure/api-client/enterprise-review-share-api-client'
import { crossContext } from './enterprise-ui-export-fixture'

/** 자신이 정상 종료한 합성 DB만 열어 취소 상태와 원본 bytes의 영속성을 확인한다. */
async function main() {
  const proof = JSON.parse(
    await readFile('output/enterprise-local-shares/evidence/01-active.json', 'utf8'),
  )
  const directory = resolve(proof.stats.dataDirectory),
    owned = resolve('.data/ui-exports'),
    suffix = relative(owned, directory)
  assert.ok(
    suffix && !suffix.startsWith('..') && !isAbsolute(suffix),
    '자신의 합성 DB 경계 밖 경로는 열지 않습니다.',
  )
  const client = new PGlite(directory)
  await client.waitReady
  try {
    const db = drizzle({ client }),
      unitOfWork = new DrizzleEnterpriseReviewExportUnitOfWork(db),
      hasher = new Sha256Hasher()
    const parsed = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:3196/postgres?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    assert.ok(parsed.ok)
    let rendererCalls = 0
    const deps: EnterpriseReviewExportApiDependencies = {
      config: parsed.config,
      unitOfWork,
      hasher,
      ids: { next: randomUUID },
      artifactHasher: {
        sha256Bytes: async (bytes) => createHash('sha256').update(bytes).digest('hex'),
      },
      exportWriterEnabled: false,
      pdfRenderer: {
        render: async () => {
          rendererCalls++
          throw new Error('writer/renderer disabled during reopen')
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
    }
    const shares = createEnterpriseReviewShareRoutes(deps),
      exports = createEnterpriseReviewExportRoutes(deps)
    const counts = async () =>
      (
        await client.query(
          `select (select count(*)::int from enterprise_review_shares) shares,(select count(*)::int from enterprise_review_share_events) events,(select count(*)::int from enterprise_review_export_receipts) receipts,(select count(*)::int from enterprise_review_export_artifacts) artifacts,(select count(*)::int from audit_events) audit,(select count(*)::int from idempotency_keys where status='completed') completed_keys`,
        )
      ).rows[0]
    const before = await counts(),
      receipt = proof.extra.receipt,
      scope = { organizationId: receipt.organizationId, dataMode: receipt.dataMode }
    const revokedId = new URL(proof.extra.href, 'http://127.0.0.1:3196').searchParams.get(
      'shareId',
    )!
    const requestFor = (id: string, download = false) =>
      new Request(
        `http://127.0.0.1:3196/api/organizations/${scope.organizationId}/enterprise/review-shares/${id}${download ? '/download' : ''}?dataMode=${scope.dataMode}`,
        { headers: { Authorization: 'Bearer synthetic-session' } },
      )
    const paramsFor = (id: string) => ({
      params: Promise.resolve({ organizationId: scope.organizationId, shareId: id }),
    })
    const revokedResponse = await shares.read(requestFor(revokedId), paramsFor(revokedId))
    assert.equal(revokedResponse.status, 200)
    const revoked = (await revokedResponse.json()) as EnterpriseReviewShareView
    assert.ok(revoked.share.revokedAt)
    assert.equal(revoked.receipt, null)
    assert.equal(
      (await shares.download(requestFor(revokedId, true), paramsFor(revokedId))).status,
      404,
    )
    const active = (
      await client.query<{ id: string }>(
        `select s.id from enterprise_review_shares s where not exists(select 1 from enterprise_review_share_events e where e.share_id=s.id and e.action='revoked') order by s.created_at,s.id limit 1`,
      )
    ).rows[0]
    assert.ok(active)
    const activeResponse = await shares.read(requestFor(active.id), paramsFor(active.id))
    assert.equal(activeResponse.status, 200)
    const activeView = (await activeResponse.json()) as EnterpriseReviewShareView
    assert.ok(activeView.receipt)
    const sharedFile = await shares.download(requestFor(active.id, true), paramsFor(active.id))
    assert.equal(sharedFile.status, 200)
    const activeBytes = Buffer.from(await sharedFile.arrayBuffer())
    assert.equal(
      createHash('sha256').update(activeBytes).digest('hex'),
      activeView.receipt.contentHash,
    )
    const original = await exports.download(
      new Request(
        `http://127.0.0.1:3196/api/organizations/${scope.organizationId}/enterprise/review-exports/${receipt.id}/download?dataMode=${scope.dataMode}`,
        { headers: { Authorization: 'Bearer synthetic-session' } },
      ),
      { params: Promise.resolve({ organizationId: scope.organizationId, exportId: receipt.id }) },
    )
    assert.equal(original.status, 200)
    const originalBytes = Buffer.from(await original.arrayBuffer())
    assert.deepEqual(
      originalBytes,
      await readFile('output/enterprise-local-shares/evidence/shared-original.csv'),
    )
    assert.equal(createHash('sha256').update(originalBytes).digest('hex'), receipt.contentHash)
    const after = await counts()
    assert.deepEqual(after, before)
    assert.equal(rendererCalls, 0)
    await writeFile('output/enterprise-local-shares/evidence/reopened-original.csv', originalBytes)
    await writeFile(
      'output/enterprise-local-shares/evidence/reopened-shares.json',
      JSON.stringify(
        {
          mode: 'actual_pglite_reopen_production_http_mock_auth',
          directory,
          syntheticDependency: true,
          writerEnabled: false,
          rendererCalls,
          revoked,
          active: activeView,
          originalHash: receipt.contentHash,
          originalByteLength: originalBytes.length,
          before,
          after,
        },
        null,
        2,
      ),
    )
    process.stdout.write(
      'Reopened active/revoked shares and unchanged original CSV; writer off; rendererCalls=0; counts unchanged\n',
    )
  } finally {
    await client.close()
  }
}
void main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
