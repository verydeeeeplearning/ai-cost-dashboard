import { describe, expect, it, vi } from 'vitest'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import {
  AZURE_PARSER_VERSION,
  AzurePricesConnector,
  azureFirstPageUrl,
} from '@/infrastructure/ingestion/azure/azure-prices-connector'
import {
  SourceHttpClient,
  type FetchLike,
} from '@/infrastructure/ingestion/http/source-http-client'
import { asiaCityOf } from '@/domain/services/gpu-price-selection'
import {
  AZURE_GPU_SKUS,
  AZURE_REGIONS,
  sourceEndpointOf,
} from '@/infrastructure/ingestion/source-registry'

const H100 = 'Standard_ND96isr_H100_v5'
const BASE = 'https://prices.azure.com/api/retail/prices'

/** Azure Retail Prices 응답 항목의 형식이다. 값은 합성 값이다. */
function item(overrides: Record<string, unknown> = {}) {
  return {
    currencyCode: 'USD',
    tierMinimumUnits: 0.0,
    retailPrice: 98.32,
    unitPrice: 98.32,
    armRegionName: 'koreacentral',
    location: 'KR Central',
    effectiveStartDate: '2026-06-01T00:00:00Z',
    meterId: 'meter-h100',
    meterName: 'ND96isr H100 v5',
    productId: 'DZH318Z0CSHH',
    skuId: 'DZH318Z0CSHH/00F1',
    productName: 'Virtual Machines NDisrH100v5 Series',
    skuName: 'Standard_ND96isr_H100_v5',
    serviceName: 'Virtual Machines',
    serviceFamily: 'Compute',
    unitOfMeasure: '1 Hour',
    type: 'Consumption',
    isPrimaryMeterRegion: true,
    armSkuName: H100,
    ...overrides,
  }
}

function page(items: unknown[], next: string | null = null) {
  return { BillingCurrency: 'USD', Items: items, NextPageLink: next, Count: items.length }
}

/** 원문 숫자 표기를 그대로 보내기 위해 직접 JSON을 만든다. */
function connector(...bodies: (unknown | string)[]) {
  const queue = [...bodies]
  const fetch = vi.fn<FetchLike>(async () => {
    const body = queue.shift()
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      headers: { 'content-type': 'application/json' },
    })
  })
  const http = new SourceHttpClient(sourceEndpointOf('azure-retail-prices')!, {
    fetch,
    lookup: async () => ['20.50.2.1'],
    now: () => new Date('2026-09-30T00:10:00.000Z'),
  })
  return { fetch, azure: new AzurePricesConnector(http) }
}

const fetchRows = async (items: unknown[]) =>
  (await connector(page(items)).azure.fetchPage(null)).rows

