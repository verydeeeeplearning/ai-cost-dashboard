import { enterpriseTestArtifactDirectory } from '../../support/enterprise-test-storage'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createEnterpriseTcaRoutes } from '@/infrastructure/http/routes/enterprise-tca-api'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { enterpriseCapabilities } from '@/application/enterprise/capabilities'
import { DrizzleIdempotencyStore } from '@/infrastructure/db/repositories/idempotency-store'
import { FixedEnterprisePublicObservationReader } from '@/infrastructure/enterprise/fixed-public-observation-reader'
import { selectEnterprisePublicBenchmarkObservations } from '@/domain/enterprise/public-evidence-observation'
import { parseTcaResultDocument } from '@/infrastructure/persistence/tca-result-schema'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { createPgliteBackup, decryptBackup, restoreBackup } from '@/infrastructure/db/backup'
import type { ScenarioInput7, ResultDocument3 } from '@/application/tca/documents'
import type { TcaEvaluationRecord } from '@/application/tca/ports/tca-evaluation-repository'
import { createEnterpriseLineageFixedRecords } from '../../support/enterprise-lineage-fixed-records'
import { EVIDENCE_TIME } from '../../support/enterprise-evidence'
import { callRoute, type RouteHandler } from '../../support/http'

describe('공개 p99의 TC HTTP·동일 transaction 저장·불변 복원', () => {
  let f: Awaited<ReturnType<typeof createEnterpriseLineageFixedRecords>>
  let original: Awaited<ReturnType<typeof f.saveRecords>>
  let originalSnapshot: Awaited<ReturnType<typeof f.snapshot>>
  let routes: ReturnType<typeof createEnterpriseTcaRoutes>
  let scenario: ScenarioInput7
  let record: TcaEvaluationRecord
  const host = 'http://localhost:3000'
  beforeAll(async () => {
    f = await createEnterpriseLineageFixedRecords()
    original = await f.saveRecords(true)
    originalSnapshot = await f.snapshot()
    const parsed = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:5576/synthetic_fixture?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!parsed.ok) throw new Error('합성 설정')
    const publicObservations = new FixedEnterprisePublicObservationReader()
    const fixed = await publicObservations.readFixed('inferencex-observed-2026-10-05')
    if (!fixed) throw new Error('공개 고정 표본')
    const target = { model: 'dsv4', inputTokens: 8192, outputTokens: 1024 }
    const row = selectEnterprisePublicBenchmarkObservations(fixed.rows, target).selected[0]!
    scenario = {
      ...original.record.document.scenario,
      tca: {
        ...original.record.document.scenario.tca,
        publicTailLatency: {
          revisionId: fixed.revisionId,
          normalizedHash: fixed.normalizedHash,
          rowId: row.id,
          ...target,
          limits: { ttft: { value: '800', unit: 'ms' }, itl: { value: '70', unit: 'ms' } },
        },
      },
    }
    routes = createEnterpriseTcaRoutes({
      config: parsed.config,
      requestId: randomUUID,
      now: () => 0,
      requestNow: () => new Date(EVIDENCE_TIME),
      log: () => {},
      currentActor: { current: async () => f.actor },
      unitOfWork: f.uow,
      currentAccess: f.currentAccess,
      ids: f.deps.ids,
      hasher: f.deps.hasher,
      publicObservations,
      capabilities: enterpriseCapabilities({ tca: true }),
      idempotency: {
        unitOfWork: f.uow,
        store: new DrizzleIdempotencyStore(f.database.db),
        hasher: f.deps.hasher,
      },
    })
  }, 120000)
  afterAll(async () => {
    if (f && record) {
      const artifactDirectory = enterpriseTestArtifactDirectory('tca-public-tail')
      await mkdir(artifactDirectory, { recursive: true })
      const stored = await f.database.client.query(
        'select document::text,input_hash,result_hash,fingerprint from tca_evaluations where id=$1',
        [record.id],
      )
      await writeFile(
        artifactDirectory + '/durable-record.json',
        JSON.stringify(
          {
            dataDir: f.dataDir,
            kind: 'actual isolated memory PGlite + HTTP factory + synthetic actor; customer deferred',
            record,
            stored: stored.rows[0],
            originalFixedRecordId: original.record.id,
            originalSqlJsonUnchanged: (await f.snapshot()).raw === originalSnapshot.raw,
            publicData:
              'actual frozen InferenceX row; normalized rawRowCanonicalJson; rawBytesHash null; rights unconfirmed',
          },
          null,
          2,
        ) + '\n',
      )
    }
    await f?.database.close()
  })
  function call(handler: RouteHandler, suffix: string, body?: unknown, key = randomUUID()) {
    const path = `/api/organizations/${f.scope.organizationId}/enterprise/tca-evaluations${suffix}`
    return callRoute(
      handler,
      new Request(
        host + path,
        body === undefined
          ? undefined
          : {
              method: 'POST',
              headers: {
                Origin: host,
                Authorization: 'Bearer synthetic-fixture',
                'Content-Type': 'application/json',
                'Idempotency-Key': key,
              },
              body: JSON.stringify(body),
            },
      ),
      {
        organizationId: f.scope.organizationId,
        ...(handler === routes.tcaRead ? { runId: record.id } : {}),
      },
    )
  }
  it('154→64/90 중 같은 고정 공개 행을 preview·확정·재전송·GET·CSV에 연결하고 비용·업무 분모를 유지한다', async () => {
    const preview = await call(routes.tcaPreview, '/preview', { scenario })
    expect(preview.status).toBe(200)
    const document = preview.body as ResultDocument3
    expect(document.result.publicTailLatency).toMatchObject({
      evaluation: { status: 'undetermined' },
      jointSuccessRate: null,
      customerQualityConfirmed: false,
    })
    const key = randomUUID(),
      body = { scenario, previewFingerprint: document.fingerprint }
    const saved = await call(routes.tcaFreeze, '', body, key)
    expect(saved.status).toBe(201)
    record = saved.body as TcaEvaluationRecord
    expect(record.document).toEqual(document)
    const replay = await call(routes.tcaFreeze, '', body, key)
    expect(replay.status).toBe(201)
    expect(replay.body).toEqual(record)
    const read = await call(routes.tcaRead, `/${record.id}?dataMode=demo`)
    expect(read.status).toBe(200)
    expect(read.headers.get('cache-control')).toBe('private, no-store')
    expect(read.body).toMatchObject({ access: 'available', document })
    const csv = await routes.tcaExport(
      new Request(
        host +
          `/api/organizations/${f.scope.organizationId}/enterprise/tca-evaluations/${record.id}/export`,
        {
          method: 'POST',
          headers: {
            Origin: host,
            Authorization: 'Bearer synthetic-fixture',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            dataMode: 'demo',
            expectedFingerprint: document.fingerprint,
            projection: 'full',
          }),
        },
      ),
      { params: Promise.resolve({ organizationId: f.scope.organizationId, runId: record.id }) },
    )
    expect(csv.status).toBe(200)
    expect(await csv.text()).toContain('publicTailStatus')
    expect(record.document.result.total).toEqual(original.record.document.result.total)
    expect(record.document.result.unitCost).toEqual(original.record.document.result.unitCost)
    expect(record.document.result.outcome).toEqual(original.record.document.result.outcome)
    expect((await f.snapshot()).raw).toBe(originalSnapshot.raw)
  }, 120000)
  it('한도 개정은 새 실행을 만들며 wrong fixed hash·행·mode를 거부하고 과거 문서와 감사 건수를 보존한다', async () => {
    const before = canonicalJson(record.document)
    const changed = {
      ...scenario,
      tca: {
        ...scenario.tca,
        publicTailLatency: {
          ...scenario.tca.publicTailLatency!,
          limits: {
            ttft: { value: '1', unit: 's' as const },
            itl: { value: '0.08', unit: 's' as const },
          },
        },
      },
    }
    const preview = await call(routes.tcaPreview, '/preview', { scenario: changed })
    expect(preview.status).toBe(200)
    const saved = await call(routes.tcaFreeze, '', {
      scenario: changed,
      previewFingerprint: (preview.body as ResultDocument3).fingerprint,
    })
    expect(saved.status).toBe(201)
    expect((saved.body as TcaEvaluationRecord).document.inputHash).not.toBe(
      record.document.inputHash,
    )
    expect(
      canonicalJson(
        (await f.uow.readSnapshot((tx) => tx.tcaEvaluations.getById(f.scope, record.id)))!.document,
      ),
    ).toBe(before)
    const wrong = (fields: Record<string, unknown>) =>
      call(routes.tcaPreview, '/preview', {
        scenario: {
          ...scenario,
          tca: {
            ...scenario.tca,
            publicTailLatency: { ...scenario.tca.publicTailLatency, ...fields },
          },
        },
      })
    expect((await wrong({ normalizedHash: 'a'.repeat(64) })).status).toBe(409)
    expect((await wrong({ rowId: 'not-in-selected-cohort' })).status).toBe(422)
    expect((await wrong({ rawRowCanonicalJson: '{}' })).status).toBe(422)
    expect((await call(routes.tcaRead, `/${record.id}?dataMode=customer`)).status).toBe(404)
    expect(
      (await f.database.client.query('select count(*)::int as count from tca_evaluations')).rows,
    ).toEqual([{ count: 3 }])
  }, 120000)
  it('자기일치 source 위조는 strict DB reader가 거부하고 실제 암호화 backup 복원은 고정 원장을 대사한다', async () => {
    const source = {
      ...record.document.result.publicTailLatency!.source,
      sourceLocation: 'https://example.invalid/forged-source',
    }
    const result = {
      ...record.document.result,
      publicTailLatency: { ...record.document.result.publicTailLatency!, source },
    }
    const inputManifest = {
      ...record.document.inputManifest,
      publicTailLatency: { ...record.document.inputManifest.publicTailLatency!, source },
    }
    const inputHash = await f.deps.hasher.sha256Hex(canonicalJson(inputManifest))
    const resultHash = await f.deps.hasher.sha256Hex(canonicalJson(result))
    const fingerprint = await f.deps.hasher.sha256Hex(
      canonicalJson({
        engineVersion: record.document.engineVersion,
        engineArtifactHash: record.document.engineArtifactHash,
        policyVersion: record.document.policyVersion,
        inputHash,
        resultHash,
      }),
    )
    const document = {
      ...record.document,
      inputManifest,
      result,
      inputHash,
      resultHash,
      fingerprint,
    }
    expect(parseTcaResultDocument(document)).toEqual(document)
    await expect(
      f.uow.writeSnapshot((tx) =>
        tx.tcaEvaluations.insert({ ...record, id: randomUUID(), document }),
      ),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
    expect(
      (await f.database.client.query('select count(*)::int as count from tca_evaluations')).rows,
    ).toEqual([{ count: 3 }])
    const password = 'synthetic-public-tail-fixed-backup',
      backup = await createPgliteBackup(f.database.client, password)
    expect(await restoreBackup(backup, password)).toEqual(decryptBackup(backup, password).snapshot)
  }, 180000)
})
