import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import {
  EPOCH_BENCHMARK_DATA_URL,
  EPOCH_USER_AGENT,
  EpochBenchmarkConnector,
  EpochRequestError,
  EpochSchemaError,
  MAX_ARCHIVE_BYTES,
  type FetchLike,
} from '@/infrastructure/ingestion/epoch/connector'
import { rewriteZip } from '../../../support/epoch/rewrite-zip'

const SAMPLE = readFileSync('test/support/epoch/benchmark-data-sample.zip')
const NOW = new Date('2026-09-30T03:00:00Z')

function zipResponse(body: Uint8Array, init: ResponseInit = {}) {
  return new Response(new Uint8Array(body), { status: 200, ...init })
}

function connector(fetch: FetchLike, maxArchiveBytes?: number) {
  return new EpochBenchmarkConnector({
    fetch,
    now: () => NOW,
    ...(maxArchiveBytes === undefined ? {} : { maxArchiveBytes }),
  })
}

describe('EpochBenchmarkConnector', () => {
  it('원문 보관 한도 5MiB와 같은 한도를 적용하고 내려받은 ZIP 원문을 그대로 반환한다', async () => {
    expect(MAX_ARCHIVE_BYTES).toBe(5 * 1024 * 1024)
    const result = await connector(async () => zipResponse(SAMPLE)).getBenchmarkData()
    expect(result.archive).toEqual(new Uint8Array(SAMPLE))
  })
  it('벤치마크 압축 파일을 내려받아 ECI 표와 벤치마크 표를 검증하고, 조회 기록을 반환한다', async () => {
    // Arrange
    const fetch = vi.fn<FetchLike>(async () => zipResponse(SAMPLE))

    // Act
    const result = await connector(fetch).getBenchmarkData()

    // Assert
    expect(fetch).toHaveBeenCalledWith(
      EPOCH_BENCHMARK_DATA_URL,
      expect.objectContaining({
        headers: expect.objectContaining({ 'user-agent': EPOCH_USER_AGENT }),
      }),
    )
    expect(result.eci.map(({ model }) => model)).toContain('Kimi K2.5')
    const kimi = result.eci.find(({ model }) => model === 'Kimi K2.5')
    expect(kimi).toEqual({
      model: 'Kimi K2.5',
      displayName: 'Kimi K2.5',
      eci: '148.05',
      eciLow: '146.21',
      eciHigh: '149.3',
      releaseDate: '2026-01-27',
      organization: 'Moonshot',
      accessibility: 'Open weights',
    })
    expect(result.eci.find(({ model }) => model.startsWith('Gemini'))?.organization).toBe(
      'Google DeepMind,Google',
    )
    expect(
      result.benchmarks.find(
        ({ model, benchmark }) => model === 'Kimi K2.5' && benchmark === 'SWE-Bench verified',
      )?.performance,
    ).toBe('0.737603305785124')
    expect(result.request).toEqual({
      url: EPOCH_BENCHMARK_DATA_URL,
      status: 200,
      bytes: SAMPLE.length,
      retrievedAt: '2026-09-30T03:00:00.000Z',
      sha256: createHash('sha256').update(SAMPLE).digest('hex'),
      rows: { eci: 6, benchmarks: 59 },
    })
  })

  it('ECI 신뢰 구간이 비어 있는 행은 신뢰 구간 없이 반환한다', async () => {
    // Arrange
    const archive = rewriteZip(new Uint8Array(SAMPLE), (name, text) =>
      name.endsWith('eci_scores.csv') ? text.replace('148.05,146.21,149.3', '148.05,,') : text,
    )
    const fetch = vi.fn<FetchLike>(async () => zipResponse(archive))

    // Act
    const { eci } = await connector(fetch).getBenchmarkData()

    // Assert
    const kimi = eci.find(({ model }) => model === 'Kimi K2.5')
    expect(kimi?.eci).toBe('148.05')
    expect(kimi).not.toHaveProperty('eciLow')
    expect(kimi).not.toHaveProperty('eciHigh')
  })

  it('HTTP 오류 응답을 상태 코드를 포함한 요청 오류로 거부한다', async () => {
    const fetch = vi.fn<FetchLike>(async () => new Response('no', { status: 503 }))

    await expect(connector(fetch).getBenchmarkData()).rejects.toMatchObject({
      name: 'EpochRequestError',
      status: 503,
    })
  })

  it('응답 크기가 한도를 넘으면 본문을 해석하지 않고 거부한다', async () => {
    const fetch = vi.fn<FetchLike>(async () => zipResponse(SAMPLE))

    await expect(connector(fetch, 1024).getBenchmarkData()).rejects.toThrow(EpochRequestError)
  })

  it('ECI 표의 필수 열이 없거나 숫자가 아니면 스키마 오류로 거부한다', async () => {
    // Arrange
    const broken = rewriteZip(new Uint8Array(SAMPLE), (name, text) =>
      name.endsWith('eci_scores.csv') ? text.replace('148.05', 'high') : text,
    )
    const fetch = vi.fn<FetchLike>(async () => zipResponse(broken))

    // Act and Assert
    const error = await connector(fetch)
      .getBenchmarkData()
      .catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(EpochSchemaError)
    expect((error as EpochSchemaError).issues[0]?.path).toContain('eci')
  })

  it('네트워크 오류를 요청 오류로 바꾼다', async () => {
    const fetch = vi.fn<FetchLike>(async () => {
      throw new TypeError('fetch failed')
    })

    await expect(connector(fetch).getBenchmarkData()).rejects.toThrow(EpochRequestError)
  })
})
