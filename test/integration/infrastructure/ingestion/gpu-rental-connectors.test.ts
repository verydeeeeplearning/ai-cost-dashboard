import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { normalizePriceRow } from '@/application/platform/catalog/normalize-price-record'
import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '@/infrastructure/ingestion/http/source-http-client'
import { AwsEc2OnDemandConnector } from '@/infrastructure/ingestion/gpu/aws-ec2-on-demand-connector'
import { CoreWeavePricingConnector } from '@/infrastructure/ingestion/gpu/coreweave-pricing-connector'
import { CrusoePricingConnector } from '@/infrastructure/ingestion/gpu/crusoe-pricing-connector'
import { DigitalOceanGpuPricingConnector } from '@/infrastructure/ingestion/gpu/digitalocean-gpu-pricing-connector'
import { GoogleCloudGpuPricingConnector } from '@/infrastructure/ingestion/gpu/google-cloud-gpu-pricing-connector'
import { HotAislePricingConnector } from '@/infrastructure/ingestion/gpu/hot-aisle-pricing-connector'
import { HyperstackPricingConnector } from '@/infrastructure/ingestion/gpu/hyperstack-pricing-connector'
import { NebiusPricingConnector } from '@/infrastructure/ingestion/gpu/nebius-pricing-connector'
import { OciGpuPricesConnector } from '@/infrastructure/ingestion/gpu/oci-gpu-prices-connector'
import { RunPodPricingConnector } from '@/infrastructure/ingestion/gpu/runpod-pricing-connector'
import { VerdaInstanceTypesConnector } from '@/infrastructure/ingestion/gpu/verda-instance-types-connector'
import { VultrMetalPlansConnector } from '@/infrastructure/ingestion/gpu/vultr-metal-plans-connector'
import { contractClient } from '../../../support/source-connector-contract'

/** 저장한 실제 공개 응답이다(2026-10-01 조회, CoreWeave는 2026-09-30 조회). HTML은 스크립트·스타일 본문을 지웠다. */
const fixture = (name: string) => readFileSync(`test/support/ingestion/gpu/${name}`)

async function pageOf(
  connectorType: string,
  create: (http: SourceHttpClient) => SourceConnector,
  name: string,
): Promise<SourcePage> {
  const contentType = name.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/json'
  const { http } = contractClient(connectorType, () => ({ body: fixture(name), contentType }))
  return create(http).fetchPage(null)
}

type Rows = SourcePage['rows']
/** 하드웨어 1개의 행을 [요금 조건(약정 개월), GPU 수, 단가]로 정리한다. */
const offersOf = (rows: Rows, hardwareId: string) =>
  rows
    .filter((row) => row.values.modelId === hardwareId)
    .map((row) => [row.values.commitmentMonths, row.gpusPerUnit ?? '', row.values.rate])
const rowOf = (rows: Rows, hardwareId: string) =>
  rows.find((row) => row.values.modelId === hardwareId && row.values.commitmentMonths === '')
const noBlocking = (rows: Rows) =>
  rows.every((row) => normalizePriceRow(row).issues.every((issue) => issue.severity !== 'blocking'))

