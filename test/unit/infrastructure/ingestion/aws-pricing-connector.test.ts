import { describe, expect, it } from 'vitest'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import { SourceConnectorError } from '@/application/platform/ports/source-connector'
import {
  AWS_PARSER_VERSION,
  AwsPricingConnector,
  type GetProductsInput,
  type PricingClientLike,
} from '@/infrastructure/ingestion/aws/aws-pricing-connector'
import {
  AWS_GPU_INSTANCES,
  AWS_PRICING_CALL_REGION,
  AWS_PRODUCT_REGIONS,
} from '@/infrastructure/ingestion/source-registry'

const P5 = 'p5.48xlarge'
const SEOUL = 'ap-northeast-2'

/** AWS Price List의 제품 JSON 문자열이다. 값은 합성 값이며, 공개 문서의 필드 구조를 따른다. */
function product(
  overrides: { attributes?: Record<string, string>; onDemand?: unknown; reserved?: unknown } = {},
) {
  return JSON.stringify({
    product: {
      productFamily: 'Compute Instance',
      sku: 'SKU1',
      attributes: {
        instanceType: P5,
        regionCode: SEOUL,
        operatingSystem: 'Linux',
        tenancy: 'Shared',
        preInstalledSw: 'NA',
        capacitystatus: 'Used',
        gpu: '8',
        ...overrides.attributes,
      },
    },
    serviceCode: 'AmazonEC2',
    terms: {
      OnDemand: overrides.onDemand ?? {
        'SKU1.JRTCKXETXF': {
          effectiveDate: '2026-09-01T00:00:00Z',
          priceDimensions: {
            'SKU1.JRTCKXETXF.6YS6EN2CT7': {
              unit: 'Hrs',
              pricePerUnit: { USD: '98.3200000000' },
            },
          },
          termAttributes: {},
        },
      },
      ...(overrides.reserved === undefined ? {} : { Reserved: overrides.reserved }),
    },
  })
}

function reservedTerm(
  lease: string,
  purchase: string,
  dimensions: Record<string, unknown>,
  offering = 'standard',
) {
  return {
    effectiveDate: '2026-08-01T00:00:00Z',
    priceDimensions: dimensions,
    termAttributes: {
      LeaseContractLength: lease,
      OfferingClass: offering,
      PurchaseOption: purchase,
    },
  }
}

class FakePricingClient implements PricingClientLike {
  readonly calls: GetProductsInput[] = []
  constructor(private readonly responses: ((input: GetProductsInput) => unknown)[]) {}
  async getProducts(input: GetProductsInput) {
    this.calls.push(input)
    const next = this.responses.shift()
    if (next === undefined) return { PriceList: [] }
    const result = next(input)
    if (result instanceof Error) throw result
    return result as { PriceList?: string[]; NextToken?: string }
  }
}

const awsError = (name: string) => Object.assign(new Error(`${name}: detail`), { name })
const connector = (client: FakePricingClient) =>
  new AwsPricingConnector(client, () => new Date('2026-09-30T00:10:00.000Z'))
const filterValue = (input: GetProductsInput, field: string) =>
  input.Filters.find((filter) => filter.Field === field)?.Value

