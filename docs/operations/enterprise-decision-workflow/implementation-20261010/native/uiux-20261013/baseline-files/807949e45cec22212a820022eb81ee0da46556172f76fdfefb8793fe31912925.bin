import type { RunSummaryDto } from '@/application/platform/dtos/projects'

/** 결과 상태는 색에 의존하지 않고 문구와 기호로 구분한다. */
export function RunStatus({ run }: { readonly run: RunSummaryDto | null }) {
  return (
    <span>
      {run === null
        ? '계산 기록 없음'
        : run.status === 'failed'
          ? '× 계산 실패'
          : run.status !== 'completed'
            ? '… 계산 중'
            : run.completeness === 'complete'
              ? '✓ 완전'
              : '? 미산정 포함'}
    </span>
  )
}
