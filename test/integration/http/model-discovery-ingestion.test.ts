import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createIngestionRoutes } from '@/infrastructure/http/routes/ingestion-api'
import { RegisteredSourceConnectors } from '@/infrastructure/ingestion/registered-source-connectors'
import { DrizzleIngestionRepository } from '@/infrastructure/db/repositories/ingestion-repository'
import { callRoute } from '../../support/http'
import { ManualClock } from '../../support/ingestion-fakes'
import { createProjectHttpFixture, HTTP_NOW } from '../../support/project-http'
import { USER_ID, ORG_ID } from '../../support/platform-db'

describe('저장한 무료 원문에서 HTTP·DB까지 연결한 신규 모델 발견', () => {
  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    f.setActor({
      kind: 'user',
      userId: USER_ID,
      verifiedEmail: null,
      memberships: [],
      platformRoles: ['price_publisher'],
    })
  })
  afterEach(async () => f.database.close())

  it('무료 AA 조직 출처를 예약 수집하고 같은 날짜의 완료 실행을 재사용하며 계약 가격과 공개 포인터를 유지한다', async () => {
    const sourceId = randomUUID(),
      contractId = randomUUID()
    await f.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours)
      values ($1,'model_performance',$3,$4,'artificial-analysis-free','artificial-analysis-free/1',true,24),($2,'price',$3,$4,'openrouter-models','openrouter-models/2',true,24)`,
      [sourceId, contractId, 'org:' + ORG_ID, ORG_ID],
    )
    const before = (
      await f.database.client.query(
        'select current_release_id,generation from catalog_release_heads',
      )
    ).rows
    let calls = 0
    const routes = createIngestionRoutes({
      ...f.deps,
      clock: new ManualClock(HTTP_NOW.getTime()),
      cron: { secret: 'fixture-cron-only', production: true, enabled: true },
      connectors: new RegisteredSourceConnectors({
        lookup: async () => ['20.1.1.1'],
        now: () => HTTP_NOW,
        env: { ARTIFICIAL_ANALYSIS_API_KEY: 'fixture-key-only' },
        fetch: async () => {
          calls++
          return new Response(
            JSON.stringify({
              tier: 'free',
              intelligence_index_version: 4.3,
              pagination: { page: 1, page_size: 200, total_pages: 1, has_more: false },
              data: [
                {
                  id: '10000000-0000-4000-8000-000000000001',
                  name: '예약 수집 시험 모델',
                  slug: 'fixture',
                  release_date: null,
                  model_creator: {
                    id: '20000000-0000-4000-8000-000000000001',
                    name: '시험 제작사',
                  },
                  evaluations: { artificial_analysis_intelligence_index: 42.7 },
                  pricing: {},
                  performance: {},
                },
              ],
            }),
          )
        },
      }),
    })
    const collect = () =>
      callRoute(
        routes.I6,
        new Request('https://example.test/api/internal/ingestion/daily', {
          headers: { Authorization: 'Bearer fixture-cron-only' },
        }),
      )
    const first = await collect(),
      again = await collect()
    expect(first).toMatchObject({
      status: 200,
      body: { runs: [{ sourceId, status: 'completed', outcome: 'executed' }] },
    })
    expect(again).toMatchObject({
      status: 200,
      body: { runs: [{ sourceId, status: 'completed', outcome: 'already_completed' }] },
    })
    expect(calls).toBe(1)
    const run = (
      await f.database.client.query<{ id: string; model_mapping_alias_ids: string[] }>(
        'select id,model_mapping_alias_ids from ingestion_runs where source_id=$1',
        [sourceId],
      )
    ).rows[0]!
    expect(run.model_mapping_alias_ids).toEqual([])
    const candidates = await new DrizzleIngestionRepository(f.database.db).listCandidates(run.id)
    expect(candidates.map((row) => row.kind).toSorted()).toEqual(['model', 'model_performance'])
    expect(candidates.every((row) => row.state === 'pending')).toBe(true)
    expect(candidates.find((row) => row.kind === 'model_performance')?.issues).toContainEqual(
      expect.objectContaining({ code: 'MODEL_UNRESOLVED' }),
    )
    expect(
      (
        await f.database.client.query('select id from ingestion_runs where source_id=$1', [
          contractId,
        ])
      ).rows,
    ).toEqual([])
    expect((await f.database.client.query('select * from model_performance_heads')).rows).toEqual(
      [],
    )
    expect(
      (
        await f.database.client.query(
          'select current_release_id,generation from catalog_release_heads',
        )
      ).rows,
    ).toEqual(before)
    await expect(
      new DrizzleIngestionRepository(f.database.db).scheduledModelMappings(randomUUID()),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('Epoch ZIP에서 모델 발견과 성능 후보를 각각 저장하고 가격 포인터를 변경하지 않는다', async () => {
    const bytes = readFileSync('test/support/epoch/benchmark-data-sample.zip')
    const sourceId = randomUUID()
    await f.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
      values ($1,'model_performance','public','epoch-model-performance','epoch-model-performance/1',true,24)`,
      [sourceId],
    )
    const before = (
      await f.database.client.query(
        'select current_release_id,generation from catalog_release_heads',
      )
    ).rows
    const routes = createIngestionRoutes({
      ...f.deps,
      clock: new ManualClock(HTTP_NOW.getTime()),
      cron: { secret: null, production: false, enabled: false },
      connectors: new RegisteredSourceConnectors({
        lookup: async () => ['93.184.216.34'],
        now: () => HTTP_NOW,
        fetch: async () =>
          new Response(new Uint8Array(bytes), {
            status: 200,
            headers: { 'content-type': 'application/zip' },
          }),
      }),
    })
    const result = await callRoute(
      routes.I2,
      f.request('/api/ingestion/runs', 'POST', { sourceId }),
    )
    expect(result.status).toBe(201)
    const runId = (result.body as { runId: string }).runId
    const candidates = await new DrizzleIngestionRepository(f.database.db).listCandidates(runId)
    expect(candidates.some((row) => row.kind === 'model')).toBe(true)
    const performance = candidates.filter((row) => row.kind === 'model_performance')
    expect(performance.length).toBeGreaterThan(0)
    expect(
      performance.every((row) => row.issues.some(({ code }) => code === 'MODEL_UNRESOLVED')),
    ).toBe(true)
    expect(
      performance.every(
        (row) => row.payload.rawHash === createHash('sha256').update(bytes).digest('hex'),
      ),
    ).toBe(true)
    const raw = (
      await f.database.client.query<{ raw_bytes: Uint8Array }>(
        'select coalesce(e.raw_bytes,b.raw_bytes) as raw_bytes from source_evidence e left join source_evidence_blobs b on b.scope_key=e.scope_key and b.raw_hash=e.raw_blob_hash where e.run_id=$1',
        [runId],
      )
    ).rows[0]!
    expect(Buffer.from(raw.raw_bytes)).toEqual(bytes)
    expect(
      (
        await f.database.client.query(
          'select current_release_id,generation from catalog_release_heads',
        )
      ).rows,
    ).toEqual(before)
  })

  it.each([
    [
      'openrouter-models',
      'price',
      'openrouter-models/2',
      'test/support/ingestion/openrouter-models.json',
      25,
    ],
    [
      'models-dev-api',
      'model',
      'models-dev-models/1',
      'test/support/ingestion/aggregators/models-dev.json',
      15,
    ],
  ] as const)(
    '%s의 모델을 가격과 별도로 저장하고 같은 요청은 재수집하지 않는다',
    async (type, kind, version, path, count) => {
      const bytes = readFileSync(path)
      const urls: string[] = []
      const sourceId = randomUUID()
      await f.database.client.query(
        `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
      values ($1,$2,'public',$3,$4,true,24)`,
        [sourceId, kind, type, version],
      )
      const routes = createIngestionRoutes({
        ...f.deps,
        clock: new ManualClock(HTTP_NOW.getTime()),
        cron: { secret: null, production: false, enabled: false },
        connectors: new RegisteredSourceConnectors({
          lookup: async () => ['93.184.216.34'],
          now: () => HTTP_NOW,
          fetch: async (url) => {
            urls.push(url)
            return new Response(new Blob([new Uint8Array(bytes)]), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          },
        }),
      })
      const before = (
        await f.database.client.query(
          'select current_release_id,generation from catalog_release_heads',
        )
      ).rows
      const request = () =>
        callRoute(
          routes.I2,
          f.request('/api/ingestion/runs', 'POST', { sourceId }, 'model-discovery-request'),
        )
      const first = await request()
      expect(first.status).toBe(201)
      const runId = (first.body as { runId: string }).runId
      const repository = new DrizzleIngestionRepository(f.database.db)
      const candidates = await repository.listCandidates(runId)
      const models = candidates.filter((candidate) => candidate.kind === 'model')
      expect(models).toHaveLength(count)
      expect(
        models.every(
          (model) =>
            model.state === 'pending' &&
            model.payload.qualityTier === null &&
            model.payload.modelId === null,
        ),
      ).toBe(true)
      expect(
        models.every(
          (model) =>
            model.rowLocation !== '' &&
            model.issues.some(({ code }) => code === 'MODEL_UNRESOLVED'),
        ),
      ).toBe(true)
      expect((await repository.findRun(runId))!.status).toBe(
        kind === 'model' ? 'completed' : 'partial',
      )
      if (kind === 'price')
        expect((await repository.findRun(runId))!.lastErrorCode).toBe('SOURCE_LIST_INCOMPLETE')
      const evidence = (
        await f.database.client.query<{ raw_hash: string; raw_bytes: Uint8Array }>(
          'select e.raw_hash,coalesce(e.raw_bytes,b.raw_bytes) as raw_bytes from source_evidence e left join source_evidence_blobs b on b.scope_key=e.scope_key and b.raw_hash=e.raw_blob_hash where e.run_id=$1',
          [runId],
        )
      ).rows[0]!
      expect(evidence.raw_hash).toBe(createHash('sha256').update(bytes).digest('hex'))
      expect(Buffer.from(evidence.raw_bytes)).toEqual(bytes)
      expect((await request()).body).toMatchObject({ runId, duplicate: true })
      expect(urls).toHaveLength(1)
      expect(
        (
          await f.database.client.query(
            'select current_release_id,generation from catalog_release_heads',
          )
        ).rows,
      ).toEqual(before)
      if (kind === 'model')
        expect(candidates.every((candidate) => candidate.kind === 'model')).toBe(true)
    },
  )
})
