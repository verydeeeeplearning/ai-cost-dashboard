import type { SelfHostPerformanceDto } from '@/application/dtos/model-performance-view'
import { COPY } from '@/presentation/copy'
import { formatMoneyFull, formatSpeed, groupDigits } from './format'

/** 표의 자체 운영 열의 표시다. 100만 토큰당 비용, 하드웨어와 운영점, 지수 대비 비용 순서다. */
export function selfHostText(selfHost: SelfHostPerformanceDto | undefined): string {
  if (selfHost === undefined) {
    return '-'
  }
  return COPY.modelsPage.table.selfHostValue(
    formatMoneyFull(selfHost.costPerMillion),
    selfHost.hardwareName,
    formatSpeed(selfHost.operatingPoint),
    selfHost.qualityPerCost === undefined
      ? '-'
      : groupDigits(Math.round(Number(selfHost.qualityPerCost)).toString()),
  )
}
