import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import type {
  SkippedSourceItem,
  SourceConnector,
  SourcePage,
} from '@/application/platform/ports/source-connector'
import type { ServiceTier } from '@/domain/value-objects/vendor-price-key'
import type { SourceHttpClient } from '../http/source-http-client'
import { AZURE_RETAIL_PRICES_ORIGIN } from '../source-registry'
import {
  isRecord,
  jsonSourcePage,
  priceRowValues,
  sourceText,
  type SourceEntry,
} from '../source-rows'
import { decimalTextOf } from '../units/source-units'
import { AZURE_RETAIL_PRICES_PATH, azureRetailUrl, fetchAzureRetailPage } from './azure-retail-page'

export const AZURE_FOUNDRY_PARSER_VERSION = 'azure-foundry-prices/1'
/** Foundry 모델 가격을 조회하는 리전이다. 글로벌 배포 가격은 리전과 관계없이 같고, 데이터 영역 가격은 지역마다 다르다. */
export const AZURE_FOUNDRY_REGIONS: readonly string[] = Object.freeze(['eastus2', 'koreacentral'])

/** 과금 단위 표기와 단위 수량이다. */
const UNITS: Readonly<Record<string, string>> = { '1K': '1000', '1M': '1000000' }

type Marker =
  | { readonly kind: 'input' | 'output' | 'cache' | 'write' | 'batch' | 'context' }
  | { readonly kind: 'deployment'; readonly value: 'global' | 'data_zone' | 'regional' }
  | { readonly kind: 'tier'; readonly value: ServiceTier }
  | { readonly kind: 'excluded' }

/**
 * 미터 이름(skuName)의 약어 표지다. 이 목록의 낱말만 해석하고, 나머지 낱말은 모델 이름으로 남긴다. 미세 조정, 학습,
 * 호스팅, 음성·이미지·실시간 미터는 토큰 단가 비교 대상이 아니므로 제외한다.
 */
const MARKERS: Readonly<Record<string, Marker>> = {
  inp: { kind: 'input' },
  input: { kind: 'input' },
  inpt: { kind: 'input' },
  in: { kind: 'input' },
  outp: { kind: 'output' },
  output: { kind: 'output' },
  out: { kind: 'output' },
  opt: { kind: 'output' },
  cached: { kind: 'cache' },
  cchd: { kind: 'cache' },
  cache: { kind: 'cache' },
  cd: { kind: 'cache' },
  ch: { kind: 'cache' },
  wr: { kind: 'write' },
  glbl: { kind: 'deployment', value: 'global' },
  gl: { kind: 'deployment', value: 'global' },
  global: { kind: 'deployment', value: 'global' },
  dz: { kind: 'deployment', value: 'data_zone' },
  dzone: { kind: 'deployment', value: 'data_zone' },
  datazone: { kind: 'deployment', value: 'data_zone' },
  regnl: { kind: 'deployment', value: 'regional' },
  rgnl: { kind: 'deployment', value: 'regional' },
  regional: { kind: 'deployment', value: 'regional' },
  std: { kind: 'tier', value: 'standard' },
  pp: { kind: 'tier', value: 'priority' },
  flex: { kind: 'tier', value: 'flex' },
  batch: { kind: 'batch' },
  fl: { kind: 'tier', value: 'flex' },
  shortco: { kind: 'context' },
  longco: { kind: 'context' },
  shco: { kind: 'context' },
  loco: { kind: 'context' },
  ...Object.fromEntries(
    [
      'ft',
      'training',
      'grdr',
      'hosting',
      'aud',
      'audio',
      'img',
      'image',
      'tts',
      'realtime',
      'rt',
      'txt',
      'transcribe',
      'embedding',
      'video',
    ].map((word) => [word, { kind: 'excluded' } as const]),
  ),
}

