import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourcePriceRow } from '@/application/platform/ports/reference-file-parser'
import {
  AWS_GPU_INSTANCES,
  AWS_PRICING_CALL_REGION,
  AWS_PRODUCT_REGIONS,
  type AwsGpuInstance,
} from '../source-registry'
import {
  isRecord,
  priceRowValues,
  resolveDuplicates,
  sourceText,
  type SourceEntry,
} from '../source-rows'

export const AWS_PARSER_VERSION = 'aws-price-list/1'
const EVIDENCE_URL = `https://api.pricing.${AWS_PRICING_CALL_REGION}.amazonaws.com/GetProducts`
const MAX_RESULTS = 100
const LEASE_MONTHS: Readonly<Record<string, string>> = { '1yr': '12', '3yr': '36' }

/** GetProducts 요청이다. 공식 SDK의 입력 중 사용하는 필드만 둔다. */
export interface GetProductsInput {
  readonly ServiceCode: 'AmazonEC2'
  readonly FormatVersion: 'aws_v1'
  readonly MaxResults: number
  readonly Filters: readonly {
    readonly Type: 'TERM_MATCH'
    readonly Field: string
    readonly Value: string
  }[]
  readonly NextToken?: string
}

/** 가격 조회 클라이언트다. 운영은 공식 SDK(`@aws-sdk/client-pricing`)를, 시험은 가짜 클라이언트를 사용한다. */
export interface PricingClientLike {
  getProducts(
    input: GetProductsInput,
  ): Promise<{ readonly PriceList?: readonly string[]; readonly NextToken?: string }>
}

interface Cursor {
  readonly i: number
  readonly t: string | null
}

/** 조회 순서는 등록한 인스턴스와 제품 리전의 곱이다. */
const COMBINATIONS = AWS_GPU_INSTANCES.flatMap((instance) =>
  AWS_PRODUCT_REGIONS.map((region) => ({ instance, region })),
)

function cursorOf(text: string | null): Cursor {
  if (text === null) return { i: 0, t: null }
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    value = null
  }
  if (
    isRecord(value) &&
    Number.isInteger(value.i) &&
    (value.i as number) >= 0 &&
    (value.i as number) < COMBINATIONS.length &&
    (value.t === null || typeof value.t === 'string')
  )
    return { i: value.i as number, t: value.t as string | null }
  throw new SourceConnectorError('SOURCE_CURSOR_INVALID', 'AWS 수집 커서를 해석할 수 없다.', false)
}

/** SDK 오류 이름을 수집 오류 코드로 바꾼다. SDK의 원래 메시지는 요청 정보를 포함할 수 있으므로 쓰지 않는다. */
function mappedError(error: unknown): SourceConnectorError {
  const name = error instanceof Error ? error.name : ''
  if (name === 'AccessDeniedException')
    return new SourceConnectorError('SOURCE_ACCESS_DENIED', 'AWS 가격 조회 권한이 없다.', false)
  if (name === 'CredentialsProviderError')
    return new SourceConnectorError('SOURCE_NOT_CONFIGURED', 'AWS 자격 증명이 서버에 없다.', false)
  if (name === 'ThrottlingException')
    return new SourceConnectorError('SOURCE_RATE_LIMITED', 'AWS 가격 조회 한도를 넘었다.', true)
  return new SourceConnectorError('SOURCE_HTTP_ERROR', 'AWS 가격 조회에 실패했다.', true)
}

const isExpiredToken = (error: unknown) =>
  error instanceof Error &&
  (error.name === 'ExpiredNextTokenException' || error.name === 'InvalidNextTokenException')

function structureError(): SourceConnectorError {
  return new SourceConnectorError(
    'SOURCE_STRUCTURE_CHANGED',
    'AWS 가격 목록 항목의 구조가 예상과 다르다.',
    false,
  )
}

/**
 * AWS Price List(GetProducts)의 GPU 인스턴스 가격을 읽는다(2C 4-3). 가격 API는 등록한 호출 리전(us-east-1)에서
 * 조회하고, 제품 리전은 필터(regionCode)로 지정한다. 가격은 인스턴스 1대 기준이므로 등록부의 GPU 수를 구성 단위
 * 조건으로 기록한다. 예약은 표준 등급의 선납 없음(시간당)과 전체 선납(선납액)만 기록하고, 부분 선납과 전환형은
 * 제외 사유로 남긴다. SDK 재시도는 1번으로 제한하고, 실패는 실행의 재개로 처리한다.
 */
