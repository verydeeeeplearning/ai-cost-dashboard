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
