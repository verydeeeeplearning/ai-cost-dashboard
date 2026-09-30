import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import type {
  SkippedSourceItem,
  SourceConnector,
  SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { AZURE_GPU_SKUS, AZURE_REGIONS, AZURE_RETAIL_PRICES_ORIGIN } from '../source-registry'
import {
  isRecord,
  jsonSourcePage,
  priceRowValues,
  sourceText,
  type SourceEntry,
} from '../source-rows'
import { AZURE_RETAIL_PRICES_PATH, azureRetailUrl, fetchAzureRetailPage } from './azure-retail-page'

export const AZURE_PARSER_VERSION = 'azure-retail-prices/1'
/** 예약 기간 표기와 약정 개월 수의 대응이다. */
const RESERVATION_TERMS: Readonly<Record<string, string>> = { '1 Year': '12', '3 Years': '36' }

/** 등록한 서비스, GPU SKU, 리전만 조회하는 첫 페이지 주소다. */
export function azureFirstPageUrl(): string {
  const skus = AZURE_GPU_SKUS.map(({ armSkuName }) => `armSkuName eq '${armSkuName}'`)
  const regions = AZURE_REGIONS.map((region) => `armRegionName eq '${region}'`)
  return azureRetailUrl(
    `serviceName eq 'Virtual Machines' and (${skus.join(' or ')}) and (${regions.join(' or ')})`,
  )
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/**
 * Azure Retail Prices의 GPU VM 가격을 읽는다(2C 4-2). 가격은 VM 1대 기준이므로 등록부의 GPU 수를 구성 단위 조건으로
 * 기록하고, GPU 1개 가격으로 나누지 않는다. 예약 가격은 약정 기간 전체 금액을 선납액으로 기록하며, 시간당 금액으로
 * 환산하지 않는다. Windows, Spot, Low Priority, DevTest, 주 미터가 아닌 리전의 가격은 제외 사유만 기록한다.
 */
export class AzurePricesConnector implements SourceConnector {
  readonly parserVersion = AZURE_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    const { response, items, nextCursor } = await fetchAzureRetailPage(
      this.http,
      cursor,
      azureFirstPageUrl(),
      '등록한 Azure GPU 가격이 첫 페이지에 없다.',
    )
    const entries: SourceEntry[] = []
    const skipped: SkippedSourceItem[] = []
    items.forEach((item: unknown, index) => {
      const location = `Items[${index}]`
      const result = entryOf(item, location)
      if ('code' in result) skipped.push(result)
      else entries.push(result)
    })
    return jsonSourcePage(response, entries, skipped, nextCursor)
  }
}

function entryOf(item: unknown, location: string): SourceEntry | SkippedSourceItem {
  if (!isRecord(item)) return { location, code: 'SOURCE_ROW_MALFORMED' }
  const sku = AZURE_GPU_SKUS.find(({ armSkuName }) => armSkuName === item.armSkuName)
  const region = text(item.armRegionName)
  if (sku === undefined || !AZURE_REGIONS.includes(region))
    return { location, code: 'NOT_REGISTERED' }
  if (text(item.productName).includes('Windows')) return { location, code: 'OS_NOT_SUPPORTED' }
  if (/Spot|Low Priority/.test(`${text(item.skuName)} ${text(item.meterName)}`))
    return { location, code: 'PRICE_TIER_NOT_SUPPORTED' }
  const type = text(item.type)
  if (type !== 'Consumption' && type !== 'Reservation')
    return { location, code: 'PRICE_TYPE_NOT_SUPPORTED' }
  if (item.isPrimaryMeterRegion === false) return { location, code: 'NON_PRIMARY_METER' }

  const issues: CandidateIssue[] = []
  const currency = text(item.currencyCode)
  if (currency !== 'USD')
    issues.push({ code: 'SOURCE_CURRENCY_UNEXPECTED', severity: 'blocking', field: 'currency' })
  const term = text(item.reservationTerm)
  const price = sourceText(item.retailPrice)
  const common = {
    provider: 'Microsoft Azure',
    channel: 'azure_vm',
    modelId: sku.hardwareId,
    optionId: `azure_vm:${sku.armSkuName}`,
    region,
    dimension: 'gpu_hour',
    unitQuantity: '1',
    currency,
    effectiveFrom: /^\d{4}-\d{2}-\d{2}/.exec(text(item.effectiveStartDate))?.[0] ?? '',
    billingPeriod: 'hour',
    sourceRef: `${AZURE_RETAIL_PRICES_ORIGIN}${AZURE_RETAIL_PRICES_PATH}#${text(item.meterId)}/${type}${term === '' ? '' : `/${term}`}`,
  }
  const gpusPerUnit = String(sku.gpusPerUnit)
  let row
  if (type === 'Consumption') {
    if (item.unitOfMeasure !== '1 Hour')
      issues.push({ code: 'SOURCE_UNIT_CHANGED', severity: 'blocking', field: 'unitQuantity' })
    row = { values: priceRowValues({ ...common, rate: price }), gpusPerUnit }
  } else {
    const months = RESERVATION_TERMS[term]
    if (months === undefined)
      issues.push({ code: 'SOURCE_TERM_UNKNOWN', severity: 'blocking', field: 'commitmentMonths' })
    row = {
      values: priceRowValues({ ...common, rate: '0', commitmentMonths: months ?? '' }),
      gpusPerUnit,
      upfrontAmount: price,
    }
  }
  return {
    key: `${sku.armSkuName}|${region}|${type}|${term}`,
    location,
    rows: [{ ...row, location, ...(issues.length === 0 ? {} : { sourceIssues: issues }) }],
  }
}
