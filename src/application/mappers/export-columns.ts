/** 브라우저 계산과 저장한 계산에 공통으로 사용하는 CSV 열이다. */
export const EXPORT_COLUMNS = Object.freeze([
  '업무',
  '배포 방식',
  '기간',
  '상태',
  '금액',
  '통화',
  '사유',
  '기준정보 버전',
  '계산 실행 ID',
] as const)

/**
 * 하드웨어 대안(시나리오 형식 4)이 있을 때만 추가하는 출처 열이다. 하드웨어 대안이 없으면, 추가하지 않으므로,
 * 형식 1·2·3 시나리오의 CSV는 바뀌지 않는다.
 */
export const HARDWARE_EXPORT_COLUMNS = Object.freeze([
  '측정 곡선',
  '스냅숏 해시',
  '근사값',
  '가격 출처',
] as const)

/** 출처 열을 만드는 하드웨어 대안의 기록이다. 시나리오 개요의 하드웨어 대안과 결과 문서의 기록이 모두 충족한다. */
export interface HardwareExportSource {
  readonly snapshot: { readonly contentHash: string }
  readonly price: {
    readonly source: string
    readonly sourceRef?: string | null
    readonly asOf?: string | null
  }
  readonly workloads: readonly {
    readonly workloadId: string
    readonly sourceRef: string
    readonly approximated: boolean
  }[]
}

/**
 * 업무 행의 출처 열이다. 업무가 선택한 대안이 하드웨어 대안이면, 해당 업무에 적용한 곡선의 출처, 스냅숏 해시, 근사
 * 여부, 가격 출처를 기록하고, 하드웨어 대안이 아니면, 빈 칸이다. 가격 출처는 가격 종류 코드이고, 출처 주소나 조회일이
 * 있으면, 괄호 안에 함께 기록한다(사유 열과 같은 형식).
 */
export function hardwareExportCells(
  source: HardwareExportSource | undefined,
  workloadId: string,
): readonly string[] {
  const curve = source?.workloads.find((item) => item.workloadId === workloadId)
  if (source === undefined || curve === undefined) {
    return HARDWARE_EXPORT_COLUMNS.map(() => '')
  }
  const { price } = source
  const details = [price.sourceRef, price.asOf].filter(
    (value): value is string => typeof value === 'string' && value !== '',
  )
  return [
    curve.sourceRef,
    source.snapshot.contentHash,
    String(curve.approximated),
    details.length === 0 ? price.source : `${price.source}(${details.join(', ')})`,
  ]
}

/**
 * 형식 5에서 환율 개정을 선택했을 때만 추가하는 환율 열이다(2C 6-5). 모든 행에 같은 값을 기록하며, 개정을 선택하지 않은
 * 시나리오의 CSV는 바뀌지 않는다.
 */
export const FX_EXPORT_COLUMNS = Object.freeze([
  '적용 환율',
  '환율 기준일',
  '환율 출처',
  '환율 개정',
] as const)

/** 환율 열을 만드는 선택 개정의 기록이다. value는 계산 통화 1단위당 표시 통화 금액의 10진 문자열이다. */
export interface FxExportSource {
  readonly value: string
  readonly asOf: string
  readonly provider: string
  readonly revisionId: string
}

export function fxExportCells(source: FxExportSource): readonly string[] {
  return [source.value, source.asOf, source.provider, source.revisionId]
}
