import { randomUUID } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type {
  CatalogTransactionalPorts,
  UnitOfWork,
} from '@/application/platform/ports/unit-of-work'
import type { CandidateIssue, IngestionRunStatus } from '@/application/platform/ports/ingestion'
import { ModelPerformanceReview } from '@/application/platform/use-cases/model-performance/review-model-performance'
import { CandidateModelPerformanceCompiler } from '@/infrastructure/publication/model-performance-compiler'
import { createModelPerformanceManagementRoutes } from '@/infrastructure/http/routes/model-performance-management-api'
import { callRoute } from '../../../support/http'
import { createModelPerformanceReadRoutes } from '@/infrastructure/http/routes/model-performance-api'
import { PublishedModelPerformanceRepository } from '@/infrastructure/reference-data/published-model-performance-repository'
import { DrizzleModelPerformancePublicationStore } from '@/infrastructure/db/repositories/model-performance-publication-store'
import { createServerContainer } from '@/infrastructure/config/server-container'
import { ModelSourceHealth } from '@/application/platform/use-cases/catalog/model-source-health'
import { createModelSourceHealthRoute } from '@/infrastructure/http/routes/model-source-health-api'
import { IngestionQueries } from '@/application/platform/use-cases/catalog/ingestion-queries'
import { createProjectHttpFixture, HTTP_INPUT } from '../../../support/project-http'
import { createPublicLinkApiRoutes } from '@/infrastructure/http/routes/public-link-api'
import type { SaveResultDto } from '@/application/platform/dtos/projects'
import { DrizzleRunRepository } from '@/infrastructure/db/repositories/run-repository'
import { USER_ID, ORG_ID, SECOND_ORG_ID } from '../../../support/platform-db'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { DbPipelineStateStore } from '@/infrastructure/db/repositories/pipeline-state-store'
import { defaultSourcePipelinePolicy } from '@/infrastructure/reference-data/source-pipeline-registry'
import release from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import catalog from '@/infrastructure/reference-data/catalogs/2026-06-workbook-models.json'

const context = {
  actor: {
    kind: 'user' as const,
    userId: USER_ID,
    verifiedEmail: null,
    memberships: [],
    platformRoles: ['price_publisher' as const],
  },
  requestId: 'performance-review',
  now: new Date('2026-10-01T00:00:00Z'),
}
const hash = (value: unknown) => new Sha256Hasher().sha256Hex(canonicalJson(value))

