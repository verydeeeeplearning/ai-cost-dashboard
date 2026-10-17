import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Client } from 'pg'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { valueOrThrow } from '@/application/errors'
import { ApplyHardwareOption } from '@/application/use-cases/apply-hardware-option'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import snapshotJson from '@/infrastructure/reference-data/benchmarks/2026-09-29-inferencex.json'
import candidateModelsJson from '@/infrastructure/reference-data/benchmarks/candidate-models.json'
import gpuPricesJson from '@/infrastructure/reference-data/gpu-prices/2026-09.json'
import { JsonCandidateModelRepository } from '@/infrastructure/reference-data/json-candidate-model-repository'
import { JsonGpuPriceCatalogRepository } from '@/infrastructure/reference-data/json-gpu-price-catalog-repository'
import { HttpBenchmarkRepository } from '@/infrastructure/reference-data/http-benchmark-repository'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { PARITY_SCENARIOS } from '../../support/scenarios'
import {
  firstOrganizationId,
  platformRequest,
  record,
  signIn,
  stringField,
} from './platform-test-helpers'

const DATABASE_URL = 'postgresql://postgres@127.0.0.1:5434/postgres?sslmode=disable'
const BASE = '2026-06-workbook'
const IMMUTABLE = 'public, max-age=31536000, immutable'
const PARSER = 'inferencex-benchmarks/1'
const RESOLUTIONS = [
  [2560, 1440],
  [1920, 1080],
  [1536, 864],
  [1440, 900],
  [390, 844],
] as const

interface SnapshotCurve {
  readonly id: string
  readonly model: string
  readonly hardwareId: string
  readonly framework: string
  readonly precision: string
  readonly specDecoding: string
  readonly disaggregated: boolean
  readonly benchmarkType: string
  readonly isl: number | null
  readonly osl: number | null
  readonly date: string
  readonly image?: string
  readonly runUrl?: string
  readonly dominatedCount: number
  readonly reducedCount: number
  readonly points: readonly (readonly (string | number)[])[]
}
const CURVES = snapshotJson.curves as readonly SnapshotCurve[]

/** 번들 스냅숏의 곡선을 수집 후보 원문(payloadVersion 1)으로 바꾼다. scale은 처리량 배수다. */
function payloadOf(curve: SnapshotCurve, scale = 1) {
  return {
    payloadVersion: 1,
    curveId: curve.id,
    model: curve.model,
    hardwareId: curve.hardwareId,
    framework: curve.framework,
    precision: curve.precision,
    specDecoding: curve.specDecoding,
    disaggregated: curve.disaggregated,
    benchmarkType: curve.benchmarkType,
    isl: curve.isl,
    osl: curve.osl,
    date: curve.date,
    metrics: {
      interactivity: 'mean_intvty',
      throughput: 'tput_per_gpu',
      unit: 'tokens_per_second_per_gpu',
    },
    selectionRule: 'pareto-frontier/max-64',
    points: curve.points.map(([interactivity, throughput, concurrency, runUrl]) => ({
      interactivity: String(interactivity),
      throughput: scale === 1 ? String(throughput) : (Number(throughput) * scale).toFixed(6),
      concurrency: Number(concurrency),
      ...(runUrl === undefined ? {} : { runUrl: String(runUrl) }),
    })),
    sourceRowCount: curve.points.length + curve.dominatedCount + curve.reducedCount,
    dominatedCount: curve.dominatedCount,
    reducedCount: curve.reducedCount,
    ...(curve.runUrl === undefined ? {} : { runUrl: curve.runUrl }),
    ...(curve.image === undefined ? {} : { image: curve.image }),
  }
}

async function ok(page: Page, method: 'GET' | 'POST', path: string, body?: object) {
  const response = await platformRequest(page, method, path, body)
  expect(response.status, `${path} ${JSON.stringify(response.body).slice(0, 500)}`).toBeLessThan(
    300,
  )
  return record(response.body)
}

