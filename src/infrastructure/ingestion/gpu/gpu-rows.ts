import type { CandidateIssue } from '@/application/platform/ports/ingestion'
import type { SourcePriceRow } from '@/application/platform/ports/reference-file-parser'
import {
  SourceConnectorError,
  type SkippedSourceItem,
  type SourcePage,
  type SourcePageEvidence,
} from '@/application/platform/ports/source-connector'
import type { SourceResponse } from '../http/source-http-client'
import { priceRowValues, resolveDuplicates, type SourceEntry } from '../source-rows'

/** GPU 이름과 등록 하드웨어의 대응이다. 긴 이름을 먼저 확인한다(GB200보다 B200을 먼저 찾지 않는다). */
const HARDWARE_PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/\bGB300\b/i, 'gb300'],
  [/\bGB200\b/i, 'gb200'],
  [/\bB300\b/i, 'b300'],
  [/\bB200\b/i, 'b200'],
  [/\bH200\b/i, 'h200'],
  [/\bH100\b/i, 'h100'],
  [/\bA100\b/i, 'a100'],
  [/\bMI300X\b/i, 'mi300x'],
  [/\bMI325X\b/i, 'mi325x'],
  [/\bMI355X\b/i, 'mi355x'],
]
/**
 * 등록 하드웨어와 성능이 다른 형태다. PCIe와 NVL(NVLink 브리지 PCIe) 제품, 기밀 컴퓨팅(CC) 변형, Grace Hopper,
 * 40GB A100은 같은 하드웨어로 보지 않는다. 'GB200 NVL72'의 NVL72는 이 표지에 해당하지 않는다.
 */
const OTHER_FORMS = /\b(PCIe|NVL|NVLink|CC|GH200|40\s?GB)\b/i
/** SXM 계열(HGX)을 확인해야 하는 하드웨어다. 같은 이름으로 PCIe 제품을 판매한다. */
const SXM_REQUIRED: ReadonlySet<string> = new Set(['h100', 'h200', 'a100'])

/**
 * GPU 표기를 등록 하드웨어 ID로 바꾼다(2D 7-3). requireSxm이면 H100·H200·A100은 SXM 또는 HGX 표기가 있어야 한다.
 * 공급업체가 PCIe 제품만 별도로 표기하면(예: RunPod의 'H100 PCIe') requireSxm을 끌 수 있다. 대응하지 않으면 null이다.
 */
export function hardwareIdOf(
  name: string,
  options: { readonly requireSxm: boolean },
): string | null {
  if (OTHER_FORMS.test(name)) return null
  const id = HARDWARE_PATTERNS.find(([pattern]) => pattern.test(name))?.[1]
  if (id === undefined) return null
  if (options.requireSxm && SXM_REQUIRED.has(id) && !/\b(SXM\d?|HGX)\b/i.test(name)) return null
  return id
}

/** 공개 임대 가격의 요금 조건이다. 예약은 약정 개월 수와 시간당 단가로 기록한다. */
export type RentalTerm = 'on_demand' | 'reserved_1_month' | 'reserved_1_year' | 'reserved_3_year'
const COMMITMENT_MONTHS: Readonly<Record<RentalTerm, string>> = {
  on_demand: '',
  reserved_1_month: '1',
  reserved_1_year: '12',
  reserved_3_year: '36',
}

/**
 * GPU 임대 가격 행이다. rate는 구성 단위 1개의 시간당 가격이며, gpusPerUnit이 있으면 인스턴스 가격(예: GPU 8개
 * VM)이고, 없으면 GPU 1개 가격이다. GPU 1개 가격으로 나누지 않고 원문 단위를 그대로 기록한다. 가격 종류는 공개
 * 목록가(list)다.
 */