describe('성능 후보의 명시적 검토·원자 발행·철회', () => {
  it('검토한 공식 제공 종료일만 해당 경로에 연결하고 다른 지역·미검토·다른 근거의 경로를 유지한다', async () => {
    const officialSource = randomUUID(),
      officialRun = randomUUID(),
      evidence = randomUUID()
    await f.database.client.query(
      "insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours) values ($1,'price','public','deepinfra-models','deepinfra-models/2',false,24)",
      [officialSource],
    )
    await f.database.client.query(
      `insert into ingestion_runs (id,source_id,scope_key,trigger,dedup_key,parser_version,status,page_count,record_count,finished_at,request_id,created_by) values ($1::uuid,$2,'public','manual',$1::text,'deepinfra-models/2','completed',1,4,$3,'retirement-test',$4)`,
      [officialRun, officialSource, context.now, USER_ID],
    )
    await f.database.client.query(
      `insert into source_evidence (id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version) values ($1,$2,$3,'public','https://api.deepinfra.com/models/list',0,$4,$5,2,'application/json',$6,'deepinfra-models/2')`,
      [
        evidence,
        officialSource,
        officialRun,
        await new Sha256Hasher().sha256Hex('{}'),
        new TextEncoder().encode('{}'),
        context.now,
      ],
    )
    for (const [id, region, state, ref, deprecated] of [
      [
        'known',
        'seoul',
        'included',
        'https://api.deepinfra.com/models/list#known',
        String(new Date('2026-10-04T00:00:00Z').getTime() / 1000),
      ],
      ['known', 'tokyo', 'included', 'https://api.deepinfra.com/models/list#known', null],
      ['pending', 'seoul', 'pending', 'https://api.deepinfra.com/models/list#pending', '1'],
      ['other', 'seoul', 'included', 'https://example.test/other', '1'],
    ] as const) {
      const payload = {
        providerModelId: id,
        channel: 'deepinfra',
        region,
        modelId: 'kimi-k2-5',
        listingDeprecated: deprecated,
        sourceRef: ref,
      }
      await f.database.client.query(
        `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location,state) values ($1,$2,$3,$4,'public','model',$5,$6,$7::jsonb,'[]'::jsonb,'fixture', $8)`,
        [
          randomUUID(),
          officialSource,
          officialRun,
          evidence,
          id + ':' + region,
          await hash({ payload, issues: [] }),
          JSON.stringify(payload),
          state,
        ],
      )
    }
    const health = await new ModelSourceHealth(f.deps.unitOfWork).execute(context, officialSource)
    expect(
      health.paths.find((row) => row.providerModelId === 'known' && row.region === 'seoul'),
    ).toMatchObject({
      status: 'retirement_announced',
      retirementAt: '2026-10-04',
      retirementSourceRef: 'https://api.deepinfra.com/models/list#known',
    })
    expect(
      health.paths
        .filter((row) => row.region === 'tokyo' || row.providerModelId !== 'known')
        .every((row) => row.status === 'observed'),
    ).toBe(true)
    const ended = await new ModelSourceHealth(f.deps.unitOfWork).execute(
      { ...context, now: new Date('2026-10-04T00:00:00Z') },
      officialSource,
    )
    expect(
      ended.paths.find((row) => row.providerModelId === 'known' && row.region === 'seoul')?.status,
    ).toBe('retired')
    expect(ended.models).toHaveLength(catalog.models.length)
  })
  it('후보 조회도 현재 관리 권한을 확인하고 모델과 성능 종류를 보존한다', async () => {
    const queries = new IngestionQueries(f.deps.unitOfWork)
    expect((await queries.getRun(context, runId)).candidates[0]?.kind).toBe('model_performance')
    await f.database.client.query('delete from platform_roles where user_id=$1', [USER_ID])
    await expect(queries.getRun(context, runId)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(queries.listSources(context, { kind: 'public' })).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })
  it('수집 상태 HTTP는 현재 관리 권한을 검사하고 범위 변경 질의와 권한 회수를 거부한다', async () => {
    f.setActor(context.actor)
    const handler = createModelSourceHealthRoute(f.deps)
    const read = () =>
      callRoute(handler, f.request('/api/catalog/sources/' + sourceId + '/health'), { sourceId })
    const result = await read()
    expect(result.status).toBe(200)
    expect(result.headers.get('Cache-Control')).toBe('private, no-store')
    expect(
      await callRoute(
        handler,
        f.request('/api/catalog/sources/' + sourceId + '/health?scope=organization'),
        { sourceId },
      ),
    ).toMatchObject({ status: 400 })
    await f.database.client.query('delete from platform_roles where user_id=$1', [USER_ID])
    expect(await read()).toMatchObject({ status: 403 })
    f.setActor({ kind: 'anonymous' })
    expect(await read()).toMatchObject({ status: 401 })
  })
  it('완전 성공·관측·발행 시점을 구분하고 등록 모델만 성능 연결률의 분모로 사용한다', async () => {
    const before = await new ModelSourceHealth(f.deps.unitOfWork).execute(context, sourceId)
    await publish()
    const result = await new ModelSourceHealth(f.deps.unitOfWork).execute(context, sourceId)
    expect(result.lastCompleteAt).not.toBeNull()
    expect(result.lastObservedAt).not.toBeNull()
    expect(result.publishedAt).toBe(context.now.toISOString())
    expect(result.coverage.registeredModels).toBe(catalog.models.length)
    expect(result.coverage.metrics).toEqual(
      expect.arrayContaining([
        { metricId: 'eci', models: 0 },
        { metricId: 'gpqa_diamond', models: 1 },
      ]),
    )
    expect(
      result.models.find((row) => row.modelId === 'kimi-k2-5')?.performanceEvaluatedAt,
    ).toBeNull()
    expect(result.paths).toEqual([])
    expect(result.models.map((row) => row.registeredAt)).toEqual(
      before.models.map((row) => row.registeredAt),
    )
  })
  it('없는 지정 스냅숏은 404이며, 저장 범위와 성능 원문이 상충하면 내용을 반환하지 않는다', async () => {
    const missing = 'mperf-epoch-' + 'a'.repeat(64),
      published = await publish()
    const corrupt = intercepted((tx) => ({
      ...tx,
      modelPerformance: Object.assign(Object.create(tx.modelPerformance), {
        find: async () => ({
          ...published,
          payload: {
            ...published.payload,
            source: {
              ...(published.payload.source as Record<string, unknown>),
              scope: { kind: 'organization', organizationId: ORG_ID },
            },
          },
        }),
      }),
    }))
    const handlers = createModelPerformanceReadRoutes({ ...f.deps, review: corrupt })
    const absent = await callRoute(
      handlers.snapshot,
      f.request('/api/model-performance/snapshots/' + missing),
      { snapshotId: missing },
    )
    expect(absent.status).toBe(404)
    const wrong = await callRoute(
      handlers.snapshot,
      f.request('/api/model-performance/snapshots/' + published.snapshotId),
      { snapshotId: published.snapshotId },
    )
    expect(wrong.status).toBe(500)
    expect(wrong.body).not.toHaveProperty('models')
  })
  it.each([
    {
      name: '미지원 형식4',
      failure: 'unsupported',
      status: 422,
      code: 'UNSUPPORTED_SCHEMA_VERSION',
    },
    { name: '잘못된 정규 내용 해시', failure: 'hash', status: 500, code: 'INTERNAL_ERROR' },
  ])(
    '저장 발행의 본문과 상태 GET은 오류를 거부하고 현재 상태를 노출하지 않습니다: $name',
    async ({ failure, status, code }) => {
      const published = await publish()
      const invalid =
        failure === 'unsupported'
          ? { ...published, payload: { ...published.payload, schemaVersion: 4 } }
          : { ...published, contentHash: '0'.repeat(64) }
      const review = intercepted((tx) => ({
        ...tx,
        modelPerformance: Object.assign(Object.create(tx.modelPerformance), {
          find: async () => invalid,
        }),
      }))
      const handlers = createModelPerformanceReadRoutes({ ...f.deps, review })
      const path = '/api/model-performance/snapshots/' + published.snapshotId
      const params = { snapshotId: published.snapshotId }
      const body = await callRoute(handlers.snapshot, f.request(path), params)
      expect(body).toMatchObject({ status, body: { code } })
      const state = await callRoute(handlers.status, f.request(path + '/status'), params)
      expect(state).toMatchObject({ status, body: { code } })
      expect(state.body).not.toHaveProperty('current')
      expect(state.body).not.toHaveProperty('publicationId')
      expect(state.body).not.toHaveProperty('models')
      if (failure === 'unsupported')
        expect(state.body).toMatchObject({ details: { supportedVersions: [1, 2, 3] } })
      expect(state.headers.get('cache-control')).not.toContain('immutable')
    },
  )

  let f: Awaited<ReturnType<typeof createProjectHttpFixture>>
  let sourceId: string, runId: string, candidateId: string
  beforeEach(async () => {
    f = await createProjectHttpFixture()
    await f.database.client.query(
      "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment')",
      [USER_ID],
    )
    sourceId = randomUUID()
    runId = randomUUID()
    candidateId = randomUUID()
    const evidenceId = randomUUID(),
      revisionId = randomUUID(),
      aliasId = randomUUID()
    const mappingRelease = 'performance-models-' + randomUUID()
    const model = catalog.models.find((row) => row.id === 'kimi-k2-5')!
    await f.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
      values ($1,'model_performance','public','epoch-model-performance','epoch-model-performance/1',true,24)`,
      [sourceId],
    )
    await f.database.client.query(
      `insert into ingestion_runs (id,source_id,scope_key,trigger,dedup_key,parser_version,status,page_count,record_count,finished_at,request_id,created_by)
      values ($1::uuid,$2,'public','manual',$1::text,'epoch-model-performance/1','completed',1,1,now(),'performance-test',$3)`,
      [runId, sourceId, USER_ID],
    )
    const rawHash = await new Sha256Hasher().sha256Hex('{}')
    await f.database.client.query(
      `insert into source_evidence (id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
      values ($1,$2,$3,'public','https://epoch.ai/data/benchmark_data.zip',0,$4,$5,2,'application/json',now(),'epoch-model-performance/1')`,
      [evidenceId, sourceId, runId, rawHash, new TextEncoder().encode('{}')],
    )
    await f.database.client.query(
      `insert into reference_revisions (id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by)
      values ($1,'public','public','model','model:kimi-k2-5',1,$2::jsonb,$3,$4,$5)`,
      [revisionId, JSON.stringify(model), await hash(model), [evidenceId], USER_ID],
    )
    const alias = {
      sourceId,
      providerModelId: 'Kimi K2.5',
      channel: 'epoch',
      region: null,
      modelRevisionId: revisionId,
      evidenceIds: [evidenceId],
    }
    await f.database.client.query(
      `insert into model_aliases (id,source_id,provider_model_id,channel,region,model_revision_id,evidence_ids,content_hash,approved_by)
      values ($1,$2,'Kimi K2.5','epoch',null,$3,$4,$5,$6)`,
      [aliasId, sourceId, revisionId, [evidenceId], await hash(alias), USER_ID],
    )
    const document = { ...release, releaseId: mappingRelease },
      models = { ...catalog, releaseId: mappingRelease }
    const manifest = {
      schemaVersion: 2,
      source: 'bootstrap',
      releaseHash: await hash(document),
      catalogHash: await hash(models),
      referenceRevisionIds: [revisionId],
      modelRevisionIds: [revisionId],
      modelAliasIds: [aliasId],
      basePublicReleaseId: null,
      contractPolicy: null,
    }
    await f.database.client.query('begin')
    await f.database.client.query(
      `insert into reference_releases (id,scope,title,currency,price_as_of,verification,status,is_default,content,content_hash,loaded_by_source)
      values ($1,'public','고정 모델','USD','2026-10','unverified','published',false,$2::jsonb,$3,'bundle')`,
      [mappingRelease, JSON.stringify(document), manifest.releaseHash],
    )
    await f.database.client.query(
      "insert into catalog_release_manifests (release_id,scope_key,source,manifest,content_hash) values ($1,'public','bootstrap',$2::jsonb,$3)",
      [mappingRelease, JSON.stringify(manifest), await hash(manifest)],
    )
    await f.database.client.query(
      "insert into catalog_release_items (release_id,revision_id,logical_key,scope_key) values ($1,$2,'model:kimi-k2-5','public')",
      [mappingRelease, revisionId],
    )
    await f.database.client.query(
      'insert into model_catalogs (release_id,content,content_hash) values ($1,$2::jsonb,$3)',
      [mappingRelease, JSON.stringify(models), manifest.catalogHash],
    )
    await f.database.client.query('commit')
    // 실행 당시 고정 대응은 새 실행으로 생성한다. 기존 불변 실행 열은 바꾸지 않는다.
    const completed = runId
    runId = randomUUID()
    await f.database.client.query(
      `insert into ingestion_runs (id,source_id,scope_key,trigger,dedup_key,parser_version,status,page_count,record_count,finished_at,request_id,created_by,model_mapping_release_id)
      values ($1::uuid,$2,'public','manual',$1::text,'epoch-model-performance/1','completed',1,1,now(),'performance-test',$3,$4)`,
      [runId, sourceId, USER_ID, mappingRelease],
    )
    const observedEvidenceId = randomUUID()
    await f.database.client.query(
      `insert into source_evidence (id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
      select $1,source_id,$2,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version from source_evidence where run_id=$3`,
      [observedEvidenceId, runId, completed],
    )
    const payload = {
      name: 'Kimi K2.5',
      sourceModel: 'Kimi K2.5',
      sourceKey: 'epoch',
      organization: 'Moonshot',
      accessibility: 'Open weights',
      releaseDate: '2026-01-27',
      providerModelId: 'Kimi K2.5',
      channel: 'epoch',
      region: null,
      modelId: 'kimi-k2-5',
      modelRevisionId: revisionId,
      modelAliasId: aliasId,
      modelMappingReleaseId: mappingRelease,
      sourceId,
      scope: { kind: 'public' },
      parserVersion: 'epoch-model-performance/1',
      rawHash,
      scores: [{ metric: 'gpqa_diamond', value: '0.8', conditions: {} }],
    }
    await f.database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location)
      values ($1,$2,$3,$4,'public','model_performance','performance:kimi',$5,$6::jsonb,'[]'::jsonb,'benchmark:1')`,
      [
        candidateId,
        sourceId,
        runId,
        observedEvidenceId,
        await hash({ payload, issues: [] }),
        JSON.stringify(payload),
      ],
    )
  })
  afterEach(async () => f.database.close())
  const service = () =>
    new ModelPerformanceReview({ ...f.deps, compiler: new CandidateModelPerformanceCompiler() })
  const request = () => ({
    sourceId,
    runId,
    expectedHead: null,
    excluded: [],
    acknowledgedWarnings: [],
  })
  const routes = () =>
    createModelPerformanceManagementRoutes({
      ...f.deps,
      compiler: new CandidateModelPerformanceCompiler(),
    })
  const intercepted = (change: (tx: CatalogTransactionalPorts) => CatalogTransactionalPorts) =>
    new ModelPerformanceReview({
      ...f.deps,
      compiler: new CandidateModelPerformanceCompiler(),
      unitOfWork: {
        run: (work) => f.deps.unitOfWork.run((tx) => work(change(tx))),
      } as UnitOfWork<CatalogTransactionalPorts>,
    })
  const publish = async () => {
    const validation = await service().validate(context, request())
    return service().publish(context, {
      ...request(),
      validationHash: validation.validationHash,
      reviewed: true,
    })
  }
  async function freshRun(options: {
    status?: IngestionRunStatus
    cursor?: string
    unfinished?: boolean
    payload?: Record<string, unknown>
    issues?: CandidateIssue[]
    aliasIds?: readonly string[]
    recordCount?: number
  }) {
    const previousRunId = runId,
      previousCandidateId = candidateId
    runId = randomUUID()
    candidateId = randomUUID()
    await f.database.client.query(
      `insert into ingestion_runs (id,source_id,scope_key,trigger,dedup_key,parser_version,status,page_count,record_count,finished_at,request_id,created_by,model_mapping_release_id,cursor,model_mapping_alias_ids)
      select $1::uuid,source_id,scope_key,trigger,$1::text,parser_version,$2,page_count,coalesce($7,record_count),case when $4 then null else finished_at end,request_id,created_by,model_mapping_release_id,$3::jsonb,coalesce($6::uuid[],model_mapping_alias_ids) from ingestion_runs where id=$5`,
      [
        runId,
        options.status ?? 'completed',
        JSON.stringify(options.cursor ?? null),
        options.unfinished ?? false,
        previousRunId,
        options.aliasIds ?? null,
        options.recordCount ?? null,
      ],
    )
    const evidenceId = randomUUID()
    await f.database.client.query(
      `insert into source_evidence (id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
      select $1,source_id,$2,scope_key,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version from source_evidence where run_id=$3`,
      [evidenceId, runId, previousRunId],
    )
    const original = (
      await f.database.client.query<{ payload: Record<string, unknown>; issues: CandidateIssue[] }>(
        'select payload,issues from staged_records where id=$1',
        [previousCandidateId],
      )
    ).rows[0]!
    const payload = { ...original.payload, ...options.payload },
      issues = options.issues ?? original.issues
    await f.database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location)
      values ($1,$2,$3,$4,'public','model_performance','performance:kimi',$5,$6::jsonb,$7::jsonb,'benchmark:1')`,
      [
        candidateId,
        sourceId,
        runId,
        evidenceId,
        await hash({ payload, issues }),
        JSON.stringify(payload),
        JSON.stringify(issues),
      ],
    )
  }

  it('검토한 다섯 모델 중 한 모델의 새 지표만 추가되면 시스템 발행과 고정 개정을 실제 DB에 남긴다', async () => {
    const origin = (
      await f.database.client.query<{ payload: Record<string, unknown>; evidence_id: string }>(
        'select payload,evidence_id from staged_records where id=$1',
        [candidateId],
      )
    ).rows[0]!
    const extras: Record<string, unknown>[] = []
    const aliasIds = [String(origin.payload.modelAliasId)]
    for (const model of catalog.models.filter((row) => row.id !== 'kimi-k2-5').slice(0, 4)) {
      const revisionId = randomUUID(),
        aliasId = randomUUID(),
        providerModelId = `fixture-${model.id}`
      await f.database.client.query(
        "insert into reference_revisions(id,scope,scope_key,kind,logical_key,payload_version,payload,content_hash,evidence_ids,created_by) values($1,'public','public','model',$2,1,$3::jsonb,$4,$5,$6)",
        [
          revisionId,
          `model:${model.id}`,
          JSON.stringify(model),
          await hash(model),
          [origin.evidence_id],
          USER_ID,
        ],
      )
      const alias = {
        sourceId,
        providerModelId,
        channel: 'epoch',
        region: null,
        modelRevisionId: revisionId,
        evidenceIds: [origin.evidence_id],
      }
      await f.database.client.query(
        "insert into model_aliases(id,source_id,provider_model_id,channel,region,model_revision_id,evidence_ids,content_hash,approved_by) values($1,$2,$3,'epoch',null,$4,$5,$6,$7)",
        [
          aliasId,
          sourceId,
          providerModelId,
          revisionId,
          [origin.evidence_id],
          await hash(alias),
          USER_ID,
        ],
      )
      aliasIds.push(aliasId)
      extras.push({
        ...origin.payload,
        providerModelId,
        name: providerModelId,
        sourceModel: providerModelId,
        modelId: model.id,
        modelRevisionId: revisionId,
        modelAliasId: aliasId,
      })
    }
    const addExtras = async () => {
      const evidenceId = (
        await f.database.client.query<{ evidence_id: string }>(
          'select evidence_id from staged_records where id=$1',
          [candidateId],
        )
      ).rows[0]!.evidence_id
      for (const payload of extras)
        await f.database.client.query(
          "insert into staged_records(id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location) values($1,$2,$3,$4,'public','model_performance',$5,$6,$7::jsonb,'[]'::jsonb,'fixture:new-measurement')",
          [
            randomUUID(),
            sourceId,
            runId,
            evidenceId,
            `performance:${payload.modelId}`,
            await hash({ payload, issues: [] }),
            JSON.stringify(payload),
          ],
        )
      const performance = (
        await f.database.client.query<{ payload: Record<string, unknown> }>(
          'select payload from staged_records where run_id=$1 and kind=$2',
          [runId, 'model_performance'],
        )
      ).rows
      for (const { payload } of performance) {
        const model = {
          providerModelId: payload.providerModelId,
          channel: payload.channel,
          region: payload.region,
          modelId: payload.modelId,
          modelRevisionId: payload.modelRevisionId,
          modelAliasId: payload.modelAliasId,
          mappingStatus: 'resolved',
        }
        await f.database.client.query(
          "insert into staged_records(id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location) values($1,$2,$3,$4,'public','model',$5,$6,$7::jsonb,'[]'::jsonb,'fixture:model-discovery')",
          [
            randomUUID(),
            sourceId,
            runId,
            evidenceId,
            `model:${payload.modelId}`,
            await hash({ payload: model, issues: [] }),
            JSON.stringify(model),
          ],
        )
      }
    }
    await freshRun({ aliasIds, recordCount: 10 })
    await addExtras()
    const previous = await publish()
    await freshRun({
      payload: {
        scores: [
          ...(origin.payload.scores as object[]),
          { metric: 'swe_bench_verified', value: '0.7', conditions: {} },
        ],
      },
    })
    await addExtras()
    await f.database.client.query('update catalog_sources set auto_publish=true where id=$1', [
      sourceId,
    ])
    const policy = defaultSourcePipelinePolicy('epoch-model-performance')!
    await new DbPipelineStateStore(f.database.db).savePolicy(
      {
        ...policy,
        autoPublish: true,
        holdReason: null,
        rights: {
          store: true,
          publish: true,
          redistribute: true,
          offline: true,
          requiresCurrentCheck: false,
          evidence: 'fixture:reviewed-license',
          checkedAt: context.now.toISOString(),
          validUntil: null,
        },
      },
      USER_ID,
      context.now,
    )
    const published = await service().autoPublish(
      { ...context, actor: { kind: 'system', source: 'auto_publish_policy' } },
      { sourceId, runId },
    )
    expect(published.snapshotId).not.toBe(previous.snapshotId)
    expect(published).toMatchObject({
      reviewedBy: null,
      publishedBy: null,
      review: { actorSource: 'auto_publish_policy' },
    })
    expect((await service().current(context, { kind: 'public' }))[0]).toMatchObject({
      snapshotId: published.snapshotId,
      generation: 2,
    })
    expect(
      (await service().readSnapshot(context, previous.snapshotId))?.publication.contentHash,
    ).toBe(previous.contentHash)
  })

  it('자동 정책도 기존 발행 기능을 사용하며 동일 측정은 유지하고 기존 점수 정정은 보류한다', async () => {
    const first = await publish()
    await f.database.client.query('update catalog_sources set auto_publish=true where id=$1', [
      sourceId,
    ])
    const policy = defaultSourcePipelinePolicy('epoch-model-performance')!
    await new DbPipelineStateStore(f.database.db).savePolicy(
      {
        ...policy,
        autoPublish: true,
        holdReason: null,
        rights: {
          store: true,
          publish: true,
          redistribute: true,
          offline: true,
          requiresCurrentCheck: false,
          evidence: 'fixture:reviewed-license',
          checkedAt: context.now.toISOString(),
          validUntil: null,
        },
      },
      USER_ID,
      context.now,
    )
    const system = {
      ...context,
      actor: { kind: 'system' as const, source: 'auto_publish_policy' as const },
    }
    await freshRun({})
    expect((await service().autoPublish(system, { sourceId, runId })).snapshotId).toBe(
      first.snapshotId,
    )
    await freshRun({
      payload: { scores: [{ metric: 'gpqa_diamond', value: '0.81', conditions: {} }] },
    })
    await expect(service().autoPublish(system, { sourceId, runId })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'MEASUREMENT_CORRECTION_REVIEW_REQUIRED',
    })
    expect((await service().current(context, { kind: 'public' }))[0]?.snapshotId).toBe(
      first.snapshotId,
    )
  })

  it('같은 검증 내용을 검토해 발행하고 첫 발행을 null로 철회해도 과거 자료와 가격 포인터를 보존한다', async () => {
    const before = (
      await f.database.client.query(
        'select current_release_id,generation from catalog_release_heads',
      )
    ).rows
    const validation = await service().validate(context, request())
    const published = await service().publish(context, {
      ...request(),
      validationHash: validation.validationHash,
      reviewed: true,
    })
    expect(published.snapshotId).toMatch(/^mperf-epoch-/)
    await service().withdraw(context, {
      sourceId,
      publicationId: published.id,
      expectedHead: { publicationId: published.id, generation: 1 },
      replacementPublicationId: null,
      reason: '평가 조건을 다시 확인한다',
    })
    expect(
      (await service().read(context, { scope: { kind: 'public' }, publicationId: published.id }))
        .withdrawal,
    ).not.toBeNull()
    expect(
      (
        await f.database.client.query(
          'select current_publication_id,generation from model_performance_heads',
        )
      ).rows,
    ).toEqual([{ current_publication_id: null, generation: 2 }])
    expect(
      (
        await f.database.client.query(
          'select current_release_id,generation from catalog_release_heads',
        )
      ).rows,
    ).toEqual(before)
  })

  it('발행한 스냅숏 ID를 실제 HTTP와 서버 reader로 읽고 철회 상태는 캐시하지 않는다', async () => {
    const published = await publish()
    const handlers = createModelPerformanceReadRoutes({ ...f.deps, review: service() })
    const path = `/api/model-performance/snapshots/${published.snapshotId}`,
      params = { snapshotId: published.snapshotId }
    const data = await callRoute(handlers.snapshot, f.request(path), params)
    expect(data.status).toBe(200)
    expect(data.headers.get('cache-control')).toContain('immutable')
    expect(data.body).toMatchObject({
      snapshotId: published.snapshotId,
      contentHash: published.contentHash,
      models: [{ modelRevisionId: expect.any(String) }],
    })
    const repository = new PublishedModelPerformanceRepository(
      new DrizzleModelPerformancePublicationStore(f.database.db),
    )
    expect((await repository.getSnapshot(published.snapshotId)).snapshotId).toBe(
      published.snapshotId,
    )
    expect(await repository.currentSnapshotId()).toBe(published.snapshotId)
    const server = createServerContainer(
      {
        DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
        CLERK_SECRET_KEY: 'sk_test_fixture',
      },
      { database: f.database.db, log: () => undefined },
    )
    expect(
      (await server.catalog!.getCurrentCatalog.execute()).data?.modelPerformanceSnapshotId,
    ).toBe(published.snapshotId)
    expect((await server.modelPerformance.getSnapshot(published.snapshotId)).snapshotId).toBe(
      published.snapshotId,
    )
    await service().withdraw(context, {
      sourceId,
      publicationId: published.id,
      expectedHead: { publicationId: published.id, generation: 1 },
      replacementPublicationId: null,
      reason: '성능 원문을 확인한다',
    })
    expect(await repository.currentSnapshotId()).toBeNull()
    expect(
      (await server.catalog!.getCurrentCatalog.execute()).data?.modelPerformanceSnapshotId,
    ).toBeNull()
    const status = await callRoute(handlers.status, f.request(path + '/status'), params)
    expect(status.headers.get('cache-control')).toContain('no-store')
    expect(status.body).toMatchObject({
      snapshotId: published.snapshotId,
      current: false,
      withdrawal: { reason: '성능 원문을 확인한다' },
    })
    expect((await callRoute(handlers.snapshot, f.request(path), params)).body).toEqual(data.body)
  })

  it('검토 뒤 후보가 추가되면 기존 검증 해시로 발행하지 않는다', async () => {
    const validation = await service().validate(context, request())
    await f.database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location)
      select $1,source_id,run_id,evidence_id,scope_key,kind,'performance:another',content_hash,payload,issues,'benchmark:2' from staged_records where id=$2`,
      [randomUUID(), candidateId],
    )
    await expect(
      service().publish(context, {
        ...request(),
        validationHash: validation.validationHash,
        reviewed: true,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_STALE' })
    expect(
      (await f.database.client.query('select id from model_performance_publications')).rows,
    ).toEqual([])
  })

  it('검토 표시와 같은 검증 해시가 모두 있어야 발행한다', async () => {
    const validation = await service().validate(context, request())
    await expect(
      service().publish(context, {
        ...request(),
        validationHash: validation.validationHash,
        reviewed: false,
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(
      service().publish(context, { ...request(), validationHash: 'f'.repeat(64), reviewed: true }),
    ).rejects.toMatchObject({ code: 'VALIDATION_STALE' })
  })

  it('발행한 모델의 지표 수를 원문 전체 행 수로 표시하지 않는다', async () => {
    await freshRun({ payload: { sourceRows: { eci: 270, benchmarks: 2844 } } })
    const review = service()
    const validation = await review.validate(context, request())
    const published = await review.publish(context, {
      ...request(),
      validationHash: validation.validationHash,
      reviewed: true,
    })
    expect(published.review.sourceMetadata).toMatchObject({
      request: { rows: { eci: 270, benchmarks: 2844 } },
      rowCountBasis: 'source_archive',
    })
  })

  it.each(['partial', 'failed', 'running'] as const)(
    '%s 실행을 완전 성능 자료로 발행하지 않는다',
    async (status) => {
      await freshRun({ status, unfinished: status === 'running' })
      await expect(service().validate(context, request())).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      })
    },
  )

  it('완료 상태라도 다음 페이지가 남거나 종료 시각이 없으면 발행하지 않는다', async () => {
    await freshRun({ cursor: 'page:2' })
    await expect(service().validate(context, request())).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    const unfinished = intercepted((tx) => ({
      ...tx,
      ingestion: Object.assign(Object.create(tx.ingestion), {
        findRun: async (id: string) => ({
          ...(await tx.ingestion.findRun(id))!,
          cursor: null,
          finishedAt: null,
        }),
      }),
    }))
    await expect(unfinished.validate(context, request())).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
  })

  it('실행과 원문·후보의 출처·파서·범위를 다시 확인한다', async () => {
    const review = intercepted((tx) => ({
      ...tx,
      ingestion: Object.assign(Object.create(tx.ingestion), {
        listEvidence: async (id: string) =>
          (await tx.ingestion.listEvidence(id)).map((row) => ({
            ...row,
            parserVersion: 'other-parser',
          })),
      }),
    }))
    await expect(review.validate(context, request())).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
    await expect(
      service().validate(context, { ...request(), sourceId: randomUUID() }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('다른 실행의 후보가 목록에 섞여도 발행하지 않는다', async () => {
    const review = intercepted((tx) => ({
      ...tx,
      ingestion: Object.assign(Object.create(tx.ingestion), {
        listCandidates: async (id: string) =>
          (await tx.ingestion.listCandidates(id)).map((row) => ({ ...row, runId: randomUUID() })),
      }),
    }))
    await expect(review.validate(context, request())).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })

  it('발행한 대응에 없는 별칭과 후보 내용 해시 변조를 거부한다', async () => {
    const unmapped = intercepted((tx) => ({
      ...tx,
      ingestion: Object.assign(Object.create(tx.ingestion), {
        modelMappings: async () => [],
      }),
    }))
    await expect(unmapped.validate(context, request())).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    const corrupted = intercepted((tx) => ({
      ...tx,
      ingestion: Object.assign(Object.create(tx.ingestion), {
        listCandidates: async (id: string) =>
          (await tx.ingestion.listCandidates(id)).map((row) => ({
            ...row,
            contentHash: 'a'.repeat(64),
          })),
      }),
    }))
    await expect(corrupted.validate(context, request())).rejects.toMatchObject({
      code: 'INTEGRITY_VIOLATION',
    })
  })

  it('검토 후 발행 권한이 회수되면 낡은 행위자 권한으로 발행하지 않는다', async () => {
    const validation = await service().validate(context, request())
    await f.database.client.query('delete from platform_roles where user_id=$1', [USER_ID])
    await expect(
      service().publish(context, {
        ...request(),
        validationHash: validation.validationHash,
        reviewed: true,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      service().publish(
        { ...context, actor: { kind: 'system', source: 'auto_publish_policy' } },
        { ...request(), validationHash: validation.validationHash, reviewed: true },
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  })

  it('동시 발행은 한 번만 포인터를 변경하고 같은 내용 재확인은 중복 발행하지 않는다', async () => {
    const validation = await service().validate(context, request())
    const input = { ...request(), validationHash: validation.validationHash, reviewed: true }
    const attempts = await Promise.allSettled([
      service().publish(context, input),
      service().publish(context, input),
    ])
    expect(attempts.filter((row) => row.status === 'fulfilled')).toHaveLength(1)
    expect(attempts.find((row) => row.status === 'rejected')).toMatchObject({
      reason: { code: 'REVISION_CONFLICT' },
    })
    const published = (
      attempts.find((row) => row.status === 'fulfilled') as PromiseFulfilledResult<
        Awaited<ReturnType<ModelPerformanceReview['publish']>>
      >
    ).value
    const same = { ...request(), expectedHead: { publicationId: published.id, generation: 1 } }
    const repeated = await service().validate(context, same)
    expect(
      (
        await service().publish(context, {
          ...same,
          validationHash: repeated.validationHash,
          reviewed: true,
        })
      ).id,
    ).toBe(published.id)
    expect(
      (await f.database.client.query('select id from model_performance_publications')).rows,
    ).toHaveLength(1)
  })

  it('감사 저장 실패는 성능 개정·발행·포인터·후보 상태를 모두 롤백한다', async () => {
    const review = intercepted((tx) => ({
      ...tx,
      audit: Object.assign(Object.create(tx.audit), {
        append: async () => {
          throw new Error('감사 저장 실패')
        },
      }),
    }))
    const validation = await review.validate(context, request())
    await expect(
      review.publish(context, {
        ...request(),
        validationHash: validation.validationHash,
        reviewed: true,
      }),
    ).rejects.toThrow('감사 저장 실패')
    expect(
      (
        await f.database.client.query(
          "select id from reference_revisions where kind='model_performance'",
        )
      ).rows,
    ).toEqual([])
    expect(
      (await f.database.client.query('select id from model_performance_publications')).rows,
    ).toEqual([])
    expect(
      (await f.database.client.query('select source_id from model_performance_heads')).rows,
    ).toEqual([])
    expect(
      (await f.database.client.query('select state from staged_records where id=$1', [candidateId]))
        .rows,
    ).toEqual([{ state: 'pending' }])
  })

  it('자기 자신과 없는 대체 자료로 철회하면 기존 현재 포인터를 보존한다', async () => {
    const published = await publish()
    const input = {
      sourceId,
      publicationId: published.id,
      expectedHead: { publicationId: published.id, generation: 1 },
      reason: '원문을 확인한다',
    }
    for (const replacementPublicationId of [published.id, randomUUID()])
      await expect(
        service().withdraw(context, { ...input, replacementPublicationId }),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(
      (
        await f.database.client.query(
          'select current_publication_id,generation from model_performance_heads',
        )
      ).rows,
    ).toEqual([{ current_publication_id: published.id, generation: 1 }])
    await service().withdraw(context, { ...input, replacementPublicationId: null })
    await service().withdraw(context, { ...input, replacementPublicationId: null })
    expect(
      (await f.database.client.query('select publication_id from model_performance_withdrawals'))
        .rows,
    ).toHaveLength(1)
  })

  it('모든 경고를 같은 후보·코드·필드로 확인해야 발행한다', async () => {
    await freshRun({
      issues: [{ code: 'SOURCE_DATE_UNKNOWN', field: 'releaseDate', severity: 'warning' }],
    })
    const validation = await service().validate(context, request())
    await expect(
      service().publish(context, {
        ...request(),
        validationHash: validation.validationHash,
        reviewed: true,
      }),
    ).rejects.toMatchObject({ code: 'WARNING_ACKNOWLEDGEMENT_REQUIRED' })
    expect(
      (
        await service().publish(context, {
          ...request(),
          validationHash: validation.validationHash,
          reviewed: true,
          acknowledgedWarnings: validation.warnings,
        })
      ).id,
    ).toEqual(expect.any(String))
  })

  it.each([
    {
      payload: { modelId: null, modelAliasId: null, modelRevisionId: null },
      issues: [
        { code: 'MODEL_UNRESOLVED', field: 'providerModelId', severity: 'blocking' as const },
      ],
      reason: '대응 근거를 확인하지 못했다',
    },
    {
      payload: { scores: [] },
      issues: [
        { code: 'MODEL_PERFORMANCE_MISSING', field: 'scores', severity: 'warning' as const },
      ],
      reason: '원문에 평가 지표가 없다',
    },
  ])(
    '미대응·지표 없음은 명시적인 제외 사유와 함께 보존한다',
    async ({ payload, issues, reason }) => {
      await freshRun({ payload, issues })
      await expect(service().validate(context, request())).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      })
      const input = { ...request(), excluded: [{ candidateId, reason }] }
      const validation = await service().validate(context, input)
      const published = await service().publish(context, {
        ...input,
        validationHash: validation.validationHash,
        reviewed: true,
      })
      expect(published.payload.sourceExclusions).toEqual([
        expect.objectContaining({ note: reason }),
      ])
      expect(published.payload.models).toEqual([])
    },
  )

  it('정상 후보나 손상한 점수를 임의 제외해 통과시키지 않는다', async () => {
    await expect(
      service().validate(context, {
        ...request(),
        excluded: [{ candidateId, reason: '임의 제외' }],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await freshRun({
      payload: { scores: [{ metric: 'gpqa_diamond', value: '2', conditions: {} }] },
      issues: [{ code: 'MODEL_PERFORMANCE_INVALID', field: 'scores', severity: 'blocking' }],
    })
    await expect(
      service().validate(context, {
        ...request(),
        excluded: [{ candidateId, reason: '임의 제외' }],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })

  it('HTTP로 검증·발행·철회·과거 발행 조회를 같은 자료에 연결한다', async () => {
    const handlers = routes(),
      params = { sourceId, runId }
    const body = { expectedHead: null, excluded: [], acknowledgedWarnings: [] }
    const validation = await callRoute(
      handlers.validate,
      f.request('/api/catalog/model-performance/validate', 'POST', body),
      params,
    )
    expect(validation.status).toBe(200)
    const published = await callRoute(
      handlers.publish,
      f.request('/api/catalog/model-performance/publish', 'POST', {
        ...body,
        validationHash: (validation.body as { validationHash: string }).validationHash,
        reviewed: true,
      }),
      params,
    )
    expect(published.status).toBe(201)
    const id = (published.body as { id: string }).id
    const withdrawn = await callRoute(
      handlers.withdraw,
      f.request('/api/catalog/model-performance/withdraw', 'POST', {
        expectedHead: { publicationId: id, generation: 1 },
        replacementPublicationId: null,
        reason: '평가 조건을 재검토한다',
      }),
      { sourceId, publicationId: id },
    )
    expect(withdrawn.status).toBe(200)
    const past = await callRoute(
      handlers.publication,
      f.request('/api/catalog/model-performance/publications/' + id),
      { publicationId: id },
    )
    expect(past.status).toBe(200)
    expect(past.body).toMatchObject({ id, withdrawal: { reason: '평가 조건을 재검토한다' } })
  })

  it('성능 HTTP의 멱등 재전송도 현재 발행 권한을 다시 확인한다', async () => {
    const handlers = routes(),
      params = { sourceId, runId },
      key = randomUUID()
    const validation = await service().validate(context, request())
    const body = {
      expectedHead: null,
      excluded: [],
      acknowledgedWarnings: [],
      validationHash: validation.validationHash,
      reviewed: true,
    }
    const first = await callRoute(
      handlers.publish,
      f.request('/api/catalog/model-performance/publish', 'POST', body, key),
      params,
    )
    expect(first.status).toBe(201)
    expect(
      (
        await callRoute(
          handlers.publish,
          f.request('/api/catalog/model-performance/publish', 'POST', body, key),
          params,
        )
      ).body,
    ).toEqual(first.body)
    await f.database.client.query('delete from platform_roles where user_id=$1', [USER_ID])
    expect(
      (
        await callRoute(
          handlers.publish,
          f.request('/api/catalog/model-performance/publish', 'POST', body, key),
          params,
        )
      ).status,
    ).toBe(403)
  })

  it('성능 HTTP는 익명 쓰기와 알 수 없는 입력 필드를 거부한다', async () => {
    const handlers = routes(),
      params = { sourceId, runId }
    expect(
      (
        await callRoute(
          handlers.validate,
          f.request('/api/catalog/model-performance/validate', 'POST', {
            expectedHead: null,
            excluded: [],
            acknowledgedWarnings: [],
            overrideScope: 'public',
          }),
          params,
        )
      ).status,
    ).toBe(400)
    f.setActor({ kind: 'anonymous' })
    expect(
      (
        await callRoute(
          handlers.validate,
          f.request('/api/catalog/model-performance/validate', 'POST', {
            expectedHead: null,
            excluded: [],
            acknowledgedWarnings: [],
          }),
          params,
        )
      ).status,
    ).toBe(401)
  })

  it('철회한 과거 자료를 현재 발행의 대체 자료로 지정할 수 없다', async () => {
    const first = await publish()
    await freshRun({
      payload: { scores: [{ metric: 'gpqa_diamond', value: '0.9', conditions: {} }] },
    })
    const input = { ...request(), expectedHead: { publicationId: first.id, generation: 1 } }
    const validation = await service().validate(context, input)
    const next = await service().publish(context, {
      ...input,
      validationHash: validation.validationHash,
      reviewed: true,
    })
    await service().withdraw(context, {
      sourceId,
      publicationId: first.id,
      expectedHead: { publicationId: next.id, generation: 2 },
      replacementPublicationId: null,
      reason: '과거 평가를 철회한다',
    })
    await expect(
      service().withdraw(context, {
        sourceId,
        publicationId: next.id,
        expectedHead: { publicationId: next.id, generation: 2 },
        replacementPublicationId: first.id,
        reason: '과거 평가로 대체한다',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(
      (
        await f.database.client.query(
          'select current_publication_id,generation from model_performance_heads',
        )
      ).rows,
    ).toEqual([{ current_publication_id: next.id, generation: 2 }])
  })

  it('현재 성능을 철회할 때 유효한 같은 출처의 과거 성능으로 전환한다', async () => {
    const first = await publish()
    await freshRun({
      payload: { scores: [{ metric: 'gpqa_diamond', value: '0.9', conditions: {} }] },
    })
    const input = { ...request(), expectedHead: { publicationId: first.id, generation: 1 } }
    const validation = await service().validate(context, input)
    const next = await service().publish(context, {
      ...input,
      validationHash: validation.validationHash,
      reviewed: true,
    })
    await service().withdraw(context, {
      sourceId,
      publicationId: next.id,
      expectedHead: { publicationId: next.id, generation: 2 },
      replacementPublicationId: first.id,
      reason: '이전 평가 조건으로 복구한다',
    })
    expect(
      (
        await f.database.client.query(
          'select current_publication_id,generation from model_performance_heads',
        )
      ).rows,
    ).toEqual([{ current_publication_id: first.id, generation: 3 }])
    expect(
      (await service().read(context, { scope: { kind: 'public' }, publicationId: first.id }))
        .withdrawal,
    ).toBeNull()
  })

  it('조직 발행 조회는 현재 구성원 권한을 사용하며 익명·타 조직·공개 요청에 내부 내용을 반환하지 않는다', async () => {
    const publicPublication = await publish(),
      internalSourceId = randomUUID(),
      internalRunId = randomUUID(),
      internalCandidateId = randomUUID(),
      internalEvidenceId = randomUUID()
    const scope = { kind: 'organization' as const, organizationId: ORG_ID },
      scopeKey = 'org:' + ORG_ID
    await f.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours)
      values ($1,'model_performance',$2,$3,'artificial-analysis-free','aa-fixture/1',false,24)`,
      [internalSourceId, scopeKey, ORG_ID],
    )
    await f.database.client.query(
      `insert into ingestion_runs (id,source_id,scope_key,organization_id,trigger,dedup_key,parser_version,status,page_count,record_count,finished_at,request_id,created_by)
      values ($1::uuid,$2,$3,$4,'manual',$1::text,'aa-fixture/1','completed',1,1,now(),'internal-performance-test',$5)`,
      [internalRunId, internalSourceId, scopeKey, ORG_ID, USER_ID],
    )
    await f.database.client.query(
      `insert into source_evidence (id,source_id,run_id,scope_key,organization_id,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
      select $1,$2,$3,$4,$5,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,'aa-fixture/1' from source_evidence where run_id=$6`,
      [internalEvidenceId, internalSourceId, internalRunId, scopeKey, ORG_ID, runId],
    )
    await f.database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,organization_id,kind,logical_key,content_hash,payload,issues,row_location)
      select $1,$2,$3,$4,$5,$6,kind,logical_key,content_hash,payload,issues,row_location from staged_records where id=$7`,
      [
        internalCandidateId,
        internalSourceId,
        internalRunId,
        internalEvidenceId,
        scopeKey,
        ORG_ID,
        candidateId,
      ],
    )
    const source = publicPublication.payload.source as Record<string, unknown>
    const payload = {
      ...publicPublication.payload,
      source: { ...source, sourceId: internalSourceId, scope },
    }
    const internal = {
      ...publicPublication,
      id: randomUUID(),
      sourceId: internalSourceId,
      scope,
      revisionId: randomUUID(),
      runId: internalRunId,
      candidateIds: [internalCandidateId],
      payload,
      contentHash: await hash(payload),
      evidenceIds: [internalEvidenceId],
    }
    await f.deps.unitOfWork.run((tx) => tx.modelPerformance.insert(internal))
    const handlers = routes(),
      path = `/api/catalog/model-performance/publications/${internal.id}`,
      params = { publicationId: internal.id }
    expect(
      (
        await callRoute(
          handlers.publication,
          f.request(path + `?scope=organization&organizationId=${ORG_ID}`),
          params,
        )
      ).status,
    ).toBe(200)
    for (const query of ['', `?scope=organization&organizationId=${SECOND_ORG_ID}`]) {
      const denied = await callRoute(handlers.publication, f.request(path + query), params)
      expect(denied.status).toBe(404)
      expect(JSON.stringify(denied.body)).not.toContain(internalCandidateId)
    }
    const requestContext = {
      ...context,
      actor: {
        ...context.actor,
        memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
      },
    }
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    await expect(
      service().authorizeSource(requestContext, internalSourceId, 'publish'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await f.database.client.query(
      "update memberships set status='removed',removed_at=now() where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    const revoked = await callRoute(
      handlers.publication,
      f.request(path + `?scope=organization&organizationId=${ORG_ID}`),
      params,
    )
    expect(revoked.status).toBe(404)
    f.setActor({ kind: 'anonymous' })
    expect(
      (
        await callRoute(
          handlers.publication,
          f.request(path + `?scope=organization&organizationId=${ORG_ID}`),
          params,
        )
      ).status,
    ).toBe(401)
  })

  it('조직 AA 대응을 계약 가격 없이 승인하고 새 실행에만 고정해 성능을 발행한다', async () => {
    const sourceAA = randomUUID(),
      firstRun = randomUUID(),
      evidenceAA = randomUUID(),
      candidateAA = randomUUID(),
      scope = { kind: 'organization' as const, organizationId: ORG_ID },
      scopeKey = 'org:' + ORG_ID
    const origin = (
      await f.database.client.query<{ payload: Record<string, string> }>(
        'select payload from staged_records where id=$1',
        [candidateId],
      )
    ).rows[0]!.payload
    await f.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours)
      values ($1,'model_performance',$2,$3,'artificial-analysis-free','artificial-analysis-free/1',false,24)`,
      [sourceAA, scopeKey, ORG_ID],
    )
    const newRun = (id: string) => ({
      id,
      sourceId: sourceAA,
      scope,
      trigger: 'manual' as const,
      dedupKey: id,
      parserVersion: 'artificial-analysis-free/1',
      status: 'pending' as const,
      pageCount: 0,
      recordCount: 0,
      lastErrorCode: null,
      requestId: 'aa-fixed-mapping',
      createdBy: USER_ID,
    })
    await f.deps.unitOfWork.run((tx) => tx.ingestion.insertRun(newRun(firstRun)))
    expect(
      (await f.deps.unitOfWork.run((tx) => tx.ingestion.findRun(firstRun)))?.modelMappingAliasIds,
    ).toEqual([])
    const rawHash = await new Sha256Hasher().sha256Hex('{}')
    await f.database.client.query(
      `insert into source_evidence (id,source_id,run_id,scope_key,organization_id,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
      values ($1,$2,$3,$4,$5,'https://artificialanalysis.ai/api/v2/language/models/free',0,$6,$7,2,'application/json',now(),'artificial-analysis-free/1')`,
      [evidenceAA, sourceAA, firstRun, scopeKey, ORG_ID, rawHash, new TextEncoder().encode('{}')],
    )
    const providerModelId = '10000000-0000-4000-8000-000000000001'
    const payload = {
      name: '성능 시험 모델',
      sourceModel: '성능 시험 모델',
      sourceKey: 'artificial-analysis',
      organization: '시험 공급업체',
      accessibility: '',
      releaseDate: null,
      providerModelId,
      channel: 'artificial-analysis',
      region: null,
      modelId: null,
      modelRevisionId: null,
      modelAliasId: null,
      modelMappingReleaseId: null,
      sourceId: sourceAA,
      scope,
      parserVersion: 'artificial-analysis-free/1',
      rawHash,
      intelligenceIndexVersion: '4.3',
      scores: [
        {
          metric: 'artificial_analysis_intelligence_index',
          value: '42.7',
          conditions: { intelligence_index_version: '4.3' },
        },
      ],
    }
    const issues = [
      { code: 'MODEL_UNRESOLVED', severity: 'blocking' as const, field: 'providerModelId' },
    ]
    await f.database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,organization_id,kind,logical_key,content_hash,payload,issues,row_location)
      values ($1,$2,$3,$4,$5,$6,'model_performance','aa:fixture',$7,$8::jsonb,$9::jsonb,'aa:1')`,
      [
        candidateAA,
        sourceAA,
        firstRun,
        evidenceAA,
        scopeKey,
        ORG_ID,
        await hash({ payload, issues }),
        JSON.stringify(payload),
        JSON.stringify(issues),
      ],
    )
    await f.database.client.query(
      "update ingestion_runs set status='completed',page_count=1,record_count=1,finished_at=now() where id=$1",
      [firstRun],
    )
    const orgContext = {
      ...context,
      actor: {
        ...context.actor,
        memberships: [{ organizationId: ORG_ID, roles: ['admin' as const] }],
      },
    }
    const alias = await service().approveMapping(orgContext, {
      sourceId: sourceAA,
      candidateId: candidateAA,
      modelReleaseId: origin.modelMappingReleaseId!,
      modelRevisionId: origin.modelRevisionId!,
      expectedAliasId: null,
      reason: '공개 모델 개정과 평가 대상을 확인했다',
    })
    const newId = randomUUID()
    await f.deps.unitOfWork.run((tx) => tx.ingestion.insertRun(newRun(newId)))
    const observed = await f.deps.unitOfWork.run((tx) => tx.ingestion.findRun(newId))
    expect(observed?.modelMappingAliasIds).toEqual([alias.id])
    expect(
      (await f.deps.unitOfWork.run((tx) => tx.ingestion.findRun(firstRun)))?.modelMappingAliasIds,
    ).toEqual([])
    expect(
      (
        await f.database.client.query(
          'select current_release_id from catalog_release_heads where scope_key=$1',
          [scopeKey],
        )
      ).rows,
    ).toEqual([])
    const newEvidence = randomUUID(),
      newCandidate = randomUUID()
    await f.database.client.query(
      `insert into source_evidence (id,source_id,run_id,scope_key,organization_id,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version)
      select $1,source_id,$2,scope_key,organization_id,source_url,page_index,raw_hash,raw_bytes,byte_length,content_type,observed_at,parser_version from source_evidence where id=$3`,
      [newEvidence, newId, evidenceAA],
    )
    const mapped = {
      ...payload,
      modelId: 'kimi-k2-5',
      modelRevisionId: origin.modelRevisionId,
      modelAliasId: alias.id,
    }
    await f.database.client.query(
      `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,organization_id,kind,logical_key,content_hash,payload,issues,row_location)
      values ($1,$2,$3,$4,$5,$6,'model_performance','aa:fixture',$7,$8::jsonb,'[]'::jsonb,'aa:1')`,
      [
        newCandidate,
        sourceAA,
        newId,
        newEvidence,
        scopeKey,
        ORG_ID,
        await hash({ payload: mapped, issues: [] }),
        JSON.stringify(mapped),
      ],
    )
    await f.database.client.query(
      "update ingestion_runs set status='completed',page_count=1,record_count=1,finished_at=now() where id=$1",
      [newId],
    )
    const input = {
      sourceId: sourceAA,
      runId: newId,
      expectedHead: null,
      excluded: [],
      acknowledgedWarnings: [],
    }
    const validation = await service().validate(orgContext, input)
    const published = await service().publish(orgContext, {
      ...input,
      validationHash: validation.validationHash,
      reviewed: true,
    })
    expect(published.snapshotId).toMatch(/^mperf-artificial-analysis-/)
    expect(published.payload).toMatchObject({
      source: { scope },
      models: [{ modelAliasId: alias.id, scores: payload.scores }],
    })
    const project = await f.project()
    const scenarioInput = {
      ...HTTP_INPUT,
      schemaVersion: 6,
      releaseId: origin.modelMappingReleaseId!,
      references: {
        publicReleaseId: origin.modelMappingReleaseId!,
        contractReleaseId: null,
        contractPolicy: 'public_only',
        valuationDate: '2026-10-02',
        exchangeRateRevisionId: null,
        throughputSelections: [],
        modelPerformanceSelections: [
          {
            modelId: origin.modelId!,
            modelRevisionId: origin.modelRevisionId!,
            snapshotId: published.snapshotId,
            snapshotHash: published.contentHash,
            metricIds: ['artificial_analysis_intelligence_index'],
          },
        ],
      },
    }
    const savedResponse = await f.call(
      'D8',
      `/api/projects/${project.id}/scenarios`,
      { projectId: project.id },
      'POST',
      { name: '내부 성능 근거', input: scenarioInput },
    )
    expect(savedResponse.status).toBe(201)
    const saved = savedResponse.body as SaveResultDto
    const runs = await new DrizzleRunRepository(f.database.db).listByRevision(
      ORG_ID,
      saved.revision.id,
    )
    expect(runs[0]?.resultDocument).toMatchObject({
      version: 2,
      decisionEvidence: {
        modelPerformance: [
          {
            scope,
            sourceModel: '성능 시험 모델',
            scores: payload.scores.map((score) => ({ ...score, low: null, high: null })),
          },
        ],
      },
    })
    const sharing = createPublicLinkApiRoutes({
      ...f.deps,
      tokens: { randomToken: async () => 'P'.repeat(43) },
    })
    const sharePath = `/api/scenario-revisions/${saved.revision.id}/public-links`
    expect(
      (
        await callRoute(sharing.G2, f.request(sharePath, 'POST', { acknowledged: true }), {
          revisionId: saved.revision.id,
        })
      ).status,
    ).toBe(403)
    // 발급 검사를 우회한 과거 링크도 조회와 두 파일 경로에서 내부 근거를 노출하지 않는다.
    const token = 'Q'.repeat(43)
    await f.database.client.query(
      'insert into public_links (id,organization_id,revision_id,token_hash,created_by) values ($1,$2,$3,$4,$5)',
      [randomUUID(), ORG_ID, saved.revision.id, await new Sha256Hasher().sha256Hex(token), USER_ID],
    )
    const publicRequest = (path: string) =>
      new Request('https://example.test' + path, { headers: { 'X-Share-Token': token } })
    expect((await callRoute(sharing.G5, publicRequest('/api/shared-revision'))).status).toBe(403)
    for (const format of ['json', 'csv'])
      expect(
        (await callRoute(sharing.G6, publicRequest(`/api/shared-revision/export?format=${format}`)))
          .status,
      ).toBe(403)
    await expect(
      f.deps.unitOfWork.run((tx) =>
        tx.modelPerformanceSnapshots!.getSnapshot(published.snapshotId, {
          organizationId: SECOND_ORG_ID,
          actorUserId: USER_ID,
        }),
      ),
    ).rejects.toMatchObject({ code: 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND' })
    const reading = createModelPerformanceReadRoutes({ ...f.deps, review: service() }),
      snapshotPath = `/api/model-performance/snapshots/${published.snapshotId}`,
      snapshotParams = { snapshotId: published.snapshotId }
    const read = await callRoute(reading.snapshot, f.request(snapshotPath), snapshotParams)
    expect(read.status).toBe(200)
    expect(read.headers.get('cache-control')).toBe('private, no-store')
    expect(
      (await callRoute(reading.current, f.request('/api/model-performance/current'))).body,
    ).toMatchObject({ scope: { kind: 'public' }, heads: [] })
    expect(
      (
        await callRoute(
          reading.organizationCurrent,
          f.request(`/api/organizations/${ORG_ID}/model-performance/current`),
          { organizationId: ORG_ID },
        )
      ).body,
    ).toMatchObject({ heads: [{ snapshotId: published.snapshotId }] })
    f.setActor({ kind: 'anonymous' })
    expect(
      (await callRoute(reading.snapshot, f.request(snapshotPath), snapshotParams)).status,
    ).toBe(401)
    expect(
      (await callRoute(reading.status, f.request(snapshotPath + '/status'), snapshotParams)).status,
    ).toBe(401)
    f.setActor(orgContext.actor)
    await expect(
      f.database.client.query('update catalog_sources set model_mapping_alias_ids=$1 where id=$2', [
        [origin.modelAliasId],
        sourceAA,
      ]),
    ).rejects.toMatchObject({ code: '23514' })
    await expect(
      f.database.client.query('update ingestion_runs set model_mapping_alias_ids=$1 where id=$2', [
        [],
        newId,
      ]),
    ).rejects.toMatchObject({ code: 'P0001' })
    const mappingRequest = {
      candidateId: candidateAA,
      modelReleaseId: origin.modelMappingReleaseId!,
      modelRevisionId: origin.modelRevisionId!,
      expectedAliasId: alias.id,
      reason: '같은 모델 개정의 대응을 재확인했다',
    }
    await expect(
      service().approveMapping(orgContext, {
        ...mappingRequest,
        sourceId: sourceAA,
        expectedAliasId: null,
      }),
    ).rejects.toMatchObject({ code: 'REVISION_CONFLICT' })
    await expect(
      service().approveMapping(orgContext, { ...mappingRequest, sourceId: sourceAA, candidateId }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const handlers = routes(),
      key = randomUUID(),
      path = `/api/catalog/model-performance/sources/${sourceAA}/mappings`
    const approved = await callRoute(
      handlers.mapping,
      f.request(path, 'POST', mappingRequest, key),
      { sourceId: sourceAA },
    )
    expect(approved.status).toBe(200)
    expect(approved.body).toMatchObject({ id: alias.id })
    await f.database.client.query(
      "update memberships set roles=array['viewer']::text[] where organization_id=$1 and user_id=$2",
      [ORG_ID, USER_ID],
    )
    expect(
      (
        await callRoute(handlers.mapping, f.request(path, 'POST', mappingRequest, key), {
          sourceId: sourceAA,
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await f.database.client.query(
          'select current_release_id from catalog_release_heads where scope_key=$1',
          [scopeKey],
        )
      ).rows,
    ).toEqual([])
    const readInternal = () =>
      f.deps.unitOfWork.run((tx) =>
        tx.modelPerformanceSnapshots!.getSnapshot(published.snapshotId, {
          organizationId: ORG_ID,
          actorUserId: USER_ID,
        }),
      )
    await expect(readInternal()).resolves.toMatchObject({ snapshotId: published.snapshotId })
    await f.database.client.query(
      'update users set deleted_at=now(),email=null,display_name=null where id=$1',
      [USER_ID],
    )
    await expect(readInternal()).rejects.toMatchObject({
      code: 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
    })
  })
})