async function capture(page: Page, name: string): Promise<void> {
  const directory = resolve(process.env.PLATFORM_TEST_CAPTURE_ROOT ?? 'captures', 'phase2c-5-7')
  await mkdir(directory, { recursive: true })
  for (const [width, height] of RESOLUTIONS) {
    await page.setViewportSize({ width, height })
    await page.mouse.move(0, 0)
    await page.evaluate(async () => {
      await document.fonts.ready
    })
    await page.screenshot({
      path: resolve(directory, `${name}-${width}x${height}.png`),
      fullPage: true,
    })
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth -
          document.documentElement.getBoundingClientRect().width,
      ),
      `${name} ${width}`,
    ).toBeLessThanOrEqual(0)
  }
  await page.setViewportSize({ width: 1920, height: 1080 })
}

/** 브라우저 앱과 같은 규칙으로 하드웨어를 적용한다. 성능 스냅숏은 서버의 K4에서 읽는다. */
function hardwareApplier(request: APIRequestContext, currentSnapshotId: () => string) {
  const fetchJson = async (path: string) => {
    const response = await request.get(path)
    return {
      status: response.status(),
      body: response.status() === 200 ? ((await response.json()) as unknown) : null,
    }
  }
  const benchmarks = new HttpBenchmarkRepository(fetchJson, {
    getCurrent: async () => ({
      priceReleaseId: BASE,
      benchmarkSnapshotId: currentSnapshotId(),
      gpuPriceCatalogId: 'gpu-prices-2026-09',
      modelPerformanceSnapshotId: 'epoch-2026-09-30',
    }),
  })
  const useCase = new ApplyHardwareOption({
    referenceData: new JsonReferenceDataRepository([workbookRelease], BASE),
    hasher: new Sha256Hasher(),
    benchmarks,
    // Playwright의 Node 환경은 번들 JSON의 동적 가져오기를 지원하지 않으므로, 같은 파일을 정적으로 가져온다.
    candidates: new JsonCandidateModelRepository(async () => candidateModelsJson),
    prices: new JsonGpuPriceCatalogRepository(async () => gpuPricesJson),
  })
  return {
    benchmarks,
    apply: async (input: ScenarioInput, hardwareId: string, workloadId: string) =>
      valueOrThrow(await useCase.execute(input, { hardwareId, settings: { workloadId } })),
  }
}

/**
 * 발행 성능 곡선의 선택·저장·재조회와 새 수집 뒤 과거 곡선 유지를 확인한다(2C 5-7, Test 5.16). 플랫폼 E2E 서버는 실제
 * 커넥터를 사용하므로, 외부 출처를 호출하지 않도록 InferenceX 수집 결과(번들 스냅숏의 실제 곡선)를 DB에 직접 준비하고,
 * 변경 세트·검증·승인·발행은 API로 진행한다. 끝나면 발행한 버전을 철회해 공개 현재 버전을 되돌린다.
 */
