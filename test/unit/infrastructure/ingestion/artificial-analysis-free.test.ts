import { describe, expect, it, vi } from 'vitest'
import {
  ArtificialAnalysisFreeConnector,
  ARTIFICIAL_ANALYSIS_FREE_URL,
} from '@/infrastructure/ingestion/artificial-analysis/free-connector'
import {
  SourceHttpClient,
  type FetchLike,
} from '@/infrastructure/ingestion/http/source-http-client'
import { sourceEndpointOf } from '@/infrastructure/ingestion/source-registry'
import { RegisteredSourceConnectors } from '@/infrastructure/ingestion/registered-source-connectors'
import { CandidateModelPerformanceCompiler } from '@/infrastructure/publication/model-performance-compiler'
import { normalizeModelPerformanceRows } from '@/application/platform/catalog/normalize-model-performance-rows'
import type { ModelPerformanceCompiler } from '@/application/platform/ports/model-performance-compiler'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { parseModelPerformanceSnapshot } from '@/infrastructure/reference-data/json-model-performance-repository'
import { HttpModelPerformanceRepository } from '@/infrastructure/reference-data/http-model-performance-repository'
import { Decimal } from '@/domain/value-objects/decimal'

const KEY = 'aa-fixture-secret-key'
const fixture = (page = 1, totalPages = 1) => ({
  tier: 'free',
  intelligence_index_version: 4.3,
  pagination: { page, page_size: 200, total_pages: totalPages, has_more: page < totalPages },
  data: [
    {
      id: '10000000-0000-4000-8000-000000000001',
      name: '성능 시험 모델',
      slug: 'fixture-model',
      release_date: null,
      model_creator: { id: '20000000-0000-4000-8000-000000000001', name: '시험 공급업체' },
      evaluations: {
        artificial_analysis_intelligence_index: 42.7,
        artificial_analysis_coding_index: null,
        artificial_analysis_agentic_index: 0,
      },
      pricing: { price_1m_input_tokens: 0.15, price_1m_output_tokens: null },
      performance: {
        median_output_tokens_per_second: 80.25,
        median_time_to_first_token_seconds: null,
      },
    },
  ],
})
function connector(
  fetch: FetchLike,
  env: Record<string, string> = { ARTIFICIAL_ANALYSIS_API_KEY: KEY },
) {
  const endpoint = sourceEndpointOf('artificial-analysis-free')!
  return new ArtificialAnalysisFreeConnector(
    new SourceHttpClient(endpoint, {
      fetch,
      env,
      lookup: async () => ['20.1.1.1'],
      now: () => new Date('2026-10-02T00:00:00Z'),
    }),
  )
}