describe('Azure 가격 어댑터(2C 4-2)', () => {
  it('첫 페이지는 등록한 서비스·GPU SKU·리전의 필터만 요청한다', async () => {
    // Arrange
    const { fetch, azure } = connector(page([item()]))

    // Act
    await azure.fetchPage(null)

    // Assert
    const url = new URL(fetch.mock.calls[0]![0])
    expect(`${url.origin}${url.pathname}`).toBe(BASE)
    expect(url.href).toBe(azureFirstPageUrl())
    const filter = url.searchParams.get('$filter')!
    expect(filter).toContain("serviceName eq 'Virtual Machines'")
    for (const sku of AZURE_GPU_SKUS) expect(filter).toContain(`armSkuName eq '${sku.armSkuName}'`)
    expect(filter).toContain("armRegionName eq 'koreacentral'")
    expect(azure.parserVersion).toBe(AZURE_PARSER_VERSION)
  })

  it('아시아 가격 기준 도시(서울·도쿄·싱가포르)의 Azure 지역을 모두 요청한다(아시아 가격 3단계)', async () => {
    // Arrange
    const { fetch, azure } = connector(page([item()]))

    // Act
    await azure.fetchPage(null)

    // Assert
    const filter = new URL(fetch.mock.calls[0]![0]).searchParams.get('$filter')!
    const cities = AZURE_REGIONS.map(asiaCityOf).filter((city) => city !== undefined)
    expect(new Set(cities)).toEqual(new Set(['seoul', 'tokyo', 'singapore']))
    for (const region of ['koreacentral', 'japaneast', 'southeastasia'])
      expect(filter).toContain(`armRegionName eq '${region}'`)
  })

  it('Consumption은 VM 1대의 시간당 가격이고, 등록한 GPU 수와 리전, 적용 시작일을 기록한다', async () => {
    // Act
    const [row] = await fetchRows([item()])

    // Assert
    expect(row!.values).toMatchObject({
      provider: 'Microsoft Azure',
      channel: 'azure_vm',
      modelId: 'h100',
      optionId: `azure_vm:${H100}`,
      region: 'koreacentral',
      dimension: 'gpu_hour',
      unitQuantity: '1',
      rate: '98.32',
      currency: 'USD',
      billingPeriod: 'hour',
      commitmentMonths: '',
      effectiveFrom: '2026-06-01',
    })
    expect(row!.gpusPerUnit).toBe('8')
    expect(row!.upfrontAmount).toBeUndefined()
    expect(row!.location).toBe('Items[0]')
    expect(normalizePriceRow(row!).issues).toEqual([])
  })

  it('JSON 숫자의 원래 10진 표기를 가격 문자열로 보존한다', async () => {
    // Arrange
    const body = JSON.stringify(page([item()])).replace(
      '"retailPrice":98.32',
      '"retailPrice":98.320000000001',
    )

    // Act
    const [row] = (await connector(body).azure.fetchPage(null)).rows

    // Assert
    expect(row!.values.rate).toBe('98.320000000001')
  })

  it.each([
    ['1 Year', '12'],
    ['3 Years', '36'],
  ])(
    '예약(%s)은 약정 기간 전체 금액을 선납액으로 기록하고, 시간당 금액으로 나누지 않는다',
    async (term, months) => {
      // Act
      const [row] = await fetchRows([
        item({
          type: 'Reservation',
          reservationTerm: term,
          retailPrice: 551221.44,
          unitOfMeasure: '1 Hour',
        }),
      ])

      // Assert
      expect(row!.values).toMatchObject({
        rate: '0',
        commitmentMonths: months,
        billingPeriod: 'hour',
      })
      expect(row!.upfrontAmount).toBe('551221.44')
      expect(normalizePriceRow(row!).issues).toEqual([])
    },
  )

  it('알 수 없는 예약 기간은 발행을 막는다', async () => {
    // Act
    const [row] = await fetchRows([
      item({ type: 'Reservation', reservationTerm: '5 Years', retailPrice: 1 }),
    ])

    // Assert
    expect(normalizePriceRow(row!).issues).toContainEqual({
      code: 'SOURCE_TERM_UNKNOWN',
      severity: 'blocking',
      field: 'commitmentMonths',
    })
  })

  it.each([
    ['Windows', { productName: 'Virtual Machines NDisrH100v5 Series Windows' }, 'OS_NOT_SUPPORTED'],
    ['Spot', { skuName: 'Standard_ND96isr_H100_v5 Spot' }, 'PRICE_TIER_NOT_SUPPORTED'],
    [
      'Low Priority',
      { skuName: 'Standard_ND96isr_H100_v5 Low Priority' },
      'PRICE_TIER_NOT_SUPPORTED',
    ],
    ['DevTest', { type: 'DevTestConsumption' }, 'PRICE_TYPE_NOT_SUPPORTED'],
    ['주 미터가 아닌 리전', { isPrimaryMeterRegion: false }, 'NON_PRIMARY_METER'],
    ['등록하지 않은 SKU', { armSkuName: 'Standard_D2s_v5' }, 'NOT_REGISTERED'],
    ['등록하지 않은 리전', { armRegionName: 'brazilsouth' }, 'NOT_REGISTERED'],
  ])('%s 항목은 행을 만들지 않고 제외 사유를 기록한다', async (_, overrides, code) => {
    // Act
    const result = await connector(page([item(overrides)])).azure.fetchPage(null)

    // Assert
    expect(result.rows).toEqual([])
    expect(result.skipped).toEqual([{ location: 'Items[0]', code }])
  })

  it('USD가 아닌 가격과 시간 단위가 아닌 Consumption은 행을 남기되 발행을 막는다', async () => {
    // Act
    const [euro, monthly] = await fetchRows([
      item({ currencyCode: 'EUR' }),
      item({ meterId: 'meter-2', unitOfMeasure: '1/Month' }),
    ])

    // Assert
    expect(normalizePriceRow(euro!).issues).toContainEqual({
      code: 'SOURCE_CURRENCY_UNEXPECTED',
      severity: 'blocking',
      field: 'currency',
    })
    expect(normalizePriceRow(monthly!).issues).toContainEqual({
      code: 'SOURCE_UNIT_CHANGED',
      severity: 'blocking',
      field: 'unitQuantity',
    })
  })

  it('가격이 없는 항목은 빈 가격 행으로 누락을 드러낸다', async () => {
    // Act
    const [row] = await fetchRows([item({ retailPrice: undefined })])

    // Assert
    expect(row!.values.rate).toBe('')
    expect(normalizePriceRow(row!).issues).toContainEqual({
      code: 'MISSING_VALUE',
      severity: 'blocking',
      field: 'rate',
    })
  })

  it('같은 SKU·리전·가격 종류·기간이 같은 값으로 반복되면 1번만 쓰고, 값이 다르면 두 행 모두 발행을 막는다', async () => {
    // Act
    const result = await connector(
      page([
        item(),
        item(),
        item({ armRegionName: 'eastus' }),
        item({ armRegionName: 'eastus', retailPrice: 99 }),
      ]),
    ).azure.fetchPage(null)

    // Assert
    expect(result.skipped).toEqual([{ location: 'Items[1]', code: 'DUPLICATE_ROW' }])
    const east = result.rows.filter((row) => row.values.region === 'eastus')
    expect(east).toHaveLength(2)
    for (const row of east)
      expect(row.sourceIssues).toContainEqual({
        code: 'SOURCE_DUPLICATE_ROW',
        severity: 'blocking',
        field: 'rate',
      })
  })

  it('다음 페이지 주소를 커서로 반환하고, 커서로 다음 페이지를 요청한다', async () => {
    // Arrange
    const next = `https://prices.azure.com:443/api/retail/prices?$filter=x&$skip=1000`
    const { fetch, azure } = connector(page([item()], next), page([item({ meterId: 'm2' })]))

    // Act
    const first = await azure.fetchPage(null)
    const second = await azure.fetchPage(first.nextCursor)

    // Assert
    expect(first.nextCursor).toBe('https://prices.azure.com/api/retail/prices?$filter=x&$skip=1000')
    expect(fetch.mock.calls[1]![0]).toBe(first.nextCursor)
    expect(second.nextCursor).toBeNull()
    expect([first.evidence.sourceUrl, second.evidence.sourceUrl]).toEqual([BASE, BASE])
    expect(second.rows).toHaveLength(1)
  })

  it('다른 origin의 다음 페이지 주소는 SOURCE_URL_NOT_ALLOWED로 거부한다', async () => {
    // Act
    const error = await connector(
      page([item()], 'https://evil.example.net/api/retail/prices?$skip=1'),
    )
      .azure.fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toBeInstanceOf(SourceConnectorError)
    expect(error).toMatchObject({ code: 'SOURCE_URL_NOT_ALLOWED', retryable: false })
  })

  it('다음 페이지 주소가 현재 주소와 같으면 반복 요청하지 않고 SOURCE_PAGE_LOOP로 멈춘다', async () => {
    // Act
    const error = await connector(page([item()], azureFirstPageUrl()))
      .azure.fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code: 'SOURCE_PAGE_LOOP', retryable: false })
  })

  it('저장한 커서도 등록 범위를 다시 검사한다', async () => {
    // Arrange
    const { fetch, azure } = connector(page([item()]))

    // Act
    const error = await azure
      .fetchPage('https://evil.example.net/api/retail/prices')
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code: 'SOURCE_URL_NOT_ALLOWED' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([
    ['첫 페이지의 빈 항목', page([]), 'SOURCE_EMPTY_RESPONSE'],
    ['Items 필드 없음', { NextPageLink: null }, 'SOURCE_STRUCTURE_CHANGED'],
    ['문자열이 아닌 다음 페이지', { Items: [item()], NextPageLink: 3 }, 'SOURCE_STRUCTURE_CHANGED'],
  ])('%s은 후보 없이 %s로 보류한다', async (_, body, code) => {
    // Act
    const error = await connector(body)
      .azure.fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code, retryable: false })
  })

  it('다음 페이지의 빈 항목은 정상 종료다', async () => {
    // Act
    const result = await connector(page([])).azure.fetchPage(`${BASE}?$filter=x&$skip=1000`)

    // Assert
    expect(result).toMatchObject({ rows: [], nextCursor: null })
  })
})
