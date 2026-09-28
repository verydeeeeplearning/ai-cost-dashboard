/** 입력 경로의 공통 항목을 사용자에게 익숙한 이름으로 표시한다. */
export function changedInputLabel(path: string): string {
  const labels: Readonly<Record<string, string>> = {
    periods: '기간',
    employees: '직원 수',
    months: '개월 수',
    releaseId: '기준정보 릴리스',
    selection: '선택 대안',
    baselineSelection: '기준안 대안',
    demand: '업무 수요',
    participationRates: '참여율',
    quoteMode: '견적 방식',
    displayCurrency: '표시 통화',
    exchangeRate: '환율',
    experiments: '실험',
    budget: '예산',
    constraints: '조건',
  }
  return path
    .split('.')
    .map((part) => labels[part] ?? (/^\d+$/.test(part) ? String(Number(part) + 1) : part))
    .join(' · ')
}
