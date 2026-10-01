import { describe, expect, it } from 'vitest'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import {
  ExecuteSourceRun,
  INGESTION_LEASE_MS,
  INGESTION_PAGE_RESERVE_MS,
} from '@/application/platform/use-cases/ingestion/execute-source-run'
import {
  CONTEXT,
  FakeConnector,
  ManualClock,
  MemoryIngestion,
  PAGES,
  page,
  SOURCE,
} from '../../../../support/ingestion-fakes'

function setup(connector: FakeConnector, clock = new ManualClock(), budgetMs = 240_000) {
  const store = new MemoryIngestion()
  let sequence = 0
  const executor = new ExecuteSourceRun({
    unitOfWork: store.unitOfWork(),
    connectors: { connectorFor: (source) => (source.id === SOURCE.id ? connector : null) },
    ids: { next: () => `id-${++sequence}` },
    hasher: {
      sha256Hex: async (text) => text.length.toString(16).padStart(64, '0'),
      sha256HexOfBytes: async (bytes) => bytes.byteLength.toString(16).padStart(64, '0'),
    },
    clock,
    budgetMs,
  })
  return { store, executor, clock }
}

describe('수집 실행과 페이지 체크포인트(2C 4-5, UC17)', () => {
  it('성능 행을 가격과 별도로 저장하고 고정 모델·대응·원문 해시를 연결한다', async () => {
    const response = {
      ...page(null, null, 0),
      modelPerformanceRows: [
        {
          providerModelId: 'New Model',
          channel: 'epoch',
          region: null,
          location: 'benchmark.csv[0]',
          payload: {
            name: 'New Model',
            scores: [{ metric: 'gpqa_diamond', value: '0.8', conditions: { model_version: 'v1' } }],
          },
        },
      ],
    }
    const { store, executor } = setup(new FakeConnector({ first: response }))
    store.modelMappings = [
      {
        sourceId: SOURCE.id,
        providerModelId: 'New Model',
        channel: 'epoch',
        region: null,
        modelId: 'new-model',
        modelRevisionId: 'model-revision',
        aliasId: 'model-alias',
      },
    ]
    store.runs.set('run-1', { ...store.run(), modelMappingReleaseId: 'fixed-model-release' })
    const result = await executor.execute(CONTEXT, 'run-1')
    expect(result.recordCount).toBe(1)
    expect(store.candidates[0]).toMatchObject({
      kind: 'model_performance',
      state: 'pending',
      payload: {
        modelId: 'new-model',
        modelRevisionId: 'model-revision',
        modelAliasId: 'model-alias',
        rawHash: expect.any(String),
        parserVersion: 'fake/1',
        scores: [{ metric: 'gpqa_diamond', value: '0.8', conditions: { model_version: 'v1' } }],
      },
    })
    expect(store.candidates[0]!.issues).toEqual([])
  })

  it('미대응 성능과 잘못된 점수도 원문과 보류 사유를 유지하고 현재 자료를 바꾸지 않는다', async () => {
    const response = {
      ...page(null, null, 0),
      modelPerformanceRows: [
        {
          providerModelId: 'Unknown Model',
          channel: 'epoch',
          region: null,
          location: 'benchmark.csv[0]',
          payload: {
            name: 'Unknown Model',
            scores: [{ metric: 'gpqa_diamond', value: '1.2', conditions: {} }],
          },
        },
      ],
    }
    const { store, executor } = setup(new FakeConnector({ first: response }))
    await executor.execute(CONTEXT, 'run-1')
    expect(store.candidates[0]).toMatchObject({
      kind: 'model_performance',
      payload: { modelId: null },
    })
    expect(store.candidates[0]!.issues.map(({ code }) => code)).toEqual(
      expect.arrayContaining(['MODEL_UNRESOLVED', 'MODEL_PERFORMANCE_INVALID']),
    )
  })
  it('페이지 커서가 끝나도 모델 목록이 일부면 후보를 보존하고 전체 수집 성공으로 표시하지 않는다', async () => {
    const response = {
      ...page(null, null, 0),
      listComplete: false,
      modelRows: [
        {
          providerModelId: 'lab/new-model',
          channel: 'openrouter',
          region: null,
          location: 'data[0]',
          payload: { name: 'New Model' },
        },
      ],
    }
    const { store, executor } = setup(new FakeConnector({ first: response }))
    const result = await executor.execute(CONTEXT, 'run-1')
    expect(result).toMatchObject({
      status: 'partial',
      lastErrorCode: 'SOURCE_LIST_INCOMPLETE',
      recordCount: 1,
    })
    expect(store.candidates).toHaveLength(1)
  })
  it('등록한 models.dev 모델 출처의 전체 JSON은 5MiB를 넘어도 8MiB까지 그대로 보관한다', async () => {
    const response = page(null, null, 0)
    const bytes = new TextEncoder().encode(JSON.stringify({ padding: 'x'.repeat(5 * 1024 * 1024) }))
    const { store, executor } = setup(
      new FakeConnector({
        first: {
          ...response,
          evidence: { ...response.evidence, bytes, sourceUrl: 'https://models.dev/api.json' },
        },
      }),
    )
    store.sources.set(SOURCE.id, { ...SOURCE, kind: 'model', connectorType: 'models-dev-api' })
    const result = await executor.execute(CONTEXT, 'run-1')
    expect(result.status).toBe('completed')
    expect(store.evidence[0]!.byteLength).toBe(bytes.byteLength)
  })
  it('가격 없는 신규 모델도 원문 위치와 미대응 사유를 후보로 저장하고 검토를 대기한다', async () => {
    const response = {
      ...page(null, null, 0),
      modelRows: [
        {
          providerModelId: 'lab/new-model',
          channel: 'openrouter',
          region: null,
          location: 'data[0]',
          payload: { name: 'New Model', contextWindow: 'many', maxOutput: null },
        },
      ],
    }
    const { store, executor } = setup(new FakeConnector({ first: response }))
    const result = await executor.execute(CONTEXT, 'run-1')
    expect(result).toMatchObject({ status: 'completed', pageCount: 1, recordCount: 1 })
    expect(store.candidates[0]).toMatchObject({
      kind: 'model',
      state: 'pending',
      rowLocation: 'data[0]',
      payload: {
        providerModelId: 'lab/new-model',
        modelId: null,
        mappingStatus: 'unresolved',
        qualityTier: null,
        weights: null,
        contextWindow: null,
      },
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'MODEL_UNRESOLVED' }),
        expect.objectContaining({ code: 'MODEL_METADATA_INVALID', field: 'contextWindow' }),
      ]),
    })
    expect(store.evidence).toHaveLength(1)
  })

  it('신규 모델을 저장한 다음 페이지가 실패하면 발견 후보를 보존하고 완전 수집으로 표시하지 않는다', async () => {
    const first = {
      ...page(null, 'next', 0),
      modelRows: [
        {
          providerModelId: 'lab/new-model',
          channel: 'openrouter',
          region: null,
          location: 'data[0]',
          payload: { name: 'New Model' },
        },
      ],
    }
    const { store, executor } = setup(
      new FakeConnector({
        first,
        next: new SourceConnectorError('SOURCE_RATE_LIMITED', '요청이 제한됐다.', true),
      }),
    )
    const result = await executor.execute(CONTEXT, 'run-1')
    expect(result).toMatchObject({ status: 'partial', pageCount: 1, recordCount: 1 })
    expect(store.candidates).toHaveLength(1)
    expect(store.candidates[0]!.payload.providerModelId).toBe('lab/new-model')
  })
  it('Epoch로 등록하지 않은 출처의 ZIP 원문을 후보 저장 전에 거부한다', async () => {
    const response = page(null, null)
    const { store, executor } = setup(
      new FakeConnector({
        first: {
          ...response,
          evidence: {
            ...response.evidence,
            contentType: 'application/zip',
            sourceUrl: 'https://epoch.ai/data/benchmark_data.zip',
          },
        },
      }),
    )
    const result = await executor.execute(CONTEXT, 'run-1')
    expect(result).toMatchObject({ status: 'failed', lastErrorCode: 'SOURCE_ZIP_NOT_ALLOWED' })
    expect(store.evidence).toEqual([])
  })
  it('승인한 출처·외부 ID·채널·지역의 고정 개정을 실제 가격 후보에 적용한다', async () => {
    const { store, executor } = setup(new FakeConnector({ first: page(null, null) }))
    store.modelMappings = [
      {
        sourceId: SOURCE.id,
        providerModelId: 'model-first[0]',
        channel: 'fake',
        region: null,
        modelId: 'registered-model',
        modelRevisionId: 'revision-1',
        aliasId: 'alias-1',
      },
    ]
    store.runs.set('run-1', { ...store.run(), modelMappingReleaseId: 'fixed-release' })
    await executor.execute(CONTEXT, 'run-1')
    expect(store.candidates[0]!.payload).toMatchObject({
      modelId: 'registered-model',
      providerModelId: 'model-first[0]',
      modelRevisionId: 'revision-1',
      modelAliasId: 'alias-1',
    })
    expect(store.candidates[0]!.issues.some(({ code }) => code === 'MODEL_UNRESOLVED')).toBe(false)
  })

  it('미대응 외부 ID는 원문과 사유를 유지하고 내부 모델로 사용하지 않는다', async () => {
    const { store, executor } = setup(new FakeConnector({ first: page(null, null) }))
    await executor.execute(CONTEXT, 'run-1')
    expect(store.candidates[0]!.payload).toMatchObject({
      modelId: '',
      providerModelId: 'model-first[0]',
    })
    expect(store.candidates[0]!.issues).toContainEqual({
      code: 'MODEL_UNRESOLVED',
      severity: 'blocking',
      field: 'modelId',
    })
  })

  it('같은 모델 ID의 서로 다른 개정 대응은 후보에 모호성 사유를 보존한다', async () => {
    const { store, executor } = setup(new FakeConnector({ first: page(null, null) }))
    const mapping = {
      sourceId: SOURCE.id,
      providerModelId: 'model-first[0]',
      channel: 'fake',
      region: null,
      modelId: 'registered-model',
      modelRevisionId: 'revision-1',
      aliasId: 'alias-1',
    }
    store.modelMappings = [
      mapping,
      { ...mapping, aliasId: 'alias-2', modelRevisionId: 'revision-2' },
    ]
    store.runs.set('run-1', { ...store.run(), modelMappingReleaseId: 'fixed-release' })
    await executor.execute(CONTEXT, 'run-1')
    expect(store.candidates[0]!.payload.modelId).toBe('')
    expect(store.candidates[0]!.issues).toContainEqual({
      code: 'MODEL_AMBIGUOUS',
      severity: 'blocking',
      field: 'modelId',
    })
  })

  it('페이지를 순서대로 수집하고, 페이지별 원문 근거·후보·커서를 확정한 뒤 completed로 종료한다', async () => {
    // Arrange
    const connector = new FakeConnector(PAGES)
    const { store, executor } = setup(connector)

    // Act
    const result = await executor.execute(CONTEXT, 'run-1')

    // Assert
    expect(connector.calls).toEqual([null, 'p2', 'p3'])
    expect(result).toMatchObject({ status: 'completed', pageCount: 3, recordCount: 4 })
    expect(store.evidence.map((item) => item.pageIndex)).toEqual([0, 1, 2])
    expect(store.candidates.map((item) => item.rowLocation)).toEqual([
      'first[0]',
      'first[1]',
      'p2[0]',
      'p3[0]',
    ])
    expect(store.candidates[0]).toMatchObject({
      kind: 'price',
      logicalKey: 'fake:model-first[0]:input_token',
      evidenceId: store.evidence[0]!.id,
    })
    expect(store.run()).toMatchObject({ status: 'completed', cursor: null, lease: null })
    expect(store.audits.map((event) => event.action)).toEqual(['ingestion.completed'])
  })

  it('외부 페이지를 조회하는 동안 열린 DB 트랜잭션이 없다', async () => {
    // Arrange
    let open = -1
    const store = new MemoryIngestion()
    const connector = new FakeConnector(PAGES, () => {
      open = Math.max(open, store.openTransactions)
    })
    const executor = new ExecuteSourceRun({
      unitOfWork: store.unitOfWork(),
      connectors: { connectorFor: () => connector },
      ids: { next: () => crypto.randomUUID() },
      hasher: {
        sha256Hex: async () => '0'.repeat(64),
        sha256HexOfBytes: async () => '1'.repeat(64),
      },
      clock: new ManualClock(),
    })

    // Act
    await executor.execute(CONTEXT, 'run-1')

    // Assert
    expect(open).toBe(0)
  })

  it('유효한 lease가 있으면 외부 조회 없이 INGESTION_RUN_IN_PROGRESS로 거부한다', async () => {
    // Arrange
    const connector = new FakeConnector(PAGES)
    const { store, executor } = setup(connector)
    store.run().lease = { token: 'other', until: new Date(CONTEXT.now.getTime() + 1000) }

    // Act
    const error = await executor.execute(CONTEXT, 'run-1').catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code: 'INGESTION_RUN_IN_PROGRESS' })
    expect(connector.calls).toEqual([])
  })

  it('완료한 실행은 다시 수집하지 않고 저장한 결과를 반환한다', async () => {
    // Arrange
    const connector = new FakeConnector(PAGES)
    const { store, executor } = setup(connector)
    Object.assign(store.run(), { status: 'completed', pageCount: 3, recordCount: 4 })

    // Act
    const result = await executor.execute(CONTEXT, 'run-1')

    // Assert
    expect(result).toMatchObject({ status: 'completed', pageCount: 3 })
    expect(connector.calls).toEqual([])
  })

  it('페이지를 확정한 뒤 중단되면, lease가 만료된 다음 실행은 저장한 커서부터 재개하고 확정한 페이지를 다시 조회하지 않는다', async () => {
    // Arrange: 두 번째 페이지 조회 중 프로세스가 종료된 상태를 lease가 남은 running 실행으로 만든다.
    const clock = new ManualClock()
    const { store, executor } = setup(new FakeConnector(PAGES), clock)
    Object.assign(store.run(), {
      status: 'running',
      cursor: 'p2',
      pageCount: 1,
      recordCount: 2,
      lease: { token: 'crashed', until: new Date(clock.time + INGESTION_LEASE_MS) },
    })
    const blocked = await executor.execute(CONTEXT, 'run-1').catch((reason: unknown) => reason)
    clock.advance(INGESTION_LEASE_MS)
    const connector = new FakeConnector(PAGES)
    const resumed = setup(connector, clock)
    resumed.store.runs = store.runs

    // Act
    const result = await resumed.executor.execute(CONTEXT, 'run-1')

    // Assert
    expect(blocked).toMatchObject({ code: 'INGESTION_RUN_IN_PROGRESS' })
    expect(connector.calls).toEqual(['p2', 'p3'])
    expect(result).toMatchObject({ status: 'completed', pageCount: 3, recordCount: 4 })
    expect(resumed.store.evidence.map((item) => item.pageIndex)).toEqual([1, 2])
  })

  it('원문 저장이 실패하면 그 페이지의 근거·후보·커서를 모두 되돌리고, lease가 만료된 뒤 같은 페이지부터 다시 조회한다', async () => {
    // Arrange
    const clock = new ManualClock()
    const { store, executor } = setup(new FakeConnector(PAGES), clock)
    store.failNextEvidence = true

    // Act
    const failure = await executor.execute(CONTEXT, 'run-1').catch((reason: unknown) => reason)
    const afterFailure = { ...store.run() }
    clock.advance(INGESTION_LEASE_MS)
    const retryConnector = new FakeConnector(PAGES)
    const retry = setup(retryConnector, clock)
    retry.store.runs = store.runs
    const result = await retry.executor.execute(CONTEXT, 'run-1')

    // Assert
    expect(failure).toBeInstanceOf(Error)
    expect(afterFailure).toMatchObject({ status: 'running', cursor: null, pageCount: 0 })
    expect(store.evidence).toEqual([])
    expect(store.candidates).toEqual([])
    expect(retryConnector.calls).toEqual([null, 'p2', 'p3'])
    expect(result.status).toBe('completed')
  })

  it('실행을 만든 뒤 파서 버전이 바뀌면 외부 조회 없이 failed(PARSER_CHANGED)로 종료한다', async () => {
    // Arrange
    const connector = new FakeConnector(PAGES, undefined, 'fake/2')
    const { store, executor } = setup(connector)

    // Act
    const result = await executor.execute(CONTEXT, 'run-1')

    // Assert
    expect(result).toMatchObject({ status: 'failed', lastErrorCode: 'PARSER_CHANGED' })
    expect(connector.calls).toEqual([])
    expect(store.audits[0]).toMatchObject({
      action: 'ingestion.failed',
      details: { sourceId: SOURCE.id, pages: 0, records: 0, errorCode: 'PARSER_CHANGED' },
    })
  })

  it('남은 시간이 페이지 1개의 예비 시간보다 적으면 확정한 페이지까지 partial로 종료하고 커서를 보존한다', async () => {
    // Arrange: 페이지 조회마다 요청 제한과 같은 20초가 지나고, 예산은 60초다.
    const clock = new ManualClock()
    const connector = new FakeConnector(PAGES, () => clock.advance(20_000))
    const { store, executor } = setup(connector, clock, 60_000)

    // Act
    const result = await executor.execute(CONTEXT, 'run-1')

    // Assert
    expect(INGESTION_PAGE_RESERVE_MS).toBe(30_000)
    expect(connector.calls).toEqual([null, 'p2'])
    expect(result).toMatchObject({
      status: 'partial',
      pageCount: 2,
      lastErrorCode: 'TIME_BUDGET_EXCEEDED',
    })
    expect(store.run()).toMatchObject({ cursor: 'p3', lease: null })
  })

  it('첫 페이지의 오류는 failed이고, 페이지를 확정한 뒤의 오류는 partial이며, 오류 코드를 기록한다', async () => {
    // Arrange
    const first = setup(
      new FakeConnector({
        first: new SourceConnectorError('SOURCE_EMPTY_RESPONSE', '빈 응답', false),
      }),
    )
    const later = setup(
      new FakeConnector({
        first: PAGES.first,
        p2: new SourceConnectorError('SOURCE_RATE_LIMITED', '429', true),
      }),
    )

    // Act
    const failed = await first.executor.execute(CONTEXT, 'run-1')
    const partial = await later.executor.execute(CONTEXT, 'run-1')

    // Assert
    expect(failed).toMatchObject({ status: 'failed', lastErrorCode: 'SOURCE_EMPTY_RESPONSE' })
    expect(first.store.candidates).toEqual([])
    expect(partial).toMatchObject({
      status: 'partial',
      pageCount: 1,
      lastErrorCode: 'SOURCE_RATE_LIMITED',
    })
    expect(later.store.run().cursor).toBe('p2')
  })

  it('예상하지 못한 커넥터 오류는 메시지를 저장하지 않고 SOURCE_UNEXPECTED_ERROR로 기록한다', async () => {
    // Arrange
    const { executor } = setup(new FakeConnector({ first: new Error('secret body') }))

    // Act
    const result = await executor.execute(CONTEXT, 'run-1')

    // Assert
    expect(result).toMatchObject({ status: 'failed', lastErrorCode: 'SOURCE_UNEXPECTED_ERROR' })
  })

  it('없는 실행은 NOT_FOUND다', async () => {
    // Arrange
    const { executor } = setup(new FakeConnector(PAGES))

    // Act and Assert
    await expect(executor.execute(CONTEXT, 'missing')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('실행 중 lease를 잃으면 페이지를 확정하지 않고 INGESTION_RUN_IN_PROGRESS로 멈춘다', async () => {
    // Arrange
    const store = new MemoryIngestion()
    const connector = new FakeConnector(PAGES, () => {
      store.run().lease = { token: 'stolen', until: new Date('2030-01-01T00:00:00.000Z') }
    })
    const executor = new ExecuteSourceRun({
      unitOfWork: store.unitOfWork(),
      connectors: { connectorFor: () => connector },
      ids: { next: () => crypto.randomUUID() },
      hasher: {
        sha256Hex: async () => '0'.repeat(64),
        sha256HexOfBytes: async () => '1'.repeat(64),
      },
      clock: new ManualClock(),
    })

    // Act
    const error = await executor.execute(CONTEXT, 'run-1').catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code: 'INGESTION_RUN_IN_PROGRESS' })
    expect(store.evidence).toEqual([])
  })
})
