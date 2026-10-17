'use client'
import { ScreenPanel, ScreenAction } from './screen-primitives'
export type EnterpriseStateCode =
  'K01' | 'K02' | 'K03' | 'K04' | 'K05' | 'K06' | 'K07' | 'K08' | 'K09'
const labels: Record<EnterpriseStateCode, string> = {
  K01: '아직 자료가 없습니다',
  K02: '현재 자료를 확인하는 중입니다',
  K03: '일부 자료만 확인됐습니다',
  K04: '현재 조회 권한이 필요합니다',
  K05: '고정 근거의 현재 상태가 변경됐습니다',
  K06: '비교 기준이 다릅니다',
  K07: '새 기록과 편집 초안이 충돌합니다',
  K08: '실제 고객 자료 연결은 보류 중입니다',
  K09: '자료 처리를 완료하지 못했습니다',
}
/** 제한 상태에는 결과 children을 받지 않아 금액·파생값·배경 자료를 노출하지 않습니다. */
export function EnterpriseState({
  code,
  detail,
  onRetry,
}: {
  readonly code: EnterpriseStateCode
  readonly detail?: string
  readonly onRetry?: () => void
}) {
  return (
    <div
      data-enterprise-state={code}
      aria-busy={code === 'K02'}
      role={code === 'K09' || code === 'K07' ? 'alert' : 'status'}
    >
      <ScreenPanel title={labels[code]}>
        <p>
          {detail ??
            (code === 'K04'
              ? '허용된 대상과 담당 역할을 확인해 주세요.'
              : '미확인을 0으로 표시하지 않습니다. 입력 가정·기간·단위를 확인해 주세요.')}
        </p>
        {onRetry && (
          <ScreenAction
            unavailable={code === 'K02'}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={onRetry}
          >
            다시 확인 · 초안 유지
          </ScreenAction>
        )}
      </ScreenPanel>
    </div>
  )
}
