import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ChangeInput, ChangeSetDto } from '@/application/platform/dtos/change-sets'
import type { RequestContext } from '@/application/platform/request-context'
import { ImportReferenceFile } from '@/application/platform/use-cases/catalog/import-reference-file'
import { ApproveChangeSet } from '@/application/platform/use-cases/publication/approve-change-set'
import { AutoPublishChangeSet } from '@/application/platform/use-cases/publication/auto-publish-change-set'
import { RunReferenceDataPipeline } from '@/application/reference-data/run-reference-data-pipeline'
import { DbPipelineStateStore } from '@/infrastructure/db/repositories/pipeline-state-store'
import { DbPublishedManifestStore } from '@/infrastructure/db/repositories/published-manifest-store'
import { DbPublicManifestAssets } from '@/infrastructure/db/repositories/public-manifest-assets'
import { PublishDataManifest } from '@/application/reference-data/publish-data-manifest'
import { createReferenceDataRoutes } from '@/infrastructure/http/routes/reference-data-api'
import { parsePlatformConfig } from '@/infrastructure/config/platform-config'
import { createContainer } from '@/infrastructure/config/container'
import { PUBLISHER } from '../../../support/change-set-fixture'
import { callRoute } from '../../../support/http'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { CreateChangeSet } from '@/application/platform/use-cases/publication/create-change-set'
import { PublishCatalogRelease } from '@/application/platform/use-cases/publication/publish-catalog-release'
import { SubmitChangeSet } from '@/application/platform/use-cases/publication/submit-change-set'
import { ValidateChangeSet } from '@/application/platform/use-cases/publication/validate-change-set'
import { WithdrawCatalogRelease } from '@/application/platform/use-cases/publication/withdraw-catalog-release'
import { warningKeyOf } from '@/domain/platform/publication/change-set'
import { DbReleaseDocumentSource } from '@/infrastructure/db/repositories/release-document-source'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { ReferencePriceFileParser } from '@/infrastructure/import/reference-price-file-parser'
import {
  DocumentReleaseCompiler,
  EngineImpactEstimator,
} from '@/infrastructure/publication/release-compiler'
import {
  CHANGE_SET_NOW,
  changeSetContext,
  createChangeSetFixture,
  type ChangeSetFixture,
} from '../../../support/change-set-fixture'
import { ORG_ID, USER_ID } from '../../../support/platform-db'

const BASE = '2026-06-workbook'
const HEADER =
  'provider,channel,model_id,dimension,unit_quantity,rate,currency,effective_from,source_ref,region'
/** 리전 10개의 같은 모델 입력 단가다. 대량 변경 규칙(20%)을 넘지 않게 변경할 수 있도록 항목을 10개로 구성한다. */
const csvOf = (rates: readonly string[]) =>
  [
    HEADER,
    ...rates.map(
      (rate, index) =>
        `OpenAI,native_api,gpt-5-4,input_token,1000000,${rate},USD,2026-09-01,https://example.com/p,region-${index}`,
    ),
  ].join('\n')
const BASE_RATES = Array.from({ length: 10 }, () => '2.50')
const SYSTEM: RequestContext = {
  actor: { kind: 'system', source: 'auto_publish_policy' },
  requestId: 'request-auto-publish',
  now: CHANGE_SET_NOW,
}

async function rejected(promise: Promise<unknown>) {
  try {
    await promise
  } catch (cause) {
    return (cause as { code: string }).code
  }
  throw new Error('요청이 거부되지 않았다.')
}