test.setTimeout(600_000)
test('발행 곡선을 선택·저장·재조회하고, 새 수집 뒤에도 저장한 곡선을 유지하며, 곡선이 다른 실행의 가격 전용 비교를 거부한다', async ({
  page,
  browser,
  baseURL,
}) => {
  await signIn(page, process.env.PLATFORM_TEST_OTHER_EDITOR_EMAIL!)
  const secondContext = await browser.newContext({ baseURL, locale: 'ko-KR' })
  const second = await secondContext.newPage()
  await signIn(second, process.env.PLATFORM_TEST_APPROVER_EMAIL!)
  const anonymous = await browser.newContext({ baseURL, locale: 'ko-KR' })
  const userIdOf = async (target: Page) =>
    stringField(record((await platformRequest(target, 'GET', '/api/me')).body).user, 'id')
  const users = [await userIdOf(page), await userIdOf(second)]
  const database = new Client({ connectionString: DATABASE_URL })
  await database.connect()
  const published: string[] = []
  try {
    for (const userId of users)
      await database.query(
        "insert into platform_roles (user_id,role,source) values ($1,'price_publisher','environment') on conflict do nothing",
        [userId],
      )
    const sourceId = randomUUID()
    await database.query(
      `insert into catalog_sources (id,kind,scope_key,connector_type,parser_version,enabled,freshness_hours)
       values ($1,'throughput','public','inferencex-benchmarks',$2,true,24)`,
      [sourceId, PARSER],
    )
    /** 수집 실행 1건, 원문 근거, 곡선 후보를 준비하고 후보 ID를 반환한다. */
    const ingest = async (payloads: readonly ReturnType<typeof payloadOf>[]) => {
      const runId = randomUUID()
      const evidenceId = randomUUID()
      await database.query(
        `insert into ingestion_runs (id,source_id,scope_key,trigger,dedup_key,parser_version,status,
           page_count,record_count,request_id,created_by,started_at,finished_at)
         values ($1,$2,'public','manual',$3,$4,'completed',1,$5,'e2e',$6,now(),now())`,
        [runId, sourceId, `manual:${runId}`, PARSER, payloads.length, users[0]],
      )
      const bytes = Buffer.from(JSON.stringify(payloads.map(({ curveId }) => curveId)))
      await database.query(
        `insert into source_evidence (id,source_id,run_id,scope_key,source_url,page_index,raw_hash,raw_bytes,
           byte_length,content_type,observed_at,parser_version,safe_response_metadata)
         values ($1,$2,$3,'public','https://inferencex.semianalysis.com/api/v1/benchmarks',0,$4,$5,$6,
           'application/json',now(),$7,'{"status":200}')`,
        [
          evidenceId,
          sourceId,
          runId,
          createHash('sha256').update(bytes).digest('hex'),
          bytes,
          bytes.byteLength,
          PARSER,
        ],
      )
      const ids: string[] = []
      for (const [index, payload] of payloads.entries()) {
        const id = randomUUID()
        const json = JSON.stringify(payload)
        await database.query(
          `insert into staged_records (id,source_id,run_id,evidence_id,scope_key,kind,logical_key,content_hash,
             payload,issues,row_location)
           values ($1,$2,$3,$4,'public','throughput',$5,$6,$7,'[]',$8)`,
          [
            id,
            sourceId,
            runId,
            evidenceId,
            `benchmark:${payload.curveId}`,
            createHash('sha256').update(json).digest('hex'),
            json,
            `benchmarks[${index}]`,
          ],
        )
        ids.push(id)
      }
      return ids
    }
    /** 후보로 변경 세트를 만들고, 검증·검토 요청·승인·발행을 거쳐 새 공개 현재 버전을 반환한다. */
    const publish = async (candidateIds: readonly string[], note: string) => {
      const base = stringField(await ok(page, 'GET', '/api/catalog/current'), 'releaseId')
      const created = await ok(page, 'POST', '/api/catalog/change-sets', {
        scope: 'public',
        baseReleaseId: base,
        note,
        changes: candidateIds.map((candidateId) => ({ kind: 'candidate', candidateId })),
      })
      const path = `/api/catalog/change-sets/${stringField(created, 'id')}`
      const validated = await ok(page, 'POST', `${path}/validate`, {
        expectedRevisionId: stringField(created.revision, 'id'),
      })
      const submitted = await ok(page, 'POST', `${path}/submit`, {
        expectedRevisionId: stringField(validated.revision, 'id'),
      })
      const revision = record(submitted.revision)
      const validation = record(revision.validation)
      const approved = await ok(second, 'POST', `${path}/approve`, {
        expectedRevisionId: stringField(revision, 'id'),
        contentHash: stringField(revision, 'contentHash'),
        validationHash: stringField(validation, 'validationHash'),
        acknowledgedWarnings: (
          validation.issues as { code: string; severity: string; logicalKey: string | null }[]
        )
          .filter((issue) => issue.severity === 'warning')
          .map((issue) => `${issue.code}:${issue.logicalKey ?? '*'}`),
      })
      await ok(page, 'POST', `${path}/publish`, {
        expectedRevisionId: stringField(approved.revision, 'id'),
        expectedCurrentReleaseId: base,
      })
      const releaseId = stringField(await ok(page, 'GET', '/api/catalog/current'), 'releaseId')
      expect(releaseId).not.toBe(base)
      published.push(releaseId)
      return releaseId
    }

    // 1. 번들 스냅숏의 실제 곡선 전체를 수집 후보로 준비하고 발행한다.
    const first = await publish(
      await ingest(CURVES.map((curve) => payloadOf(curve))),
      '성능 곡선 발행 E2E',
    )
    const firstSnapshot = `release-${first}`
    const current = await ok(page, 'GET', '/api/catalog/current')
    expect(stringField(record(current.data), 'benchmarkSnapshotId')).toBe(firstSnapshot)
    const listed = await anonymous.request.get('/api/benchmarks?hardware=b200&limit=5')
    expect(listed.status()).toBe(200)
    expect(((await listed.json()) as { items: unknown[] }).items).toHaveLength(5)
    const k4 = await anonymous.request.get(`/api/benchmarks/snapshots/${firstSnapshot}`)
    expect(k4.status()).toBe(200)
    expect(k4.headers()['cache-control']).toBe(IMMUTABLE)
    const firstDocument = (await k4.json()) as { contentHash: string; curves: unknown[] }
    expect(firstDocument.curves).toHaveLength(CURVES.length)

    // 2. 새 견적의 하드웨어 비교 화면은 발행 버전의 곡선을 사용한다.
    const viewer = await anonymous.newPage()
    await viewer.setViewportSize({ width: 1920, height: 1080 })
    await viewer.goto('/hardware?example=1')
    expect(new URL(viewer.url()).searchParams.get('example')).toBe('1')
    await expect(viewer.getByText(new RegExp(`공개 발행 버전 ${first}`))).toBeVisible({
      timeout: 60_000,
    })
    await expect(
      viewer.getByText(/첫 토큰 지연과 꼬리 지연\(p99\)은 측정 곡선에 포함하지 않으므로/),
    ).toBeVisible()
    await capture(viewer, 'hardware-published-curves')

    // 3. 형식 5 시나리오에 B200 발행 곡선을 적용해 저장하고, 서버 계산과 재조회를 확인한다.
    let currentSnapshot = firstSnapshot
    const applier = hardwareApplier(anonymous.request, () => currentSnapshot)
    const format5: ScenarioInput = {
      ...PARITY_SCENARIOS[0]![1],
      schemaVersion: 5,
      references: {
        publicReleaseId: BASE,
        contractReleaseId: null,
        contractPolicy: 'public_only',
        valuationDate: '2026-09-30',
        exchangeRateRevisionId: null,
        throughputSelections: [],
      },
    }
    const b200 = await applier.apply(format5, 'b200', 'research')
    const selection = b200.scenario.references!.throughputSelections[0]!
    expect(b200.scenario.hardwareOptions![0]!.snapshotId).toBe(firstSnapshot)
    expect(selection).toMatchObject({ workloadId: 'research', utilization: '0.75' })
    const project = await ok(page, 'POST', '/api/projects', {
      organizationId: await firstOrganizationId(page),
      name: '성능 곡선 선택 시험',
      defaultCurrency: 'USD',
    })
    const projectId = stringField(project, 'id')
    const saved = await ok(page, 'POST', `/api/projects/${projectId}/scenarios`, {
      name: 'B200 발행 곡선',
      input: b200.scenario,
    })
    const savedRevision = stringField(saved.revision, 'id')
    const runA = await ok(page, 'POST', '/api/calculations', { scenarioRevisionId: savedRevision })
    expect([runA.status, runA.completeness]).toEqual(['completed', 'complete'])
    const reloaded = await ok(page, 'GET', `/api/scenario-revisions/${savedRevision}`)
    expect(JSON.stringify(reloaded)).toContain(selection.revisionId)
    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto(`/mix?rev=${savedRevision}`)
    await expect(page.getByText(b200.optionName).first()).toBeVisible({ timeout: 60_000 })

    // 4. 다른 곡선(H100)을 같은 업무에 적용한 실행은 가격 전용 비교를 거부하고, 가정 변경 비교는 허용한다.
    const h100 = await applier.apply(b200.scenario, 'h100', 'research')
    const other = await ok(page, 'POST', `/api/projects/${projectId}/scenarios`, {
      name: 'H100 발행 곡선',
      input: h100.scenario,
    })
    const runB = await ok(page, 'POST', '/api/calculations', {
      scenarioRevisionId: stringField(other.revision, 'id'),
    })
    expect(runB.status).toBe('completed')
    const priceOnly = await platformRequest(page, 'POST', '/api/comparisons', {
      projectId,
      kind: 'price_refresh',
      baselineRunId: stringField(runA, 'id'),
      runIds: [stringField(runA, 'id'), stringField(runB, 'id')],
    })
    expect(priceOnly.status).toBe(422)
    expect(JSON.stringify(priceOnly.body)).toContain('KIND_MISMATCH')
    const assumption = await platformRequest(page, 'POST', '/api/comparisons', {
      projectId,
      kind: 'mixed_change',
      baselineRunId: stringField(runA, 'id'),
      runIds: [stringField(runA, 'id'), stringField(runB, 'id')],
    })
    expect(assumption.status).toBe(201)

    // 5. 새 수집이 B200 곡선을 바꿔 발행해도, 저장한 개정본은 처음 발행 버전의 곡선과 결과를 유지한다.
    const curveId = b200.scenario.hardwareOptions![0]!.workloads.research!.curveId
    const changed = CURVES.find(({ id }) => id === curveId)!
    const secondRelease = await publish(
      await ingest([payloadOf(changed, 0.5)]),
      '성능 곡선 새 수집 E2E',
    )
    currentSnapshot = `release-${secondRelease}`
    const latest = await ok(page, 'GET', '/api/catalog/current')
    expect(stringField(record(latest.data), 'benchmarkSnapshotId')).toBe(currentSnapshot)
    const again = await anonymous.request.get(`/api/benchmarks/snapshots/${firstSnapshot}`)
    expect(((await again.json()) as { contentHash: string }).contentHash).toBe(
      firstDocument.contentHash,
    )
    const newer = await applier.benchmarks.getSnapshot(currentSnapshot)
    expect(newer.curves.find(({ id }) => id === curveId)?.revisionId).not.toBe(selection.revisionId)
    const resaved = await ok(
      page,
      'POST',
      `/api/scenarios/${stringField(saved.scenario, 'id')}/revisions`,
      {
        expectedRevisionId: savedRevision,
        input: b200.scenario,
        note: '새 수집 뒤 다시 저장',
      },
    )
    const rerun = await ok(page, 'POST', '/api/calculations', {
      scenarioRevisionId: stringField(resaved.revision, 'id'),
    })
    expect(stringField(rerun, 'resultHash')).toBe(stringField(runA, 'resultHash'))

    // 6. 가격 관리의 성능 탭은 현재 발행 버전의 곡선과 원문 근거를 표시한다.
    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.goto('/settings/data')
    await page.getByRole('tab', { name: '성능' }).click()
    await expect(
      page.getByRole('heading', { name: new RegExp(`발행한 성능 곡선\\(${secondRelease}\\)`) }),
    ).toBeVisible()
    await expect(page.getByRole('table', { name: '발행한 성능 곡선' })).toBeVisible()
    await capture(page, 'settings-benchmarks-tab')
  } finally {
    // 공개 현재 버전을 기존 버전으로 되돌린다. 철회한 버전의 원문과 스냅숏은 과거 결과를 위해 남는다.
    for (const releaseId of [...published].reverse())
      await platformRequest(page, 'POST', `/api/catalog/releases/${releaseId}/withdraw`, {
        scope: 'public',
        replacementReleaseId: BASE,
        reason: '성능 곡선 E2E 뒤 기존 버전으로 되돌림',
      })
    for (const userId of users)
      await database.query(
        "delete from platform_roles where user_id=$1 and role='price_publisher' and source='environment'",
        [userId],
      )
    await database.end()
    await anonymous.close()
    await secondContext.close()
  }
})
