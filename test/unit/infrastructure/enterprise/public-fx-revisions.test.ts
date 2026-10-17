import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  FixedPublicEcbConnector,
  fixedPublicEcbPayload,
  fixedPublicEcbBody,
  fixedPublicEcbReference,
} from '@/infrastructure/ingestion/fx/fixed-public-ecb-connector'
import {
  PublishedPublicEconomicRegistry,
  preparePublishedPublicEconomicSources,
} from '@/infrastructure/enterprise/published-public-economic-registry'
import { normalizeFxRows } from '@/application/platform/catalog/normalize-fx-rows'
import latest from '@/infrastructure/reference-data/public-economic/ecb-fx-2026-10-15.json'

describe('별도 고정 개정인 두 공개 ECB 환율', () => {
  it('기본 9일 자료를 유지하고 15일의 다른 원문 비율과 수집 행을 사용한다', async () => {
    expect(fixedPublicEcbPayload()).toMatchObject({ asOf: '2026-10-09', rate: '1341.486703551669' })
    expect(fixedPublicEcbPayload('ecb-fx-2026-10-15')).toEqual({
      from: 'USD',
      to: 'KRW',
      rate: '1345.895788722341',
      asOf: '2026-10-15',
      provider: 'ECB',
    })
    const page = await new FixedPublicEcbConnector('ecb-fx-2026-10-15').fetchPage(null)
    expect(JSON.parse(new TextDecoder().decode(page.evidence.bytes))).toEqual(
      fixedPublicEcbBody('ecb-fx-2026-10-15'),
    )
    const normal = normalizeFxRows(page.fxRows!, { today: '2026-10-16' })
    expect(normal[0]?.payload).toEqual({
      from: 'USD',
      to: 'KRW',
      rate: '1345.895788722341',
      asOf: '2026-10-15',
      provider: 'ECB',
    })
    const raw = Buffer.from(latest.rawCapture.bytesBase64, 'base64')
    expect(createHash('sha256').update(raw).digest('hex')).toBe(latest.rawCapture.sha256)
    expect(raw.toString('utf8')).toMatch(/time=['"]2026-10-15['"]/)
    expect(raw.toString('utf8')).toMatch(/currency=['"]USD['"]\s+rate=['"]1\.1208['"]/)
    expect(raw.toString('utf8')).toMatch(/currency=['"]KRW['"]\s+rate=['"]1508\.48['"]/)
    const copy = fixedPublicEcbReference('ecb-fx-2026-10-15')
    copy.crossReference.quoteAmount = '1'
    expect(fixedPublicEcbPayload('ecb-fx-2026-10-15').rate).toBe('1345.895788722341')
  })
  it('목록·고정 입력·출처 준비에 두 개정을 구분하며 최신으로 과거를 대체하지 않는다', async () => {
    const registry = new PublishedPublicEconomicRegistry({ findSourceRevision: async () => null })
    const inventory = await registry.list()
    expect(
      inventory.find((row) => row.kind === 'exchange_rate')?.revisions.map((row) => row.revisionId),
    ).toEqual(expect.arrayContaining(['ecb-fx-2026-10-09', 'ecb-fx-2026-10-15']))
    const input = await registry.readInput({
      kind: 'exchange_rate',
      revisionId: 'ecb-fx-2026-10-15',
      itemId: 'USD-KRW',
    })
    expect(input?.kind === 'exchange_rate' && input.reference).toMatchObject({
      asOf: '2026-10-15',
      baseUnits: '112080',
      quoteAmount: '150848000',
      syntheticDependency: false,
    })
    const old = await registry.readInput({
      kind: 'exchange_rate',
      revisionId: 'ecb-fx-2026-10-09',
      itemId: 'USD-KRW',
    })
    expect(old?.kind === 'exchange_rate' && old.reference).toMatchObject({
      asOf: '2026-10-09',
      baseUnits: '112060',
      quoteAmount: '150327000',
    })
    expect(
      preparePublishedPublicEconomicSources().some((row) => row.revisionId === 'ecb-fx-2026-10-15'),
    ).toBe(true)
    expect(() => fixedPublicEcbPayload('ecb-fx-unregistered' as never)).toThrow()
  })
})