describe('변경 등급 A의 자동 발행(2D 단계 5)', () => {
  let fixture: ChangeSetFixture
  let sourceId: string
  let firstReleaseId: string

  const compilerDeps = () => {
    const source = new DbReleaseDocumentSource(fixture.database.db)
    return {
      compiler: new DocumentReleaseCompiler(source),
      estimator: new EngineImpactEstimator(source, new Sha256Hasher()),
    }
  }
  const autoPublisher = () =>
    new AutoPublishChangeSet({
      ...fixture.deps(),
      ...compilerDeps(),
      requireSeparateApprover: false,
    })

  /** 공개 출처에 가격 파일을 입력하고, 차단 문제가 없는 후보의 변경 입력을 반환한다. */
  async function importRates(rates: readonly string[]): Promise<readonly ChangeInput[]> {
    const importer = new ImportReferenceFile({
      ...fixture.deps(),
      parser: new ReferencePriceFileParser(),
    })
    const prepared = await importer.prepare({
      sourceId,
      format: 'csv',
      fileName: 'prices.csv',
      bytes: new TextEncoder().encode(csvOf(rates)),
    })
    const result = await importer.execute(changeSetContext(), prepared)
    const rows = await fixture.database.client.query<{ id: string; content_hash: string }>(
      `select s.id from staged_records s where s.run_id=$1
        and not (s.issues @> '[{"severity":"blocking"}]')
        order by nullif(regexp_replace(s.row_location,'[^0-9]','','g'),'')::bigint`,
      [result.runId],
    )
    return rows.rows.map((row) => ({ kind: 'candidate', candidateId: row.id }))
  }
  const create = async (changes: readonly ChangeInput[], baseReleaseId: string) =>
    new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'public' },
      baseReleaseId,
      changes,
    })
  const autoPublish = (changeSet: ChangeSetDto) =>
    autoPublisher().execute(SYSTEM, {
      changeSetId: changeSet.id,
      expectedRevisionId: changeSet.revision.id,
    })
  const head = async () =>
    (
      await fixture.database.client.query<{ current_release_id: string }>(
        "select current_release_id from catalog_release_heads where scope_key='public'",
      )
    ).rows[0]?.current_release_id

  /** 가격 게시자가 리전 10개의 첫 가격을 수동으로 발행한다. */
  async function publishFirst(): Promise<string> {
    const created = await create(await importRates(BASE_RATES), BASE)
    const validator = new ValidateChangeSet({ ...fixture.deps(), ...compilerDeps() })
    const validated = await validator.execute(
      changeSetContext(),
      await validator.prepare(changeSetContext(), {
        changeSetId: created.id,
        expectedRevisionId: created.revision.id,
      }),
    )
    const submitted = await new SubmitChangeSet(fixture.deps()).execute(changeSetContext(), {
      changeSetId: created.id,
      expectedRevisionId: validated.revision.id,
    })
    const approved = await new ApproveChangeSet({
      ...fixture.deps(),
      requireSeparateApprover: false,
    }).execute(changeSetContext(), {
      changeSetId: submitted.id,
      expectedRevisionId: submitted.revision.id,
      contentHash: submitted.revision.contentHash,
      validationHash: submitted.revision.validation!.validationHash,
      acknowledgedWarnings: submitted.revision.validation!.issues.map(warningKeyOf),
    })
    const publisher = new PublishCatalogRelease({ ...fixture.deps(), ...compilerDeps() })
    const request = {
      changeSetId: approved.id,
      expectedRevisionId: approved.revision.id,
      expectedCurrentReleaseId: BASE,
    }
    const published = await publisher.execute(
      changeSetContext(),
      await publisher.prepare(changeSetContext(), request),
    )
    return published.releaseId
  }
  /** 첫 발행 뒤 리전 1개의 단가를 2% 올린 후보다. */
  const smallChange = async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    const inputs = await importRates(rates)
    return create([inputs[0]!], firstReleaseId)
  }

  beforeEach(async () => {
    fixture = await createChangeSetFixture()
    sourceId = randomUUID()
    await fixture.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price','public','manual_upload','price-file/1',true,24)`,
      [sourceId],
    )
    await fixture.database.client.query(
      "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment')",
      [USER_ID],
    )
    firstReleaseId = await publishFirst()
  })
  afterEach(async () => fixture.database.close())

  async function pipelineRun(rates: readonly string[], realManifest = false, manifestFailures = 0) {
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const inputs = await importRates(rates)
    const row = (
      await fixture.database.client.query<{ run_id: string }>(
        'select run_id from staged_records where id=$1',
        [(inputs[0] as { candidateId: string }).candidateId],
      )
    ).rows[0]!
    const state = new DbPipelineStateStore(fixture.database.db)
    await state.savePolicy(
      {
        sourceKey: 'manual_upload',
        researchGroupId: null,
        kind: 'catalog',
        intervalDays: 1,
        nextReleaseAt: null,
        extraction: 'connector',
        autoPublish: true,
        rights: {
          store: true,
          publish: true,
          redistribute: true,
          offline: true,
          requiresCurrentCheck: false,
          evidence: 'fixture:license',
          checkedAt: '2026-01-01T00:00:00.000Z',
          validUntil: null,
        },
        fields: ['price'],
        consumers: ['calculator'],
        holdReason: null,
      },
      USER_ID,
      CHANGE_SET_NOW,
    )
    await state.savePolicy(
      { ...(await state.policy('manual_upload'))!, sourceKey: 'catalog:seed' },
      USER_ID,
      CHANGE_SET_NOW,
    )
    const manifests = new DbPublishedManifestStore(fixture.database.db)
    const publishManifest = () =>
      new PublishDataManifest({
        ...fixture.deps(),
        clock: { now: () => CHANGE_SET_NOW.toISOString() },
        reader: new DbPublicManifestAssets(fixture.database.db),
        store: manifests,
      }).execute()
    const pipeline = new RunReferenceDataPipeline({
      ...fixture.deps(),
      ...compilerDeps(),
      clock: { now: () => CHANGE_SET_NOW.toISOString() },
      requireSeparateApprover: false,
      publishManifest: async () => {
        if (manifestFailures-- > 0) throw new Error('temporary storage failure')
        return realManifest
          ? publishManifest()
          : { snapshotId: '00000000-0000-4000-8000-000000001234' }
      },
    })
    return { pipeline, runId: row.run_id, state, manifests, publishManifest }
  }
  async function addModelDiscovery(runId: string, count = 1, changed = false) {
    const old = (
      await fixture.database.client.query<{ run_id: string; evidence_id: string }>(
        "select run_id,evidence_id from staged_records where source_id=$1 and run_id<>$2 and kind='price' and state='included' limit 1",
        [sourceId, runId],
      )
    ).rows[0]!
    const current = (
      await fixture.database.client.query<{ evidence_id: string }>(
        'select evidence_id from staged_records where run_id=$1 limit 1',
        [runId],
      )
    ).rows[0]!
    for (let index = 0; index < count; index++) {
      const payload = {
        modelId: 'gpt-5-4',
        modelRevisionId: randomUUID(),
        modelAliasId: randomUUID(),
        providerModelId: `fixture-${index}`,
        channel: 'native_api',
        region: null,
        name: 'GPT 5.4',
        mappingStatus: 'resolved',
        contextWindow: '64000',
        modelMappingReleaseId: BASE,
      }
      for (const [id, evidenceId, included] of [
        [old.run_id, old.evidence_id, true],
        [runId, current.evidence_id, false],
      ] as const) {
        const value = { ...payload, ...(!included && changed ? { contextWindow: '128000' } : {}) }
        const contentHash = await new Sha256Hasher().sha256Hex(
          canonicalJson({ payload: value, issues: [] }),
        )
        await fixture.database.client.query(
          "insert into staged_records(id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,payload,issues,row_location,state) values($1,$2,$3,$4,'public','model',$5,$6,$7::jsonb,'[]'::jsonb,'fixture:model',$8)",
          [
            randomUUID(),
            sourceId,
            id,
            evidenceId,
            `model-discovery:${index}`,
            contentHash,
            JSON.stringify(value),
            included ? 'included' : 'pending',
          ],
        )
      }
    }
    for (const id of [old.run_id, runId])
      await fixture.database.client.query(
        'update ingestion_runs set record_count=record_count+$2 where id=$1',
        [id, count],
      )
  }
  function retryRoutes(
    run: Awaited<ReturnType<typeof pipelineRun>>,
    resumeCollection: (
      context: RequestContext,
      runId: string,
      deadline?: Date,
    ) => Promise<void> = async () => {},
  ) {
    const parsed = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!parsed.ok) throw new Error('합성 설정 오류')
    return createReferenceDataRoutes({
      ...fixture.deps(),
      config: parsed.config,
      requestId: randomUUID,
      requestNow: () => CHANGE_SET_NOW,
      now: () => CHANGE_SET_NOW.getTime(),
      log: () => undefined,
      currentActor: { current: async () => PUBLISHER },
      clock: { now: () => CHANGE_SET_NOW.toISOString() },
      ...run,
      resumeCollection,
    })
  }
  const retryRequest = () =>
    new Request('https://fixture.test/api/reference-data/runs/retry', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://fixture.test',
        Authorization: 'Bearer fixture',
      },
      body: JSON.stringify({ reason: '중단 위치에서 복구합니다' }),
    })
  it('수집 완료 직후 후처리 행이 없어도 관리 API가 원문 재조회 없이 복구한다', async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    const run = await pipelineRun(rates)
    let resumed = false
    const routes = retryRoutes(run, async () => {
      resumed = true
    })
    const management = await callRoute(
      routes.management,
      new Request('https://fixture.test/api/reference-data/management'),
    )
    expect(management.status).toBe(200)
    expect((management.body as { items: unknown[] }).items).toContainEqual(
      expect.objectContaining({
        sourceId,
        collection: expect.objectContaining({ runId: run.runId, status: 'completed' }),
      }),
    )
    const response = await callRoute(routes.retry, retryRequest(), { runId: run.runId })
    expect(response.status).toBe(200)
    expect(resumed).toBe(false)
    expect(await run.state.find(run.runId)).toMatchObject({ status: 'completed' })
  })
  it('수동 수집 재개와 후처리는 같은 240초 마감 시각을 전달한다', async () => {
    const run = await pipelineRun(BASE_RATES)
    const runId = randomUUID()
    await fixture.database.client.query(
      "insert into ingestion_runs(id,source_id,scope_key,trigger,dedup_key,parser_version,status,request_id,created_by) values($1,$2,'public','manual',$4,'price-file/1','pending','retry-fixture',$3)",
      [runId, sourceId, USER_ID, `retry:${runId}`],
    )
    let deadline: Date | undefined
    const routes = retryRoutes(run, async (_context, _runId, value) => {
      deadline = value
    })
    const response = await callRoute(routes.retry, retryRequest(), { runId })
    expect(response.status).toBe(200)
    expect(deadline?.getTime()).toBe(CHANGE_SET_NOW.getTime() + 240_000)
    expect(await run.state.find(runId)).toMatchObject({
      stage: 'collection',
      status: 'retry',
      consecutiveFailures: 0,
    })
  })
  it('관리 재시도는 살아 있는 lease를 거부하고 만료한 lease에서 재개한다', async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    const run = await pipelineRun(rates)
    const token = randomUUID()
    await run.state.claim(
      run.runId,
      token,
      CHANGE_SET_NOW,
      new Date(CHANGE_SET_NOW.getTime() + 60_000),
    )
    const routes = retryRoutes(run)
    expect((await callRoute(routes.retry, retryRequest(), { runId: run.runId })).status).toBe(409)
    await fixture.database.client.query(
      'update pipeline_executions set lease_until=$2 where run_id=$1',
      [run.runId, new Date(CHANGE_SET_NOW.getTime() - 1)],
    )
    expect((await callRoute(routes.retry, retryRequest(), { runId: run.runId })).status).toBe(200)
    const recovered = await run.state.find(run.runId)
    expect(recovered, JSON.stringify(recovered)).toMatchObject({ status: 'completed' })
  })
  it('정상 변경만 부분 발행한 실행을 재시도해도 남은 후보의 검토 대기를 지우지 않는다', async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    rates[1] = '2.80'
    const run = await pipelineRun(rates)
    await run.pipeline.advance(SYSTEM, run.runId)
    const before = await run.state.find(run.runId)
    expect(before).toMatchObject({ status: 'held', stage: 'complete', reason: 'REVIEW_REQUIRED' })
    const release = await head()
    const routes = retryRoutes(run)
    expect((await callRoute(routes.retry, retryRequest(), { runId: run.runId })).status).toBe(200)
    expect(await run.state.find(run.runId)).toMatchObject({
      status: 'held',
      reason: 'REVIEW_REQUIRED',
      releaseId: release,
    })
    expect(await head()).toBe(release)
  })
  it('후처리의 나중 발행 시각으로 다음 수집일을 미루지 않고 검토 보류 중에도 다음 자료를 확인한다', async () => {
    const run = await pipelineRun(BASE_RATES)
    await fixture.database.client.query('update ingestion_runs set finished_at=$2 where id=$1', [
      run.runId,
      new Date(CHANGE_SET_NOW.getTime() - 86_400_000),
    ])
    await run.pipeline.advance(SYSTEM, run.runId)
    const source = await fixture.deps().unitOfWork.run((tx) => tx.ingestion.findSource(sourceId))
    expect(await run.pipeline.shouldCollect(source!)).toBe(true)
    const state = (await run.state.find(run.runId))!
    await run.state.save({ ...state, status: 'held', reason: 'REVIEW_REQUIRED' })
    expect(await run.pipeline.shouldCollect(source!)).toBe(true)
    await run.state.save({ ...state, status: 'held', reason: 'COLLECTION_INCOMPLETE' })
    expect(await run.pipeline.shouldCollect(source!)).toBe(false)
  })
  it('모델 목록과 가격을 함께 수집해도 검토한 모델의 정상 가격은 발행한다', async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    const { pipeline, runId, state } = await pipelineRun(rates)
    await addModelDiscovery(runId)
    await pipeline.advance(SYSTEM, runId)
    expect(await state.find(runId)).toMatchObject({ status: 'completed', stage: 'complete' })
    expect(await head()).not.toBe(firstReleaseId)
  })
  it('함께 수집한 모델 행으로 가격 변경 비중을 희석하지 않는다', async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    rates[1] = '2.55'
    rates[2] = '2.55'
    const { pipeline, runId, state } = await pipelineRun(rates)
    await addModelDiscovery(runId, 20)
    await pipeline.advance(SYSTEM, runId)
    expect(await state.find(runId)).toMatchObject({ status: 'held', reason: 'BULK_CHANGE' })
    expect(await head()).toBe(firstReleaseId)
  })
  it('기존 모델 사양이 바뀌면 그 모델에 의존하는 가격을 보류한다', async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    const { pipeline, runId, state } = await pipelineRun(rates)
    await addModelDiscovery(runId, 1, true)
    await pipeline.advance(SYSTEM, runId)
    expect(await state.find(runId)).toMatchObject({ status: 'held', reason: 'REVIEW_REQUIRED' })
    expect(await head()).toBe(firstReleaseId)
  })
  it('파이프라인은 전체 후보 중 정상 변경을 발행하고 중복 실행에서 같은 개정을 유지한다', async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    const { pipeline, runId, state } = await pipelineRun(rates)
    await pipeline.advance(SYSTEM, runId)
    const result = await state.find(runId)
    expect(result).toMatchObject({
      status: 'completed',
      stage: 'complete',
      snapshotId: '00000000-0000-4000-8000-000000001234',
    })
    expect(result?.releaseId).not.toBe(firstReleaseId)
    await pipeline.advance(SYSTEM, runId)
    expect(await state.find(runId)).toEqual(result)
    expect(await head()).toBe(result?.releaseId)
  })
  it('그룹의 후속 외부 확인도 두 집계기 출처의 현재 이용 조건이 모두 확인돼야 한다', async () => {
    const { pipeline, state } = await pipelineRun(BASE_RATES)
    expect(await pipeline.allowScheduledCheck('aggregator_cross_check')).toBe(false)
    const policy = (await state.policy('manual_upload'))!
    for (const sourceKey of ['openrouter-models', 'models-dev-api'])
      await state.savePolicy({ ...policy, sourceKey, autoPublish: false }, USER_ID, CHANGE_SET_NOW)
    expect(await pipeline.allowScheduledCheck('aggregator_cross_check')).toBe(true)
    await state.savePolicy(
      { ...policy, sourceKey: 'models-dev-api', holdReason: 'RIGHTS_UNCONFIRMED' },
      USER_ID,
      CHANGE_SET_NOW,
    )
    expect(await pipeline.allowScheduledCheck('aggregator_cross_check')).toBe(false)
  })
  it('파이프라인은 실행 전체의 20% 초과 변경을 부분 발행으로 우회하지 않는다', async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    rates[1] = '2.55'
    rates[2] = '2.55'
    const { pipeline, runId, state } = await pipelineRun(rates)
    await pipeline.advance(SYSTEM, runId)
    expect(await state.find(runId)).toMatchObject({ status: 'held', reason: 'BULK_CHANGE' })
    expect(await head()).toBe(firstReleaseId)
  })
  it('발행 후 실패는 원문·가격 발행을 반복하지 않고 자료 묶음 단계에서 재개한다', async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    const { pipeline, runId, state } = await pipelineRun(rates, false, 1)
    await pipeline.advance(SYSTEM, runId)
    const failed = (await state.find(runId))!
    expect(failed).toMatchObject({ stage: 'manifest', status: 'retry' })
    const before = (
      await fixture.database.client.query('select count(*)::int as count from source_evidence')
    ).rows[0]
    await pipeline.advance(SYSTEM, runId)
    expect(await state.find(runId)).toMatchObject({
      status: 'completed',
      releaseId: failed.releaseId,
      changeSetId: failed.changeSetId,
    })
    expect(
      (await fixture.database.client.query('select count(*)::int as count from source_evidence'))
        .rows[0],
    ).toEqual(before)
  })
  it('중복 후처리는 실패 횟수를 늘리지 않고 실제 통신 시도 3회 뒤 보류한다', async () => {
    const { pipeline, state } = await pipelineRun(BASE_RATES)
    const runId = randomUUID()
    await fixture.database.client.query(
      "insert into ingestion_runs(id,source_id,scope_key,trigger,dedup_key,parser_version,status,request_id,created_by) values($1,$2,'public','manual',$4,'price-file/1','pending','retry-fixture',$3)",
      [runId, sourceId, USER_ID, `retry-${runId}`],
    )
    await pipeline.advance(SYSTEM, runId)
    expect((await state.find(runId))?.consecutiveFailures).toBe(0)
    for (let attempt = 1; attempt <= 3; attempt++) {
      await fixture.deps().unitOfWork.run(async (tx) => {
        const lease = { token: randomUUID(), until: new Date(CHANGE_SET_NOW.getTime() + 60_000) }
        expect(await tx.ingestion.acquireLease(runId, lease, CHANGE_SET_NOW)).not.toBeNull()
        await tx.ingestion.finishRun(runId, {
          status: 'failed',
          pageCount: 0,
          recordCount: 0,
          lastErrorCode: 'SOURCE_RATE_LIMITED',
          finishedAt: CHANGE_SET_NOW,
          leaseToken: lease.token,
        })
      })
      await pipeline.advance(SYSTEM, runId)
      expect((await state.find(runId))?.consecutiveFailures).toBe(attempt)
      await pipeline.advance(SYSTEM, runId)
      expect((await state.find(runId))?.consecutiveFailures).toBe(attempt)
    }
    expect(await state.find(runId)).toMatchObject({ status: 'held', reason: 'SOURCE_RATE_LIMITED' })
  })
  it('파이프라인의 원문·후보·발행 묶음·API·새 계산이 같은 개정을 사용한다', async () => {
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    const { pipeline, runId, state, manifests, publishManifest } = await pipelineRun(rates, true)
    await pipeline.advance(SYSTEM, runId)
    const execution = await state.find(runId)
    expect(execution?.status).toBe('completed')
    const parsed = parsePlatformConfig({
      DATABASE_URL: 'postgresql://postgres@localhost:5433/postgres?sslmode=disable',
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_fixture',
      CLERK_SECRET_KEY: 'sk_test_fixture',
    })
    if (!parsed.ok) throw new Error('합성 설정 오류')
    let apiActor: typeof PUBLISHER | { kind: 'anonymous' } = PUBLISHER
    const routes = createReferenceDataRoutes({
      ...fixture.deps(),
      config: parsed.config,
      requestId: randomUUID,
      now: () => 0,
      log: () => undefined,
      currentActor: { current: async () => apiActor },
      clock: { now: () => CHANGE_SET_NOW.toISOString() },
      manifests,
      pipeline,
      resumeCollection: async () => undefined,
      publishManifest,
    })
    const current = await callRoute(
      routes.current,
      new Request('https://fixture.test/api/reference-data/current'),
    )
    expect(current.status).toBe(200)
    expect(current.headers.get('cache-control')).toBe('no-store')
    const services = createContainer({
      catalogMode: 'http',
      useReferencePipeline: true,
      fetchJson: async (path) => {
        if (path === '/api/reference-data/current')
          return { status: current.status, body: current.body }
        if (path === `/api/reference-data/snapshots/${execution?.snapshotId}`) {
          const response = await callRoute(
            routes.snapshot,
            new Request(`https://fixture.test${path}`),
            { snapshotId: execution!.snapshotId! },
          )
          return { status: response.status, body: response.body }
        }
        return { status: 404, body: null }
      },
    })
    const created = await services.createDefaultScenario.execute()
    expect(created.ok).toBe(true)
    if (!created.ok) throw new Error(created.error.message)
    expect(created.value.releaseId).toBe(execution?.releaseId)
    expect((await services.calculateScenario.execute(created.value)).ok).toBe(true)
    const before = created.value
    await pipeline.advance(SYSTEM, runId)
    expect(created.value).toEqual(before)
    expect((await manifests.current())?.snapshotId).toBe(execution?.snapshotId)
    apiActor = { kind: 'anonymous' }
    expect(
      (
        await callRoute(
          routes.management,
          new Request('https://fixture.test/api/reference-data/management'),
        )
      ).status,
    ).toBe(403)
    const priorPolicy = (await state.policy('manual_upload'))!
    await state.savePolicy(
      { ...priorPolicy, holdReason: 'RIGHTS_WITHDRAWN' },
      USER_ID,
      CHANGE_SET_NOW,
    )
    expect((await services.calculateScenario.execute(created.value)).ok).toBe(false)
    expect(created.value).toEqual(before)
    await state.savePolicy(priorPolicy, USER_ID, CHANGE_SET_NOW)
    if (process.env.REFERENCE_PIPELINE_EVIDENCE_DIR) {
      const directory = join(process.env.REFERENCE_PIPELINE_EVIDENCE_DIR, runId)
      await mkdir(directory, { recursive: true })
      await writeFile(
        join(directory, 'fixture-flow.json'),
        JSON.stringify(
          {
            boundary: 'synthetic-file-real-pglite-real-publication-real-api-real-calculator',
            runId,
            execution,
            manifest: await manifests.current(),
            input: created.value,
            events: (
              await fixture.database.client.query(
                'select code,details,created_at from reference_pipeline_events where run_id=$1 order by created_at,id',
                [runId],
              )
            ).rows,
          },
          null,
          2,
        ),
      )
    }
  })

  it('0010의 검사 조건은 2C의 사용자 승인·발행·감사 자료가 있는 DB에 다시 적용해도 통과한다', async () => {
    // Arrange: 첫 수동 발행으로 사용자 승인, 발행, 가격 개정, 감사 기록이 있다
    const statements = readFileSync('drizzle/0010_auto_publish_policy.sql', 'utf8')
      .split('--> statement-breakpoint')
      .map((statement) => statement.trim())
      .filter((statement) => /^ALTER TABLE "\w+" ADD CONSTRAINT/.test(statement))
    const counts = await fixture.database.client.query<{ approvals: number; manifests: number }>(
      `select (select count(*)::int from catalog_approvals) as approvals,
        (select count(*)::int from catalog_release_manifests where source='publication') as manifests`,
    )

    // Act: 검사 조건을 제거한 뒤 다시 추가하면 PostgreSQL이 기존 행을 모두 검사한다
    for (const statement of statements) {
      const [, table, name] = /^ALTER TABLE "(\w+)" ADD CONSTRAINT "(\w+)"/.exec(statement)!
      await fixture.database.client.exec(
        `ALTER TABLE "${table}" DROP CONSTRAINT "${name}"; ${statement}`,
      )
    }

    // Assert
    expect(statements).toHaveLength(5)
    expect(counts.rows[0]).toEqual({ approvals: 1, manifests: 1 })
  })

  it('출처의 자동 발행 기본값은 꺼져 있고, 허용하지 않은 출처의 A 변경은 발행하지 않는다', async () => {
    // Arrange
    const changeSet = await smallChange()
    const flag = await fixture.database.client.query<{ auto_publish: boolean }>(
      'select auto_publish from catalog_sources where id=$1',
      [sourceId],
    )

    // Act
    const result = await autoPublish(changeSet)

    // Assert
    expect(flag.rows[0]!.auto_publish).toBe(false)
    expect(result).toMatchObject({
      status: 'skipped',
      reason: 'SOURCE_NOT_ALLOWED',
      changeSet: {
        status: 'draft',
        revision: { validation: { classification: { counts: { A: 1 } } } },
      },
    })
    expect(await head()).toBe(firstReleaseId)
  })

  it('허용한 출처의 A 변경은 시스템 정책이 승인·발행하고, 내용 해시가 검증·승인·발행에서 같다', async () => {
    // Arrange
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const changeSet = await smallChange()

    // Act
    const result = await autoPublish(changeSet)

    // Assert
    expect(result).toMatchObject({
      status: 'published',
      publication: { previousReleaseId: firstReleaseId, replayed: false },
    })
    if (result.status !== 'published') throw new Error('발행하지 않았다.')
    expect(await head()).toBe(result.publication.releaseId)
    const approval = await fixture.database.client.query<{
      approver_id: string | null
      approver_source: string
      content_hash: string
      validation_hash: string
    }>(
      'select approver_id, approver_source, content_hash, validation_hash from catalog_approvals where change_set_revision_id=$1',
      [result.changeSet.revision.id],
    )
    expect(approval.rows[0]).toEqual({
      approver_id: null,
      approver_source: 'auto_publish_policy',
      content_hash: changeSet.revision.contentHash,
      validation_hash: result.changeSet.revision.validation!.validationHash,
    })
    expect(result.changeSet.revision.contentHash).toBe(changeSet.revision.contentHash)
    const manifest = await fixture.database.client.query<{
      published_by: string | null
      published_by_source: string
    }>(
      'select published_by, published_by_source from catalog_release_manifests where release_id=$1',
      [result.publication.releaseId],
    )
    expect(manifest.rows[0]).toEqual({
      published_by: null,
      published_by_source: 'auto_publish_policy',
    })
    const audit = await fixture.database.client.query<{
      action: string
      actor_kind: string
      actor_source: string | null
    }>(
      `select action, actor_kind, actor_source from audit_events
        where action in ('catalog.validated','catalog.submitted','catalog.approved','catalog.published')
        order by id desc limit 4`,
    )
    expect(audit.rows.map((row) => [row.action, row.actor_kind, row.actor_source])).toEqual([
      ['catalog.published', 'system', 'auto_publish_policy'],
      ['catalog.approved', 'system', 'auto_publish_policy'],
      ['catalog.submitted', 'system', 'auto_publish_policy'],
      ['catalog.validated', 'system', 'auto_publish_policy'],
    ])
  })

  it('B 변경이 섞이면 발행하지 않고, 사람의 검토를 위해 검증한 초안으로 남긴다', async () => {
    // Arrange
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const rates = [...BASE_RATES]
    rates[0] = '2.55'
    rates[1] = '2.80'
    const inputs = await importRates(rates)
    const changeSet = await create([inputs[0]!, inputs[1]!], firstReleaseId)

    // Act
    const result = await autoPublish(changeSet)

    // Assert
    expect(result).toMatchObject({ status: 'skipped', reason: 'NOT_ALL_GRADE_A' })
    expect(await head()).toBe(firstReleaseId)
  })

  it('조직 범위의 변경 세트는 등급과 관계없이 자동 발행하지 않는다', async () => {
    // Arrange
    const orgSource = randomUUID()
    await fixture.database.client.query(
      `insert into catalog_sources (id,kind,scope_key,organization_id,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'price',$2,$3,'manual_upload','price-file/1',true,24)`,
      [orgSource, 'org:' + ORG_ID.toLowerCase(), ORG_ID],
    )
    const allowOrg = await rejected(
      fixture.database.client.query('update catalog_sources set auto_publish=true where id=$1', [
        orgSource,
      ]),
    )
    const organization = { kind: 'organization', organizationId: ORG_ID } as const
    const created = await new CreateChangeSet(fixture.deps()).execute(changeSetContext(), {
      scope: organization,
      baseReleaseId: firstReleaseId,
      contractPolicy: 'contract_then_public',
      changes: [{ kind: 'remove', logicalKey: 'unused', reason: '시험' }],
    })

    // Act
    const code = await rejected(autoPublish(created))

    // Assert
    expect(allowOrg).toBe('23514')
    expect(code).toBe('FORBIDDEN')
  })

  it('두 자동 발행이 같은 기반에서 겹치면 먼저 완료한 발행만 반영하고, 다른 발행은 409 오류(VALIDATION_STALE)다', async () => {
    // Arrange: 두 변경 세트를 같은 현재 버전에서 검증·준비한 뒤 차례로 완료한다
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const first = await smallChange()
    const rates = [...BASE_RATES]
    rates[1] = '2.45'
    const second = await create([(await importRates(rates))[1]!], firstReleaseId)
    const publisher = autoPublisher()
    const preparedFirst = await publisher.prepare(SYSTEM, {
      changeSetId: first.id,
      expectedRevisionId: first.revision.id,
    })
    const preparedSecond = await publisher.prepare(SYSTEM, {
      changeSetId: second.id,
      expectedRevisionId: second.revision.id,
    })

    // Act
    const completed = await publisher.complete(SYSTEM, preparedFirst)
    const code = await rejected(publisher.complete(SYSTEM, preparedSecond))

    // Assert
    expect(completed.status).toBe('published')
    expect(code).toBe('VALIDATION_STALE')
    if (completed.status === 'published') expect(await head()).toBe(completed.publication.releaseId)
  })

  it('자동 발행한 버전을 철회하면 현재 버전이 이전 버전으로 돌아간다', async () => {
    // Arrange
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const result = await autoPublish(await smallChange())
    if (result.status !== 'published') throw new Error('발행하지 않았다.')

    // Act
    const withdrawn = await new WithdrawCatalogRelease(fixture.deps()).execute(changeSetContext(), {
      scope: { kind: 'public' },
      releaseId: result.publication.releaseId,
      replacementReleaseId: firstReleaseId,
      reason: '자동 발행 값을 다시 확인한다.',
    })

    // Assert
    expect(withdrawn).toMatchObject({ currentReleaseId: firstReleaseId })
    expect(await head()).toBe(firstReleaseId)
  })

  it('준비한 뒤 출처의 자동 발행 허용을 끄면 시스템 승인이 무효가 되어 발행하지 않고, 검증한 초안으로 남는다', async () => {
    // Arrange
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=true where id=$1',
      [sourceId],
    )
    const changeSet = await smallChange()
    const publisher = autoPublisher()
    const prepared = await publisher.prepare(SYSTEM, {
      changeSetId: changeSet.id,
      expectedRevisionId: changeSet.revision.id,
    })
    await fixture.database.client.query(
      'update catalog_sources set auto_publish=false where id=$1',
      [sourceId],
    )

    // Act
    const code = await rejected(publisher.complete(SYSTEM, prepared))

    // Assert
    expect(code).toBe('APPROVAL_REVOKED')
    expect(await head()).toBe(firstReleaseId)
    const stored = await fixture.database.client.query<{ status: string; approvals: number }>(
      `select s.status, (select count(*)::int from catalog_approvals a
         join catalog_change_set_revisions r on r.id=a.change_set_revision_id
         where r.change_set_id=s.id) as approvals
       from catalog_change_sets s where s.id=$1`,
      [changeSet.id],
    )
    expect(stored.rows[0]).toEqual({ status: 'draft', approvals: 0 })
  })
})