const ABBREVIATED: CandidateIssue = {
  code: 'SOURCE_MODEL_NAME_ABBREVIATED',
  severity: 'warning',
  field: 'modelId',
}
const CONDITION_UNKNOWN: CandidateIssue = {
  code: 'SOURCE_CONDITION_UNKNOWN',
  severity: 'blocking',
  field: 'contextFrom',
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

/** 등록한 리전의 Foundry 모델 가격만 조회하는 첫 페이지 주소다. */
export function azureFoundryFirstPageUrl(): string {
  const regions = AZURE_FOUNDRY_REGIONS.map((region) => `armRegionName eq '${region}'`)
  return azureRetailUrl(`serviceName eq 'Foundry Models' and (${regions.join(' or ')})`)
}

/**
 * 미터 이름을 모델 이름과 표지로 나눈다. 낱말은 공백으로 나누고, 붙임표로 이어진 낱말은 끝에서부터 표지를 떼어 낸다
 * (예: 'Phi-4-mini-Input'의 'Input').
 */
function meterOf(skuName: string): { readonly stem: string; readonly markers: readonly Marker[] } {
  const words: string[] = []
  const markers: Marker[] = []
  for (const token of skuName.split(/\s+/).filter((word) => word !== '')) {
    const parts = token.split('-')
    const tail: Marker[] = []
    while (parts.length > 0) {
      const marker = MARKERS[parts.at(-1)!.toLowerCase()]
      if (marker === undefined) break
      tail.unshift(marker)
      parts.pop()
    }
    markers.push(...tail)
    if (parts.length > 0) words.push(parts.join('-'))
  }
  return { stem: words.join(' '), markers }
}

/** 표지에서 과금 항목을 정한다. 입력·출력·캐시 표지의 조합이 등록한 형식이 아니면 null이다. */
function dimensionOf(markers: readonly Marker[]): string | null {
  const has = (kind: Marker['kind']) => markers.some((marker) => marker.kind === kind)
  if (has('cache') && has('write') && !has('output')) return 'cache_write'
  if (has('write')) return null
  if (has('cache') && !has('output')) return 'cache_read'
  if (has('input') && !has('output')) return 'input_token'
  if (has('output') && !has('input') && !has('cache')) return 'output_token'
  return null
}

/**
 * Azure Retail Prices의 AI Foundry 모델 토큰 가격을 읽는다(2D 7-2). 미터 이름은 약어이므로 등록한 표지(Inp, Outp,
 * cached, glbl, DZ 등)만 해석하고, 남은 낱말을 제품 이름과 함께 원문 모델 이름으로 기록한다. 모델 대응은 검토자가
 * 확인하도록 모든 행에 약어 경고를 기록한다. 배포 유형(글로벌, 데이터 영역, 리전)은 판매 경로로 구분하고, 문맥 길이
 * 표지는 기준을 알 수 없으므로 발행을 막는다. 1K·1M 토큰 단위는 원문대로 기록한다.
 */
export class AzureFoundryPricesConnector implements SourceConnector {
  readonly parserVersion = AZURE_FOUNDRY_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    const { response, items, nextCursor } = await fetchAzureRetailPage(
      this.http,
      cursor,
      azureFoundryFirstPageUrl(),
      '등록한 리전의 Azure Foundry 모델 가격이 첫 페이지에 없다.',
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
  const unitQuantity = UNITS[text(item.unitOfMeasure)]
  if (
    text(item.type) !== 'Consumption' ||
    unitQuantity === undefined ||
    !/ Tokens$/.test(text(item.meterName))
  )
    return { location, code: 'PRICE_TYPE_NOT_SUPPORTED' }
  if (item.isPrimaryMeterRegion === false) return { location, code: 'NON_PRIMARY_METER' }
  const { stem, markers } = meterOf(text(item.skuName))
  // 제외 표지는 낱말 가운데에 있어도 확인한다(예: 'gpt4omini-rt-aud1217'의 'rt').
  const words = text(item.skuName)
    .toLowerCase()
    .split(/[\s-]+/)
  if (
    markers.some(({ kind }) => kind === 'excluded') ||
    words.some((word) => MARKERS[word]?.kind === 'excluded' || /^aud\d/.test(word))
  )
    return { location, code: 'PRICE_TYPE_NOT_SUPPORTED' }
  const deployments = markers.filter((marker) => marker.kind === 'deployment')
  const tiers = markers.filter((marker) => marker.kind === 'tier')
  const dimension = dimensionOf(markers)
  const rate = decimalTextOf(sourceText(item.retailPrice))
  if (
    stem === '' ||
    dimension === null ||
    deployments.length !== 1 ||
    tiers.length > 1 ||
    rate === null
  )
    return { location, code: 'SOURCE_METER_UNSUPPORTED' }

  const deployment = deployments[0]!.value
  const serviceTier = tiers[0]?.value ?? 'standard'
  const batch = markers.some(({ kind }) => kind === 'batch')
  const context = markers.some(({ kind }) => kind === 'context')
  const issues: CandidateIssue[] = [ABBREVIATED]
  if (context) issues.push(CONDITION_UNKNOWN)
  const currency = text(item.currencyCode)
  if (currency !== 'USD')
    issues.push({ code: 'SOURCE_CURRENCY_UNEXPECTED', severity: 'blocking', field: 'currency' })
  const modelId = `${text(item.productName)} / ${stem}`
  const region = text(item.armRegionName)
  return {
    key: `${text(item.meterId)}|${region}`,
    location,
    rows: [
      {
        location,
        market: { vendorChannel: 'csp_managed', serviceTier },
        sourceIssues: issues,
        values: priceRowValues({
          provider: 'Microsoft Azure',
          channel: `azure_foundry_${deployment}`,
          modelId,
          region,
          dimension,
          unitQuantity,
          rate,
          currency,
          batch: batch ? 'true' : '',
          effectiveFrom: /^\d{4}-\d{2}-\d{2}/.exec(text(item.effectiveStartDate))?.[0] ?? '',
          sourceRef: `${AZURE_RETAIL_PRICES_ORIGIN}${AZURE_RETAIL_PRICES_PATH}#${text(item.meterId)}`,
        }),
      },
    ],
  }
}