describe('AA 무료 내부 성능 출처', () => {
  async function performanceInput() {
    const uuid = (part: number) => `00000000-0000-4000-8000-${String(part).padStart(12, '0')}`
    const scope = { kind: 'organization' as const, organizationId: uuid(1) },
      sourceId = uuid(2)
    const source = {
      id: sourceId,
      kind: 'model_performance' as const,
      scope,
      connectorType: 'artificial-analysis-free',
      parserVersion: 'artificial-analysis-free/1',
      enabled: false,
      autoPublish: false,
    }
    const run = {
      id: uuid(3),
      sourceId,
      scope,
      trigger: 'manual' as const,
      dedupKey: 'fixture',
      parserVersion: source.parserVersion,
      status: 'completed' as const,
      pageCount: 2,
      recordCount: 2,
      lastErrorCode: null,
      requestId: 'aa-pages',
      createdBy: uuid(4),
      createdAt: new Date('2026-10-02T00:00:00Z'),
      finishedAt: new Date('2026-10-02T00:00:00Z'),
      cursor: null,
    }
    const input: Parameters<ModelPerformanceCompiler['compile']>[0] = {
      source,
      run,
      candidates: [],
      evidence: [],
      excluded: [],
    }
    const evidence = [],
      candidates = []
    for (const pageIndex of [0, 1]) {
      const value = fixture(pageIndex + 1, 2)
      value.data[0]!.id = uuid(10 + pageIndex)
      value.data[0]!.name = '시험 모델 ' + pageIndex
      const page = await connector(async () => new Response(JSON.stringify(value))).fetchPage(
        pageIndex === 0 ? null : '2',
      )
      const rawHash = await new Sha256Hasher().sha256HexOfBytes(page.evidence.bytes),
        evidenceId = uuid(20 + pageIndex)
      evidence.push({
        id: evidenceId,
        sourceId,
        runId: run.id,
        scope,
        sourceUrl: page.evidence.sourceUrl,
        pageIndex,
        rawHash,
        byteLength: page.evidence.bytes.length,
        contentType: 'application/json' as const,
        observedAt: page.evidence.observedAt,
        parserVersion: source.parserVersion,
      })
      const mapping = {
        sourceId,
        providerModelId: value.data[0]!.id,
        channel: 'artificial-analysis',
        region: null,
        modelId: 'model-' + pageIndex,
        modelRevisionId: uuid(30 + pageIndex),
        aliasId: uuid(40 + pageIndex),
      }
      const normalized = normalizeModelPerformanceRows(
        page.modelPerformanceRows!,
        run,
        [mapping],
        rawHash,
      )[0]!
      expect(normalized.issues).toEqual([])
      candidates.push({
        ...normalized,
        id: uuid(50 + pageIndex),
        sourceId,
        runId: run.id,
        evidenceId,
        scope,
        contentHash: 'a'.repeat(64),
        state: 'pending' as const,
      })
    }
    return { ...input, evidence, candidates }
  }

  async function compiledDocument(input: Awaited<ReturnType<typeof performanceInput>>) {
    const compiled = await new CandidateModelPerformanceCompiler().compile(input)
    return {
      ...compiled.payload,
      snapshotId: compiled.snapshotId,
      contentHash: compiled.contentHash,
      source: { ...compiled.payload.source, ...compiled.sourceMetadata },
    }
  }

  function withReferenceValues(
    input: Awaited<ReturnType<typeof performanceInput>>,
    sourceValues: Record<string, unknown>,
  ) {
    return {
      ...input,
      candidates: input.candidates.map((row, index) =>
        index === 0 ? { ...row, payload: { ...row.payload, sourceValues } } : row,
      ),
    }
  }

  it('보존한 AA 가격과 median을 단위 있는 읽기 값으로 소비하고 0과 누락을 구분합니다', async () => {
    const input = await performanceInput()
    const selected = withReferenceValues(input, {
      pricing: { price_1m_input_tokens: '0.15', price_1m_cache_hit_tokens: '0' },
      performance: {
        median_output_tokens_per_second: '80.25',
        median_time_to_first_token_seconds: null,
        median_time_to_first_answer_token_seconds: '0',
        median_end_to_end_response_time_seconds: '1.25',
      },
    })
    const document = await compiledDocument(selected),
      before = JSON.stringify(document),
      snapshot = await parseModelPerformanceSnapshot(document.snapshotId, document)
    if (
      snapshot.schemaVersion !== 2 ||
      snapshot.source.key !== 'artificial-analysis' ||
      input.source.scope.kind !== 'organization' ||
      snapshot.source.scope?.kind !== 'organization' ||
      snapshot.source.scope.organizationId !== input.source.scope.organizationId
    )
      throw new Error('등록한 조직 AA 형식2 fixture의 조회 범위가 필요합니다.')
    const values = snapshot.models[0]!.referenceValues!
    expect(values.pricing?.unit).toBe('USD/1M tokens')
    expect(values.pricing?.currency).toBe('USD')
    expect(values.pricing?.inputTokens?.toString()).toBe('0.15')
    expect(values.pricing?.cacheReadTokens?.toString()).toBe('0')
    expect(values.pricing?.outputTokens).toBeNull()
    expect(values.pricing?.cacheWriteTokens).toBeNull()
    expect(values.performance?.statistic).toBe('median')
    expect(values.performance?.outputTokensPerSecond?.toString()).toBe('80.25')
    expect(values.performance?.timeToFirstTokenSeconds).toBeNull()
    expect(values.performance?.timeToFirstAnswerTokenSeconds?.toString()).toBe('0')
    expect(values.performance?.endToEndSeconds?.toString()).toBe('1.25')
    expect(values.pricing?.inputTokens).toBeInstanceOf(Decimal)
    expect(Object.isFrozen(values)).toBe(true)
    expect(snapshot.contentHash).toBe(document.contentHash)
    expect(snapshot.source.scope).toEqual(input.source.scope)
    expect(snapshot.source.license).toContain('internal use only')
    expect(JSON.stringify(document)).toBe(before)
  })

  it('미제공 가격과 성능을 0으로 채우지 않고 잘못된 선택 필드는 거부합니다', async () => {
    const input = await performanceInput()
    const document = await compiledDocument(
        withReferenceValues(input, { pricing: null, performance: null }),
      ),
      snapshot = await parseModelPerformanceSnapshot(document.snapshotId, document)
    if (
      snapshot.schemaVersion !== 2 ||
      snapshot.source.key !== 'artificial-analysis' ||
      input.source.scope.kind !== 'organization' ||
      snapshot.source.scope?.kind !== 'organization' ||
      snapshot.source.scope.organizationId !== input.source.scope.organizationId
    )
      throw new Error('등록한 조직 AA 형식2 fixture의 조회 범위가 필요합니다.')
    expect(snapshot.models[0]!.referenceValues).toEqual({ pricing: null, performance: null })
    for (const invalid of ['-1', 'unknown', 1]) {
      const invalidDocument = await compiledDocument(
        withReferenceValues(input, { pricing: { price_1m_input_tokens: invalid } }),
      )
      await expect(
        parseModelPerformanceSnapshot(invalidDocument.snapshotId, invalidDocument),
      ).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
    }
  })

  it('HTTP 조직 reader의 typed 값도 현재 권한을 재검사하고 이전 성공을 반환하지 않습니다', async () => {
    const document = await compiledDocument(await performanceInput())
    const parsed = await parseModelPerformanceSnapshot(document.snapshotId, document)
    const scope = parsed.source.scope
    if (scope?.kind !== 'organization')
      throw new Error('조직 성능 fixture의 고정 조회 범위가 필요합니다.')
    let allowed = true
    const repository = new HttpModelPerformanceRepository(
      async (path) => ({
        status: allowed ? 200 : 403,
        body: path.endsWith('/status')
          ? {
              snapshotId: document.snapshotId,
              scope,
              current: true,
              withdrawal: null,
            }
          : document,
      }),
      {
        getCurrent: async () => ({
          priceReleaseId: 'price-fixture',
          benchmarkSnapshotId: 'benchmark-fixture',
          gpuPriceCatalogId: 'gpu-fixture',
          modelPerformanceSnapshotId: document.snapshotId,
        }),
      },
    )
    expect(
      (
        await repository.getSnapshot(document.snapshotId)
      ).models[0]!.referenceValues?.pricing?.inputTokens?.toString(),
    ).toBe('0.15')
    allowed = false
    await expect(repository.getSnapshot(document.snapshotId)).rejects.toMatchObject({
      code: 'MODEL_PERFORMANCE_SNAPSHOT_NOT_FOUND',
    })
  })

  it('가격·시간·처리량 8개 필드의 음수를 읽기 값으로 승인하지 않습니다', async () => {
    const input = await performanceInput()
    const fields = {
      pricing: [
        'price_1m_input_tokens',
        'price_1m_output_tokens',
        'price_1m_cache_hit_tokens',
        'price_1m_cache_write_tokens',
      ],
      performance: [
        'median_output_tokens_per_second',
        'median_time_to_first_token_seconds',
        'median_time_to_first_answer_token_seconds',
        'median_end_to_end_response_time_seconds',
      ],
    }
    for (const [group, names] of Object.entries(fields)) {
      for (const field of names) {
        const document = await compiledDocument(
          withReferenceValues(input, { [group]: { [field]: '-1' } }),
        )
        await expect(
          parseModelPerformanceSnapshot(document.snapshotId, document),
        ).rejects.toMatchObject({ code: 'REFERENCE_DATA_INVALID' })
      }
    }
  })

  it('여러 페이지의 원문 해시·무료 지수·조건을 보존하고 날짜·근거 ID가 바뀌어도 같은 내용을 생성한다', async () => {
    const input = await performanceInput(),
      compiler = new CandidateModelPerformanceCompiler()
    const first = await compiler.compile(input)
    const later = await compiler.compile({
      ...input,
      evidence: input.evidence.map((row) => ({
        ...row,
        id: 'other-' + row.id,
        observedAt: new Date('2026-10-03T00:00:00Z'),
      })),
    })
    expect(later.snapshotId).toBe(first.snapshotId)
    expect(first.payload).toMatchObject({
      source: {
        scope: input.source.scope,
        rawPageHashes: input.evidence.map(({ pageIndex, rawHash }) => ({ pageIndex, rawHash })),
      },
      models: [
        { sourceValues: { pricing: { price_1m_input_tokens: '0.15' } } },
        { sourceValues: { performance: { median_output_tokens_per_second: '80.25' } } },
      ],
    })
    expect(first.sourceMetadata).toMatchObject({
      requestHashBasis: 'ordered_page_hashes',
      requests: [{ pageIndex: 0 }, { pageIndex: 1 }],
    })
    const changed = await compiler.compile({
      ...input,
      evidence: input.evidence.map((row, index) =>
        index === 1 ? { ...row, rawHash: 'b'.repeat(64) } : row,
      ),
    })
    expect(changed.snapshotId).not.toBe(first.snapshotId)
  })

  it('다른 AA 지수 버전과 공개 범위의 자료를 같은 성능 발행으로 변환하지 않는다', async () => {
    const input = await performanceInput(),
      compiler = new CandidateModelPerformanceCompiler()
    await expect(
      compiler.compile({
        ...input,
        candidates: input.candidates.map((row, index) =>
          index === 1
            ? { ...row, payload: { ...row.payload, intelligenceIndexVersion: '4.2' } }
            : row,
        ),
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(
      compiler.compile({ ...input, source: { ...input.source, scope: { kind: 'public' } } }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
  it('무료 경로·서버 키·안전한 원문과 안정적인 모델 ID를 사용하고 없는 필드를 생성하지 않는다', async () => {
    const fetch = vi.fn<FetchLike>(
      async () =>
        new Response(JSON.stringify(fixture()), {
          headers: { 'content-type': 'application/json', etag: KEY },
        }),
    )
    const page = await connector(fetch).fetchPage(null)
    expect(fetch.mock.calls[0]![0]).toBe(ARTIFICIAL_ANALYSIS_FREE_URL + '?page=1')
    expect(new Headers(fetch.mock.calls[0]![1]?.headers).get('x-api-key')).toBe(KEY)
    expect(page.evidence.metadata.etag).toBeUndefined()
    expect(page.modelPerformanceRows?.[0]).toMatchObject({
      providerModelId: fixture().data[0]!.id,
      channel: 'artificial-analysis',
      region: null,
      payload: {
        scores: [
          {
            metric: 'artificial_analysis_intelligence_index',
            value: '42.7',
            conditions: { intelligence_index_version: '4.3' },
          },
          { metric: 'artificial_analysis_agentic_index', value: '0', conditions: {} },
        ],
        releaseDate: null,
      },
    })
    const payload = page.modelPerformanceRows![0]!.payload
    expect(payload).not.toHaveProperty('contextTokens')
    expect(payload).not.toHaveProperty('providers')
    expect(payload).not.toHaveProperty('weights')
    expect(page.rows).toEqual([])
    expect(page.nextCursor).toBeNull()
    expect(page.listComplete).toBe(true)
    expect(JSON.stringify(page)).not.toContain(KEY)
  })

  it('키가 없으면 네트워크를 호출하지 않고 연결 전 상태를 반환한다', async () => {
    const fetch = vi.fn<FetchLike>()
    await expect(connector(fetch, {}).fetchPage(null)).rejects.toMatchObject({
      code: 'SOURCE_NOT_CONFIGURED',
      retryable: false,
    })
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([401, 403, 429])(
    '%s 응답과 키를 포함한 오류 본문을 원문·오류에 보존하지 않는다',
    async (status) => {
      const error = await connector(async () => new Response(KEY, { status }))
        .fetchPage(null)
        .catch((error) => error)
      expect(error.code).toBe(status === 429 ? 'SOURCE_RATE_LIMITED' : 'SOURCE_HTTP_ERROR')
      expect(JSON.stringify(error)).not.toContain(KEY)
    },
  )

  it('페이지별 원문을 보존하고 종료 메타데이터가 상충하면 전체 성공으로 처리하지 않는다', async () => {
    const first = await connector(
      async () => new Response(JSON.stringify(fixture(1, 2))),
    ).fetchPage(null)
    expect(first.nextCursor).toBe('2')
    const last = await connector(async () => new Response(JSON.stringify(fixture(2, 2)))).fetchPage(
      '2',
    )
    expect(last.nextCursor).toBeNull()
    const inconsistent = { ...fixture(), pagination: { ...fixture().pagination, has_more: true } }
    await expect(
      connector(async () => new Response(JSON.stringify(inconsistent))).fetchPage(null),
    ).rejects.toMatchObject({ code: 'SOURCE_STRUCTURE_CHANGED' })
    await expect(connector(vi.fn()).fetchPage('https://other.example')).rejects.toMatchObject({
      code: 'SOURCE_CURSOR_INVALID',
    })
  })

  it('필드 누락·null은 없는 점수로 남기며 잘못된 점수 형식과 중복 ID는 거부한다', async () => {
    const missing = fixture()
    missing.data[0]!.evaluations = {} as (typeof missing.data)[0]['evaluations']
    expect(
      (await connector(async () => new Response(JSON.stringify(missing))).fetchPage(null))
        .modelPerformanceRows?.[0]?.payload.scores,
    ).toEqual([])
    for (const data of [
      { ...fixture(), data: [...fixture().data, ...fixture().data] },
      {
        ...fixture(),
        data: [
          {
            ...fixture().data[0],
            evaluations: { artificial_analysis_intelligence_index: 'invalid' },
          },
        ],
      },
      { models: [] },
    ]) {
      await expect(
        connector(async () => new Response(JSON.stringify(data))).fetchPage(null),
      ).rejects.toMatchObject({ code: 'SOURCE_STRUCTURE_CHANGED' })
    }
  })

  it('AA 커넥터는 조직 성능 출처에만 생성하고 공개 또는 가격 출처에 연결하지 않는다', () => {
    const source = {
      id: 'source',
      kind: 'model_performance' as const,
      scope: { kind: 'organization' as const, organizationId: 'org' },
      connectorType: 'artificial-analysis-free',
      parserVersion: 'artificial-analysis-free/1',
      enabled: true,
      autoPublish: false,
    }
    const registry = new RegisteredSourceConnectors()
    expect(registry.connectorFor(source)).toBeInstanceOf(ArtificialAnalysisFreeConnector)
    expect(registry.connectorFor({ ...source, scope: { kind: 'public' } })).toBeNull()
    expect(registry.connectorFor({ ...source, kind: 'price' })).toBeNull()
  })

  it('성공 응답에 서버 키가 반사되면 저장 가능한 원문을 반환하지 않는다', async () => {
    const body = { ...fixture(), echo: KEY }
    const error = await connector(async () => new Response(JSON.stringify(body)))
      .fetchPage(null)
      .catch((error) => error)
    expect(error.code).toBe('SOURCE_SENSITIVE_RESPONSE')
    expect(JSON.stringify(error)).not.toContain(KEY)
    const escaped = JSON.stringify(body).replace(
      KEY,
      [...KEY].map((char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0')).join(''),
    )
    await expect(
      connector(async () => new Response(escaped)).fetchPage(null),
    ).rejects.toMatchObject({ code: 'SOURCE_SENSITIVE_RESPONSE' })
  })
})
