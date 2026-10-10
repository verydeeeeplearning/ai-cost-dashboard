import { describe, expect, it, vi } from 'vitest'
import { BundledPublicEconomicRegistry } from '@/infrastructure/enterprise/bundled-public-economic-registry'
import { InspectPublicEconomicReference } from '@/application/enterprise/use-cases/inspect-public-economic-reference'
import { PUBLIC_ECONOMIC_KINDS } from '@/domain/enterprise/public-economic-reference'
import benchmark from '@/infrastructure/reference-data/benchmarks/2026-09-29-inferencex.json'
import { evidenceRights, fixedEvidenceRevision } from '../../../support/enterprise-evidence'

const at = '2026-10-10T00:00:00.000Z'
const request = {
  kind: 'gpu_price' as const,
  revisionId: 'gpu-prices-2026-10',
  itemId: 'aws-h100-on-demand',
}
const usage = {
  purpose: 'cost_estimate' as const,
  period: { start: at, end: '2026-11-10T00:00:00.000Z', timeZone: 'Asia/Seoul' },
  expectedUnit: 'gpu_hour',
  expectedCurrency: 'USD',
  conditions: { region: 'us-east-1' },
  temporalPolicy: 'snapshot_reference' as const,
  use: 'internal_report' as const,
}

describe('기존 공개 고정 자료를 연결한 경제 참조 등록부', () => {
  it('8개 자료군의 실제 고정본과 미확보 자료를 구분한다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    const list = await registry.list()
    expect(list.map((row) => row.kind)).toEqual(PUBLIC_ECONOMIC_KINDS)
    expect(
      list.filter((row) => row.availability === 'fixed_reference').map((row) => row.kind),
    ).toEqual(['gpu_price', 'benchmark', 'exchange_rate'])
    expect(list.find((row) => row.kind === 'korean_electricity')).toMatchObject({
      availability: 'not_captured',
      revisions: [],
    })
    expect(
      list
        .filter((row) => row.availability === 'fixed_reference')
        .every((row) => row.revisions[0]!.itemCount > 0),
    ).toBe(true)
  })
  it('GPU·벤치마크·환율의 원래 날짜 정밀도와 해시를 보존한다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    const gpu = await registry.readFixed(request)
    expect(gpu).toMatchObject({
      sourceRevisionId: null,
      publisher: 'AWS',
      rawBytesHash: null,
      effectivePeriod: null,
      timestamps: { retrievedAt: '2026-09-29', observedAt: null, publishedAt: null },
      currency: 'USD',
      conditions: { gpusPerUnit: '8' },
    })
    const list = await registry.list()
    expect(gpu!.normalizedHash).toBe(
      list.find((row) => row.kind === 'gpu_price')!.revisions[0]!.normalizedHash,
    )
    const curve = await registry.readFixed({
      kind: 'benchmark',
      revisionId: benchmark.snapshotId,
      itemId: benchmark.curves[0]!.id,
    })
    expect(curve!.timestamps.observedAt).toBe(benchmark.curves[0]!.date)
    const fx = await registry.readFixed({
      kind: 'exchange_rate',
      revisionId: '2026-06-workbook',
      itemId: 'KRW',
    })
    expect(fx).toMatchObject({
      publisher: 'Frankfurter',
      effectivePeriod: null,
      timestamps: { retrievedAt: null, observedAt: '2026-09-25' },
      conditions: { baseCurrency: 'USD', quoteCurrency: 'KRW' },
    })
  })
  it('권리 연결 없는 번들은 참고용으로 유지하고 없는 자료를 최신으로 대체하지 않는다', async () => {
    const reader = new BundledPublicEconomicRegistry(),
      access = { readCurrent: vi.fn(async () => ({ state: 'unconfirmed' as const, rights: null })) }
    const inspect = new InspectPublicEconomicReference({ reader, access, clock: { now: () => at } })
    const result = await inspect.execute(request, usage)
    expect(result.assessment).toMatchObject({
      status: 'reference_only',
      canEstimate: false,
      automaticPublicationAllowed: false,
    })
    expect(result.assessment.reasons).toContain('RIGHTS_UNCONFIRMED')
    expect(result.metadata).not.toHaveProperty('values')
    expect(access.readCurrent).toHaveBeenCalledTimes(2)
    expect(
      (await inspect.execute({ ...request, revisionId: 'gpu-prices-2099' }, usage)).metadata,
    ).toBeNull()
    expect(
      (
        await inspect.execute(
          { kind: 'korean_electricity', revisionId: 'missing', itemId: 'missing' },
          usage,
        )
      ).assessment.status,
    ).toBe('unavailable')
    await expect(
      inspect.execute({ ...request, revisionId: 'latest' }, usage),
    ).rejects.toMatchObject({ code: 'MALFORMED_REQUEST' })
    await expect(
      inspect.execute({ ...request, expectedNormalizedHash: 'f'.repeat(64) }, usage),
    ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
  })
  it('조회가 끝나는 시각의 만료를 확인하고 metadata에 숨긴 값은 반환하지 않는다', async () => {
    const registry = new BundledPublicEconomicRegistry()
    const metadata = {
      ...(await registry.readFixed(request))!,
      sourceRevisionId: evidenceRights.sourceRevisionId,
    }
    const rights = fixedEvidenceRevision({
      ...evidenceRights,
      sourceKind: 'official_price' as const,
      validUntil: '2026-10-10T00:00:00.001Z',
    })
    let calls = 0,
      now = at
    const access = {
      readCurrent: vi.fn(async () => {
        if (++calls === 2) now = rights.validUntil
        return { state: 'available' as const, rights }
      }),
    }
    const inspector = new InspectPublicEconomicReference({
      reader: { list: async () => [], readFixed: async () => metadata },
      access,
      clock: { now: () => now },
    })
    expect((await inspector.execute(request, usage)).assessment.reasons).toContain(
      'RIGHTS_PROCESS_EXPIRED',
    )
    const forbidden = new InspectPublicEconomicReference({
      reader: {
        list: async () => [],
        readFixed: async () => ({ ...metadata, values: { amount: '100' } }),
      },
      access,
      clock: { now: () => now },
    })
    const before = access.readCurrent.mock.calls.length
    await expect(forbidden.execute(request, usage)).rejects.toThrow()
    expect(access.readCurrent).toHaveBeenCalledTimes(before)
  })
})
