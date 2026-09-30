import { ASSUMPTION_VALUE_LABELS } from '@/presentation/copy'

export interface GpuPriceSourceInput {
  readonly source: 'org_quote' | 'public_list' | 'reference_estimate'
  readonly provider?: string
  /** 조회일(YYYY-MM-DD) 또는 기준 월(YYYY-MM)이다. */
  readonly asOf?: string
}

/**
 * GPU 가격의 출처 문구다. 하드웨어 비교 화면과 모델 목록 화면이 같은 문구를 사용한다. 참고 추정가는 출처 이름에
 * 공급자(SemiAnalysis)가 들어 있으므로, 공급자를 반복하지 않는다. 조회일은 '조회', 기준 월은 '기준'으로 표시한다.
 */
export function gpuPriceSourceText({ source, provider, asOf }: GpuPriceSourceInput): string {
  const parts = [ASSUMPTION_VALUE_LABELS[source] ?? source]
  if (provider !== undefined && source === 'public_list') {
    parts.push(provider)
  }
  if (asOf !== undefined) {
    parts.push(`${asOf} ${asOf.length > 7 ? '조회' : '기준'}`)
  }
  return parts.join(' · ')
}