describe('AWS Price List 어댑터(2C 4-3)', () => {
  it('가격 API는 등록한 호출 리전에서 조회하고, 제품 리전·GPU SKU·Linux·공유 테넌시 필터로 요청한다', async () => {
    // Arrange
    const client = new FakePricingClient([() => ({ PriceList: [product()] })])

    // Act
    const page = await connector(client).fetchPage(null)

    // Assert
    expect(AWS_PRICING_CALL_REGION).toBe('us-east-1')
    expect(AWS_PRODUCT_REGIONS).toEqual(['ap-northeast-2', 'ap-southeast-1'])
    const input = client.calls[0]!
    expect(input.ServiceCode).toBe('AmazonEC2')
    expect(filterValue(input, 'instanceType')).toBe(AWS_GPU_INSTANCES[0]!.instanceType)
    expect(filterValue(input, 'regionCode')).toBe(SEOUL)
    expect(filterValue(input, 'operatingSystem')).toBe('Linux')
    expect(filterValue(input, 'tenancy')).toBe('Shared')
    expect(filterValue(input, 'preInstalledSw')).toBe('NA')
    expect(filterValue(input, 'capacitystatus')).toBe('Used')
    expect(page.evidence).toMatchObject({
      sourceUrl: 'https://api.pricing.us-east-1.amazonaws.com/GetProducts',
      contentType: 'application/json',
    })
    expect(connector(client).parserVersion).toBe(AWS_PARSER_VERSION)
  })

  it('OnDemand는 인스턴스 1대의 시간당 가격이고, 등록한 GPU 수를 구성 단위 조건으로 기록한다', async () => {
    // Act
    const [row] = (
      await connector(new FakePricingClient([() => ({ PriceList: [product()] })])).fetchPage(null)
    ).rows

    // Assert
    expect(row!.values).toMatchObject({
      provider: 'Amazon Web Services',
      channel: 'aws_ec2',
      modelId: 'h100',
      optionId: `aws_ec2:${P5}`,
      region: SEOUL,
      dimension: 'gpu_hour',
      unitQuantity: '1',
      rate: '98.3200000000',
      currency: 'USD',
      billingPeriod: 'hour',
      effectiveFrom: '2026-09-01',
    })
    expect(row!.gpusPerUnit).toBe('8')
    expect(normalizePriceRow(row!).payload.rate).toBe('98.32')
    expect(normalizePriceRow(row!).issues).toEqual([])
  })

  it('예약 가격은 표준 등급의 선납 없음(시간당)과 전체 선납(선납액)을 기록하고, 부분 선납과 전환형은 제외한다', async () => {
    // Arrange
    const reserved = {
      'SKU1.NU1Y': reservedTerm('1yr', 'No Upfront', {
        a: { unit: 'Hrs', pricePerUnit: { USD: '62.9248000000' } },
      }),
      'SKU1.AU3Y': reservedTerm('3yr', 'All Upfront', {
        a: { unit: 'Quantity', pricePerUnit: { USD: '1134403' } },
        b: { unit: 'Hrs', pricePerUnit: { USD: '0.0000000000' } },
      }),
      'SKU1.PU1Y': reservedTerm('1yr', 'Partial Upfront', {
        a: { unit: 'Quantity', pricePerUnit: { USD: '250000' } },
        b: { unit: 'Hrs', pricePerUnit: { USD: '31' } },
      }),
      'SKU1.CV1Y': reservedTerm(
        '1yr',
        'No Upfront',
        { a: { unit: 'Hrs', pricePerUnit: { USD: '70' } } },
        'convertible',
      ),
    }
    const client = new FakePricingClient([() => ({ PriceList: [product({ reserved })] })])

    // Act
    const page = await connector(client).fetchPage(null)

    // Assert
    const rows = page.rows.map((row) => [
      row.values.commitmentMonths,
      row.values.rate,
      row.upfrontAmount ?? null,
    ])
    expect(rows).toEqual([
      ['', '98.3200000000', null],
      ['12', '62.9248000000', null],
      ['36', '0.0000000000', '1134403'],
    ])
    expect(page.skipped.map((item) => item.code).sort()).toEqual([
      'PRICE_TIER_NOT_SUPPORTED',
      'PURCHASE_OPTION_NOT_SUPPORTED',
    ])
    for (const row of page.rows) expect(normalizePriceRow(row).issues).toEqual([])
  })

  it.each([
    ['Windows', { operatingSystem: 'Windows' }, 'OS_NOT_SUPPORTED'],
    ['사전 설치 소프트웨어', { preInstalledSw: 'SQL Std' }, 'OS_NOT_SUPPORTED'],
    ['전용 테넌시', { tenancy: 'Dedicated' }, 'TENANCY_NOT_SUPPORTED'],
    [
      '예약 용량 상태',
      { capacitystatus: 'UnusedCapacityReservation' },
      'CAPACITY_STATUS_NOT_SUPPORTED',
    ],
    ['다른 제품 리전', { regionCode: 'us-east-1' }, 'REGION_MISMATCH'],
    ['다른 인스턴스', { instanceType: 'p4d.24xlarge' }, 'NOT_REGISTERED'],
  ])('%s 제품은 행을 만들지 않고 제외 사유를 기록한다', async (_, attributes, code) => {
    // Act
    const page = await connector(
      new FakePricingClient([() => ({ PriceList: [product({ attributes })] })]),
    ).fetchPage(null)

    // Assert
    expect(page.rows).toEqual([])
    expect(page.skipped.map((item) => item.code)).toEqual([code])
  })

  it('시간 단위가 바뀐 가격은 행을 남기되 발행을 막는다', async () => {
    // Arrange
    const onDemand = {
      'SKU1.X': {
        effectiveDate: '2026-09-01T00:00:00Z',
        priceDimensions: { a: { unit: 'Mins', pricePerUnit: { USD: '1.6' } } },
        termAttributes: {},
      },
    }

    // Act
    const [row] = (
      await connector(
        new FakePricingClient([() => ({ PriceList: [product({ onDemand })] })]),
      ).fetchPage(null)
    ).rows

    // Assert
    expect(normalizePriceRow(row!).issues).toContainEqual({
      code: 'SOURCE_UNIT_CHANGED',
      severity: 'blocking',
      field: 'unitQuantity',
    })
  })

  it('NextToken이 있으면 같은 SKU·리전의 다음 페이지를 커서로 반환하고, 없으면 다음 SKU·리전으로 넘어간다', async () => {
    // Arrange
    const client = new FakePricingClient([
      () => ({ PriceList: [product()], NextToken: 'token-2' }),
      () => ({ PriceList: [] }),
    ])
    const aws = connector(client)

    // Act
    const first = await aws.fetchPage(null)
    const second = await aws.fetchPage(first.nextCursor)

    // Assert
    expect(client.calls[1]!.NextToken).toBe('token-2')
    expect(filterValue(client.calls[1]!, 'regionCode')).toBe(SEOUL)
    expect(second.nextCursor).not.toBeNull()
    expect(second.skipped).toEqual([])
    const third = await aws.fetchPage(second.nextCursor)
    expect(filterValue(client.calls[2]!, 'regionCode')).toBe(AWS_PRODUCT_REGIONS[1])
    expect(client.calls[2]!.NextToken).toBeUndefined()
    expect(third.skipped).toEqual([
      {
        location: `${AWS_GPU_INSTANCES[0]!.instanceType}@${AWS_PRODUCT_REGIONS[1]}`,
        code: 'NOT_OFFERED',
      },
    ])
  })

  it('마지막 SKU·리전의 마지막 페이지 뒤에는 커서가 없다', async () => {
    // Arrange
    const client = new FakePricingClient([])
    const aws = connector(client)
    let cursor: string | null = null
    let pages = 0

    // Act
    do {
      cursor = (await aws.fetchPage(cursor)).nextCursor
      pages += 1
    } while (cursor !== null && pages < 100)

    // Assert
    expect(pages).toBe(AWS_GPU_INSTANCES.length * AWS_PRODUCT_REGIONS.length)
  })

  it('만료한 NextToken은 같은 SKU·리전의 첫 페이지부터 1번 다시 조회한다', async () => {
    // Arrange
    const client = new FakePricingClient([
      () => awsError('ExpiredNextTokenException'),
      () => ({ PriceList: [product()] }),
    ])

    // Act
    const page = await connector(client).fetchPage(JSON.stringify({ i: 0, t: 'old-token' }))

    // Assert
    expect(client.calls.map((call) => call.NextToken ?? null)).toEqual(['old-token', null])
    expect(page.rows).toHaveLength(1)
  })

  it.each([
    ['AccessDeniedException', 'SOURCE_ACCESS_DENIED', false],
    ['CredentialsProviderError', 'SOURCE_NOT_CONFIGURED', false],
    ['ThrottlingException', 'SOURCE_RATE_LIMITED', true],
    ['InternalErrorException', 'SOURCE_HTTP_ERROR', true],
  ])('%s는 %s로 바꾸고, SDK 원래 메시지를 포함하지 않는다', async (name, code, retryable) => {
    // Act
    const error = await connector(new FakePricingClient([() => awsError(name)]))
      .fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toBeInstanceOf(SourceConnectorError)
    expect(error).toMatchObject({ code, retryable })
    expect((error as Error).message).not.toContain('detail')
  })

  it.each(['not-json', JSON.stringify({ i: 99, t: null }), JSON.stringify({ i: -1 })])(
    '해석할 수 없는 커서 %s는 요청하지 않고 거부한다',
    async (cursor) => {
      // Arrange
      const client = new FakePricingClient([])

      // Act
      const error = await connector(client)
        .fetchPage(cursor)
        .catch((reason: unknown) => reason)

      // Assert
      expect(error).toMatchObject({ code: 'SOURCE_CURSOR_INVALID' })
      expect(client.calls).toEqual([])
    },
  )

  it('제품 JSON이 아니거나 terms가 없는 항목은 구조 변경으로 보류한다', async () => {
    // Act
    const error = await connector(
      new FakePricingClient([() => ({ PriceList: ['{"product":{}}'] })]),
    )
      .fetchPage(null)
      .catch((reason: unknown) => reason)

    // Assert
    expect(error).toMatchObject({ code: 'SOURCE_STRUCTURE_CHANGED', retryable: false })
  })
})
