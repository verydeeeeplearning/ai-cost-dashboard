import type { CalculationRun } from '@/domain/platform/calculations/calculation-run'
import { PlatformDomainError } from '@/domain/platform/platform-error'

/** 완료한 완전한 실행의 금액만 승인 예산으로 고정할 수 있다. */
export function assertApprovableRun(run: Pick<CalculationRun, 'status' | 'completeness'>): void {
  if (run.status !== 'completed')
    throw new PlatformDomainError('RUN_FAILED', '완료한 계산 실행만 승인할 수 있다.')
  if (run.completeness !== 'complete')
    throw new PlatformDomainError('RUN_INCOMPLETE', '모든 금액을 산정한 실행만 승인할 수 있다.')
}