describe('GPU 임대 공개 가격 커넥터(2D 7-3, Test 7.7)', () => {
  it('OCI는 GPU 1개 시간당 가격을 읽고, 소프트웨어 사용료와 등록하지 않은 GPU는 제외한다', async () => {
    // Act
    const { rows, skipped } = await pageOf(
      'oci-gpu-price-list',
      (http) => new OciGpuPricesConnector(http),
      'oci-gpu-products.json',
    )

    // Assert
    expect(offersOf(rows, 'h100')).toEqual([['', '', '10']])
    expect(offersOf(rows, 'mi355x')).toEqual([['', '', '8.6']])
    expect(rowOf(rows, 'h100')).toMatchObject({
      market: { vendorChannel: 'direct', priceKind: 'list' },
      values: { provider: 'Oracle OCI', channel: 'oci_compute', dimension: 'gpu_hour' },
    })
    expect(skipped.map(({ code }) => code)).toContain('PRICE_TYPE_NOT_SUPPORTED')
    expect(noBlocking(rows)).toBe(true)
    // OCI 공개 가격은 모든 상용 지역에 같으므로, 지역을 global로 기록한다(아시아 가격 3단계).
    expect(new Set(rows.map(({ values }) => values.region))).toEqual(new Set(['global']))
  })

  it('AWS 콘솔 가격 파일은 인스턴스 가격과 GPU 수를 기록하고, GPU 1개 가격으로 나누지 않는다', async () => {
    // Act
    const { rows } = await pageOf(
      'aws-ec2-on-demand-prices',
      (http) => new AwsEc2OnDemandConnector(http),
      'aws-ec2-ondemand-us-east-1.json',
    )

    // Assert
    expect(offersOf(rows, 'h100')).toEqual([
      ['', '8', '55.0400000000'],
      ['', '1', '6.8800000000'],
    ])
    expect(rowOf(rows, 'h100')?.values.region).toBe('us-east-1')
    expect(offersOf(rows, 'b300')).toEqual([['', '8', '142.4160000000']])
    expect(noBlocking(rows)).toBe(true)
  })

  describe('AWS 아시아 지역 가격 파일(아시아 가격 3단계)', () => {
    const REGION_FILES: Readonly<Record<string, string>> = {
      'US%20East%20(N.%20Virginia)': 'aws-ec2-ondemand-us-east-1.json',
      'Asia%20Pacific%20(Seoul)': 'aws-ec2-ondemand-ap-northeast-2.json',
      'Asia%20Pacific%20(Tokyo)': 'aws-ec2-ondemand-ap-northeast-1.json',
      'Asia%20Pacific%20(Singapore)': 'aws-ec2-ondemand-ap-southeast-1.json',
    }
    const awsClient = (override?: (url: string) => string | undefined) =>
      contractClient('aws-ec2-on-demand-prices', (url) => {
        const custom = override?.(url)
        if (custom !== undefined) return { body: custom, contentType: 'application/json' }
        const name = Object.keys(REGION_FILES).find((key) => url.includes(`/${key}/`))
        if (name === undefined) throw new Error(`예상하지 않은 주소다: ${url}`)
        return { body: fixture(REGION_FILES[name]!), contentType: 'application/json' }
      })

    it('미국 동부, 서울, 도쿄, 싱가포르 가격 파일을 페이지 1개씩 읽고, 행에 파일의 지역 코드를 기록한다', async () => {
      // Arrange
      const connector = new AwsEc2OnDemandConnector(awsClient().http)

      // Act
      const pages: SourcePage[] = []
      let cursor: string | null = null
      do {
        const page: SourcePage = await connector.fetchPage(cursor)
        pages.push(page)
        cursor = page.nextCursor
      } while (cursor !== null && pages.length < 10)

      // Assert
      expect(pages.map(({ nextCursor }) => nextCursor)).toEqual([
        'ap-northeast-2',
        'ap-northeast-1',
        'ap-southeast-1',
        null,
      ])
      expect(
        pages.map(({ rows }) => [...new Set(rows.map(({ values }) => values.region))]),
      ).toEqual([['us-east-1'], ['ap-northeast-2'], ['ap-northeast-1'], ['ap-southeast-1']])
      const [, seoul, tokyo, singapore] = pages.map(({ rows }) => rows)
      expect(offersOf(seoul!, 'b300')).toEqual([['', '8', '209.1735000000']])
      expect(offersOf(tokyo!, 'h100')).toEqual([
        ['', '1', '8.6000000000'],
        ['', '8', '68.8000000000'],
      ])
      expect(offersOf(singapore!, 'h100')).toEqual([])
      expect(offersOf(singapore!, 'a100')).toEqual([['', '8', '32.9364600000']])
      expect(rowOf(tokyo!, 'h100')?.values.sourceRef).toContain('Asia%20Pacific%20(Tokyo)')
      expect(pages.every(({ rows }) => noBlocking(rows))).toBe(true)
    })

    it('아시아 지역 파일에 등록 GPU 인스턴스가 없으면, 행이 없는 정상 페이지다', async () => {
      // Arrange
      const empty = JSON.stringify({
        manifest: {},
        regions: { 'Asia Pacific (Singapore)': { other: { 'Instance Type': 'c6a.large' } } },
      })
      const { http } = awsClient((url) => (url.includes('Singapore') ? empty : undefined))

      // Act
      const page = await new AwsEc2OnDemandConnector(http).fetchPage('ap-southeast-1')

      // Assert
      expect(page.rows).toEqual([])
      expect(page.nextCursor).toBeNull()
    })

    it.each([
      ['구조가 다른 아시아 지역 파일', 'ap-northeast-1', 'SOURCE_STRUCTURE_CHANGED'],
      ['등록하지 않은 지역 커서', 'eu-west-1', 'SOURCE_CURSOR_INVALID'],
    ])('%s이면, 페이지를 만들지 않고 거부한다', async (_, cursor, code) => {
      // Arrange
      const { http } = awsClient((url) =>
        url.includes('Tokyo') ? '{"unexpected":true}' : undefined,
      )

      // Act
      const error = await new AwsEc2OnDemandConnector(http).fetchPage(cursor).catch((e) => e)

      // Assert
      expect(error).toMatchObject({ code })
    })
  })

  it('Verda는 인스턴스의 GPU 수를 구성 단위로 기록하고, 같은 구성의 중복 제품과 기밀 컴퓨팅 변형은 제외한다', async () => {
    // Act
    const { rows, skipped } = await pageOf(
      'verda-instance-types',
      (http) => new VerdaInstanceTypesConnector(http),
      'verda-instance-types.json',
    )

    // Assert
    expect(offersOf(rows, 'h100')).toEqual([
      ['', '1', '3.627'],
      ['', '2', '7.254'],
      ['', '4', '14.51'],
      ['', '8', '29.02'],
    ])
    expect(skipped).toContainEqual({ location: '[16]', code: 'DUPLICATE_OFFER' })
    expect(rows.every((row) => !/\.CC$/.test(row.values.optionId))).toBe(true)
  })

  it('Vultr는 주문 가능한 리전이 없는 제품에 주문 불가 표시를 남긴다', async () => {
    // Act
    const { rows } = await pageOf(
      'vultr-plans-metal',
      (http) => new VultrMetalPlansConnector(http),
      'vultr-plans-metal.json',
    )

    // Assert
    expect(offersOf(rows, 'h100')).toEqual([['', '8', '23.92']])
    expect(rowOf(rows, 'h100')?.sourceIssues).toEqual([
      { code: 'SOURCE_NOT_ORDERABLE', severity: 'warning', field: 'region' },
    ])
  })

  it('CoreWeave는 인스턴스 가격과 GPU 수를 읽고, 영업 문의 제품은 제외한다', async () => {
    // Act
    const { rows, skipped } = await pageOf(
      'coreweave-pricing-page',
      (http) => new CoreWeavePricingConnector(http),
      'coreweave.html',
    )

    // Assert
    expect(offersOf(rows, 'h100')).toEqual([['', '8', '49.24']])
    expect(offersOf(rows, 'gb200')).toEqual([['', '4', '42.00']])
    expect(offersOf(rows, 'b300')).toEqual([])
    expect(skipped.map(({ code }) => code)).toContain('CONTACT_SALES')
  })

  it('Nebius는 GPU 1개 가격과 예고한 가격 변경일을 적용 기간으로 기록한다', async () => {
    // Act
    const { rows, skipped } = await pageOf(
      'nebius-pricing-page',
      (http) => new NebiusPricingConnector(http),
      'nebius.html',
    )

    // Assert
    expect(
      rows
        .filter((row) => row.values.modelId === 'h100')
        .map((row) => [row.values.effectiveFrom, row.values.effectiveUntil, row.values.rate]),
    ).toEqual([
      ['', '2026-10-01', '3.85'],
      ['2026-10-01', '', '4.50'],
    ])
    expect(skipped.map(({ code }) => code)).toContain('CONTACT_SALES')
  })

  it('Crusoe는 GPU 1개 시간당 가격을 읽고, 영업 문의 제품은 제외한다', async () => {
    // Act
    const { rows, skipped } = await pageOf(
      'crusoe-pricing-page',
      (http) => new CrusoePricingConnector(http),
      'crusoe.html',
    )

    // Assert
    expect(offersOf(rows, 'h100')).toEqual([['', '', '3.90']])
    expect(offersOf(rows, 'mi300x')).toEqual([['', '', '3.45']])
    expect(offersOf(rows, 'b200')).toEqual([])
    expect(skipped.map(({ code }) => code)).toContain('CONTACT_SALES')
  })

  it('DigitalOcean은 12개월 예약가와 온디맨드 가격을 나누고, 취소선 가격에 표시를 남긴다', async () => {
    // Act
    const { rows } = await pageOf(
      'digitalocean-gpu-pricing-page',
      (http) => new DigitalOceanGpuPricingConnector(http),
      'digitalocean.html',
    )

    // Assert
    expect(offersOf(rows, 'h100')).toEqual([
      ['12', '', '3.26'],
      ['', '', '4.41'],
    ])
    expect(rowOf(rows, 'h100')?.sourceIssues).toEqual([
      { code: 'SOURCE_PRICE_STRUCK_THROUGH', severity: 'warning', field: 'rate' },
    ])
    expect(offersOf(rows, 'mi325x')).toEqual([
      ['12', '', '2.88'],
      ['', '', '3.80'],
    ])
  })

  it('Hyperstack은 SXM 제품만 등록 하드웨어로 읽고, 기간이 없는 예약 시작가는 제외한다', async () => {
    // Act
    const { rows, skipped } = await pageOf(
      'hyperstack-pricing-page',
      (http) => new HyperstackPricingConnector(http),
      'hyperstack.html',
    )

    // Assert
    expect(offersOf(rows, 'h100')).toEqual([['', '', '3.20']])
    expect(offersOf(rows, 'b300')).toEqual([['', '', '7.40']])
    expect(skipped.map(({ code }) => code)).toContain('SOURCE_TERM_UNKNOWN')
  })

  it('Hot Aisle은 MI300X GPU 1개 가격을 읽는다', async () => {
    // Act
    const { rows } = await pageOf(
      'hot-aisle-pricing-page',
      (http) => new HotAislePricingConnector(http),
      'hotaisle.html',
    )

    // Assert
    expect(offersOf(rows, 'mi300x')).toEqual([['', '', '2.99']])
  })

  it('RunPod은 Secure Cloud 가격만 읽고, PCIe·NVL 제품은 등록 하드웨어로 보지 않는다', async () => {
    // Act
    const { rows } = await pageOf(
      'runpod-pricing-page',
      (http) => new RunPodPricingConnector(http),
      'runpod.html',
    )

    // Assert
    expect(offersOf(rows, 'h100')).toEqual([['', '', '3.49']])
    expect(offersOf(rows, 'h200')).toEqual([['', '', '4.59']])
    expect(offersOf(rows, 'b300')).toEqual([['', '', '7.89']])
  })

  it('Google Cloud는 머신 유형의 온디맨드와 1년·3년 약정 시간당 가격을 GPU 수와 함께 읽는다', async () => {
    // Act
    const { rows } = await pageOf(
      'google-cloud-gpu-pricing-page',
      (http) => new GoogleCloudGpuPricingConnector(http),
      'gcp-accelerator-optimized.html',
    )

    // Assert
    expect(offersOf(rows, 'h100')).toEqual([
      ['', '8', '88.490000119'],
      ['12', '8', '61.383674231'],
      ['36', '8', '38.864383195'],
    ])
    expect(offersOf(rows, 'b200')).toEqual([
      ['12', '8', '88.9272'],
      ['36', '8', '56.7072'],
    ])
    expect(noBlocking(rows)).toBe(true)
  })
})