export class AwsPricingConnector implements SourceConnector {
  readonly parserVersion = AWS_PARSER_VERSION

  constructor(
    private readonly client: PricingClientLike,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async fetchPage(cursorText: string | null): Promise<SourcePage> {
    const cursor = cursorOf(cursorText)
    const { instance, region } = COMBINATIONS[cursor.i]!
    let token = cursor.t
    let response: Awaited<ReturnType<PricingClientLike['getProducts']>>
    try {
      response = await this.request(instance, region, token)
    } catch (error) {
      if (!isExpiredToken(error) || token === null) throw mappedError(error)
      // 만료한 NextToken은 같은 인스턴스·리전의 첫 페이지부터 1번만 다시 조회한다. 같은 후보는 내용 해시로 합친다.
      token = null
      try {
        response = await this.request(instance, region, null)
      } catch (retryError) {
        throw mappedError(retryError)
      }
    }
    const priceList = response.PriceList ?? []
    const entries: SourceEntry[] = []
    const skipped: SkippedSourceItem[] = []
    if (priceList.length === 0 && token === null)
      skipped.push({ location: `${instance.instanceType}@${region}`, code: 'NOT_OFFERED' })
    priceList.forEach((text, index) => {
      const location = `${instance.instanceType}@${region}[${index}]`
      const result = entriesOf(text, instance, region, location)
      entries.push(...result.entries)
      skipped.push(...result.skipped)
    })
    const resolved = resolveDuplicates(entries)
    const next: Cursor | null =
      response.NextToken !== undefined && response.NextToken !== ''
        ? { i: cursor.i, t: response.NextToken }
        : cursor.i + 1 < COMBINATIONS.length
          ? { i: cursor.i + 1, t: null }
          : null
    return {
      evidence: {
        sourceUrl: EVIDENCE_URL,
        contentType: 'application/json',
        bytes: new TextEncoder().encode(
          JSON.stringify({
            request: { instanceType: instance.instanceType, regionCode: region },
            PriceList: priceList,
          }),
        ),
        observedAt: this.now(),
        metadata: { status: 200 },
      },
      rows: resolved.rows,
      skipped: [...skipped, ...resolved.skipped],
      nextCursor: next === null ? null : JSON.stringify(next),
    }
  }

  private request(instance: AwsGpuInstance, region: string, token: string | null) {
    const filter = (Field: string, Value: string) => ({ Type: 'TERM_MATCH' as const, Field, Value })
    return this.client.getProducts({
      ServiceCode: 'AmazonEC2',
      FormatVersion: 'aws_v1',
      MaxResults: MAX_RESULTS,
      Filters: [
        filter('instanceType', instance.instanceType),
        filter('regionCode', region),
        filter('operatingSystem', 'Linux'),
        filter('tenancy', 'Shared'),
        filter('preInstalledSw', 'NA'),
        filter('capacitystatus', 'Used'),
      ],
      ...(token === null ? {} : { NextToken: token }),
    })
  }
}

interface PriceDimension {
  readonly unit: string
  readonly usd: string
}

function dimensionsOf(term: Readonly<Record<string, unknown>>): readonly PriceDimension[] {
  if (!isRecord(term.priceDimensions)) throw structureError()
  return Object.values(term.priceDimensions).map((dimension) => {
    if (!isRecord(dimension)) throw structureError()
    const price = isRecord(dimension.pricePerUnit) ? dimension.pricePerUnit : {}
    return { unit: sourceText(dimension.unit), usd: sourceText(price.USD) }
  })
}

function entriesOf(
  text: string,
  instance: AwsGpuInstance,
  region: string,
  location: string,
): { readonly entries: readonly SourceEntry[]; readonly skipped: readonly SkippedSourceItem[] } {
  let item: unknown
  try {
    item = JSON.parse(text)
  } catch {
    throw structureError()
  }
  if (!isRecord(item) || !isRecord(item.product) || !isRecord(item.terms)) throw structureError()
  const product = item.product
  const terms = item.terms
  const attributes = isRecord(product.attributes) ? product.attributes : {}
  const sku = sourceText(product.sku)
  const attribute = (name: string) => sourceText(attributes[name])
  const skip = (code: string) => ({ entries: [], skipped: [{ location, code }] })
  if (attribute('instanceType') !== instance.instanceType) return skip('NOT_REGISTERED')
  if (attribute('regionCode') !== region) return skip('REGION_MISMATCH')
  if (attribute('operatingSystem') !== 'Linux' || attribute('preInstalledSw') !== 'NA')
    return skip('OS_NOT_SUPPORTED')
  if (attribute('tenancy') !== 'Shared') return skip('TENANCY_NOT_SUPPORTED')
  if (attribute('capacitystatus') !== 'Used') return skip('CAPACITY_STATUS_NOT_SUPPORTED')

  const common = {
    provider: 'Amazon Web Services',
    channel: 'aws_ec2',
    modelId: instance.hardwareId,
    optionId: `aws_ec2:${instance.instanceType}`,
    region,
    dimension: 'gpu_hour',
    unitQuantity: '1',
    currency: 'USD',
    billingPeriod: 'hour',
  }
  const gpusPerUnit = String(instance.gpusPerUnit)
  const entries: SourceEntry[] = []
  const skipped: SkippedSourceItem[] = []
  const termEntry = (
    termCode: string,
    term: Readonly<Record<string, unknown>>,
    values: Record<string, string>,
    extra: Partial<SourcePriceRow>,
    issues: CandidateIssue[],
    key: string,
  ) => {
    const effectiveFrom = /^\d{4}-\d{2}-\d{2}/.exec(sourceText(term.effectiveDate))?.[0] ?? ''
    const rowLocation = `${location}.${termCode}`
    entries.push({
      key,
      location: rowLocation,
      rows: [
        {
          location: rowLocation,
          gpusPerUnit,
          ...extra,
          ...(issues.length === 0 ? {} : { sourceIssues: issues }),
          values: priceRowValues({
            ...common,
            ...values,
            effectiveFrom,
            sourceRef: `${EVIDENCE_URL}#${sku}/${termCode}`,
          }),
        },
      ],
    })
  }

  const onDemand = isRecord(terms.OnDemand) ? terms.OnDemand : {}
  for (const [termCode, term] of Object.entries(onDemand)) {
    if (!isRecord(term)) throw structureError()
    const hourly = dimensionsOf(term)
    const issues: CandidateIssue[] = []
    if (hourly.length !== 1 || hourly[0]!.unit !== 'Hrs')
      issues.push({ code: 'SOURCE_UNIT_CHANGED', severity: 'blocking', field: 'unitQuantity' })
    termEntry(
      termCode,
      term,
      { rate: hourly[0]?.usd ?? '' },
      {},
      issues,
      `${instance.instanceType}|${region}|OnDemand`,
    )
  }

  const reserved = isRecord(terms.Reserved) ? terms.Reserved : {}
  for (const [termCode, term] of Object.entries(reserved)) {
    if (!isRecord(term)) throw structureError()
    const attributesOfTerm = isRecord(term.termAttributes) ? term.termAttributes : {}
    const lease = sourceText(attributesOfTerm.LeaseContractLength)
    const purchase = sourceText(attributesOfTerm.PurchaseOption)
    const rowLocation = `${location}.${termCode}`
    if (sourceText(attributesOfTerm.OfferingClass) !== 'standard') {
      skipped.push({ location: rowLocation, code: 'PRICE_TIER_NOT_SUPPORTED' })
      continue
    }
    if (purchase !== 'No Upfront' && purchase !== 'All Upfront') {
      skipped.push({ location: rowLocation, code: 'PURCHASE_OPTION_NOT_SUPPORTED' })
      continue
    }
    const dimensions = dimensionsOf(term)
    const hourly = dimensions.find((dimension) => dimension.unit === 'Hrs')
    const upfront = dimensions.find((dimension) => dimension.unit === 'Quantity')
    const issues: CandidateIssue[] = []
    const months = LEASE_MONTHS[lease]
    if (months === undefined)
      issues.push({ code: 'SOURCE_TERM_UNKNOWN', severity: 'blocking', field: 'commitmentMonths' })
    if (hourly === undefined || (purchase === 'All Upfront') !== (upfront !== undefined))
      issues.push({ code: 'SOURCE_UNIT_CHANGED', severity: 'blocking', field: 'unitQuantity' })
    termEntry(
      termCode,
      term,
      { rate: hourly?.usd ?? '', commitmentMonths: months ?? '' },
      upfront === undefined ? {} : { upfrontAmount: upfront.usd },
      issues,
      `${instance.instanceType}|${region}|Reserved|${lease}|${purchase}`,
    )
  }
  return { entries, skipped }
}
