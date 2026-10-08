import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { evaluateTailLatency } from '@/domain/goodput/tail-latency'
import rawRows from '../../support/inferencex/benchmarks-minimax-m3.json'
import snapshot from '@/infrastructure/reference-data/benchmarks/2026-09-29-inferencex.json'

const limits = { ttft: { value: '100', unit: 'ms' }, itl: { value: '10', unit: 'ms' } } as const
const fixturePath = 'test/support/inferencex/benchmarks-minimax-m3.json'
const expectedFileHash = '1f29be5a1dd4c7430c3b7027528b2bb2cb56a05532465dd930bb3d631f473227'

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return (
      '{' +
      Object.keys(record)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonical(record[key]))
        .join(',') +
      '}'
    )
  }
  return JSON.stringify(value)
}

describe('실제 저장된 공개 고정 benchmark 자료의 tail 범위', () => {
  it('공개 원시 fixture 44행의 파일 해시·ID·실행 링크를 고정한다', () => {
    expect(createHash('sha256').update(readFileSync(fixturePath)).digest('hex')).toBe(
      expectedFileHash,
    )
    expect(rawRows).toHaveLength(44)
    expect(new Set(rawRows.map((row) => row.id)).size).toBe(44)
    expect(rawRows[0]).toMatchObject({
      id: '436945',
      model: 'minimaxm3',
      hardware: 'b200',
      conc: 1,
      run_url: 'https://github.com/SemiAnalysisAI/InferenceX/actions/runs/30208026609/attempts/3',
    })
  })

  it('평균 TTFT와 중앙 TPOT만 가진 실제 44행을 모두 미확정으로 유지한다', () => {
    const keys = [...new Set(rawRows.flatMap((row) => Object.keys(row.metrics)))].sort()
    expect(keys).toEqual([
      'input_tput_per_gpu',
      'mean_intvty',
      'mean_ttft',
      'median_intvty',
      'median_tpot',
      'output_tput_per_gpu',
      'tput_per_gpu',
    ])
    for (const raw of rawRows) {
      const rowRef = {
        rowId: raw.id,
        rawRowHash: createHash('sha256').update(canonical(raw)).digest('hex'),
      }
      const result = evaluateTailLatency({ ...rowRef, ttftP99: null, itlP99: null }, limits)
      expect(result).toMatchObject({
        status: 'undetermined',
        row: rowRef,
        checks: {
          ttft: { reasonCode: 'P99_MISSING', row: rowRef, measured: null },
          itl: { reasonCode: 'P99_MISSING', row: rowRef, measured: null },
        },
      })
    }
  })

  it('배포 번들의 출처·내용 해시를 보존하며 곡선 값을 tail 원시 행으로 꾸미지 않는다', () => {
    expect(snapshot.snapshotId).toBe('inferencex-2026-09-29')
    expect(snapshot.contentHash).toBe(
      '535bb8fe6c298a720dc8bfe0e40b77f73ed4fb078d3b888c7d95b1c21096c126',
    )
    expect(snapshot.source).toMatchObject({
      apiBaseUrl: 'https://inferencex.semianalysis.com/api/v1',
      retrievedAt: '2026-09-29',
    })
    expect(snapshot.curves).toHaveLength(271)
    expect(snapshot.curves.reduce((count, curve) => count + curve.points.length, 0)).toBe(2206)
    for (const curve of snapshot.curves) {
      expect(curve).not.toHaveProperty('ttftP99')
      expect(curve).not.toHaveProperty('itlP99')
      expect(curve).not.toHaveProperty('rawRowHash')
    }
  })
})