export function gpuRentalRow(input: {
  readonly provider: string
  readonly channel: string
  readonly hardwareId: string
  readonly product: string
  readonly rate: string
  readonly term: RentalTerm
  readonly sourceRef: string
  readonly location: string
  readonly gpusPerUnit?: string
  readonly region?: string
  readonly effectiveFrom?: string
  readonly effectiveUntil?: string
  readonly issues?: readonly CandidateIssue[]
}): Omit<SourcePriceRow, 'rowNumber'> {
  return {
    location: input.location,
    market: { vendorChannel: 'direct', priceKind: 'list' },
    ...(input.gpusPerUnit === undefined ? {} : { gpusPerUnit: input.gpusPerUnit }),
    ...(input.issues === undefined || input.issues.length === 0
      ? {}
      : { sourceIssues: input.issues }),
    values: priceRowValues({
      provider: input.provider,
      channel: input.channel,
      modelId: input.hardwareId,
      optionId: `${input.channel}:${input.product}`,
      region: input.region ?? '',
      dimension: 'gpu_hour',
      unitQuantity: '1',
      rate: input.rate,
      currency: 'USD',
      effectiveFrom: input.effectiveFrom ?? '',
      effectiveUntil: input.effectiveUntil ?? '',
      commitmentMonths: COMMITMENT_MONTHS[input.term],
      billingPeriod: 'hour',
      sourceRef: input.sourceRef,
    }),
  }
}

/** 주문 가능한 리전이 없는 제품이다. 가격은 기록하지만, 검토자가 비교에 사용할지 확인해야 한다. */
export const NOT_ORDERABLE: CandidateIssue = {
  code: 'SOURCE_NOT_ORDERABLE',
  severity: 'warning',
  field: 'region',
}

/** 원문이 취소선으로 표시한 가격이다. 프로모션 전후 가격인지 검토자가 확인해야 한다. */
export const STRUCK_THROUGH: CandidateIssue = {
  code: 'SOURCE_PRICE_STRUCK_THROUGH',
  severity: 'warning',
  field: 'rate',
}

/**
 * 공급업체 1곳의 GPU 임대 제품을 모은다. 같은 하드웨어·GPU 수·요금 조건·리전·적용 기간의 제품이 다시 나오면, 발행
 * 논리 키가 같아 어느 가격을 쓸지 정할 수 없으므로 첫 제품만 기록하고 나머지는 DUPLICATE_OFFER로 제외한다.
 */
export class GpuOffers {
  private readonly keys = new Set<string>()
  private readonly entries: SourceEntry[] = []
  private readonly skipped: SkippedSourceItem[] = []

  add(row: Omit<SourcePriceRow, 'rowNumber'>): void {
    const { values } = row
    const key = [
      values.modelId,
      row.gpusPerUnit ?? '',
      values.commitmentMonths,
      values.region,
      values.effectiveFrom,
      values.effectiveUntil,
    ].join('|')
    const location = row.location ?? ''
    if (this.keys.has(key)) {
      this.skipped.push({ location, code: 'DUPLICATE_OFFER' })
      return
    }
    this.keys.add(key)
    this.entries.push({ key, location, rows: [row] })
  }

  skip(location: string, code: string): void {
    this.skipped.push({ location, code })
  }

  /**
   * 모은 제품으로 페이지 결과를 만든다. 등록 하드웨어의 가격이 하나도 없으면 구조 변경으로 거부한다. 단, 출처가
   * 지역별 페이지이고 해당 지역에 등록 하드웨어가 없을 수 있으면, allowEmpty로 행이 없는 페이지를 허용한다.
   */
  page(
    evidence: SourcePageEvidence,
    name: string,
    nextCursor: string | null = null,
    options: { readonly allowEmpty?: boolean } = {},
  ): SourcePage {
    if (this.entries.length === 0 && options.allowEmpty !== true)
      throw new SourceConnectorError(
        'SOURCE_STRUCTURE_CHANGED',
        `${name} 원문에서 등록한 GPU의 가격을 찾지 못했다.`,
        false,
      )
    const resolved = resolveDuplicates(this.entries)
    return {
      evidence,
      rows: resolved.rows,
      skipped: [...this.skipped, ...resolved.skipped],
      nextCursor,
    }
  }
}

/** JSON 응답의 원문 근거다. */
export function jsonEvidence(response: SourceResponse): SourcePageEvidence {
  return {
    sourceUrl: response.evidenceUrl,
    contentType: 'application/json',
    bytes: response.bytes,
    observedAt: response.observedAt,
    metadata: response.metadata,
  }
}
