import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createIngestionRoutes } from '@/infrastructure/http/routes/ingestion-api'
import { RegisteredSourceConnectors } from '@/infrastructure/ingestion/registered-source-connectors'
import { DrizzleIngestionRepository } from '@/infrastructure/db/repositories/ingestion-repository'
import { callRoute } from '../../support/http'
import { ManualClock } from '../../support/ingestion-fakes'
import { createProjectHttpFixture, HTTP_NOW } from '../../support/project-http'
import { USER_ID } from '../../support/platform-db'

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
        'select raw_bytes from source_evidence where run_id=$1',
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
          'select raw_hash,raw_bytes from source_evidence where run_id=$1',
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
