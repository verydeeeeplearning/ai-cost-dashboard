'use client'
import { useState } from 'react'
import { EnterpriseState, type EnterpriseStateCode } from './enterprise-state'
import { ScreenAction, ScreenNotice } from './screen-primitives'
import { ScreenDialog } from './screen-dialog'
import type { ServerCommandErrorDetails } from './server-command-error-view'

export function serverErrorState(
  error: string,
  details?: ServerCommandErrorDetails | null,
): EnterpriseStateCode {
  if (details) error = `${details.code} HTTP ${details.status}`
  if (/HTTP (401|403)|FORBIDDEN|UNAUTHORIZED/.test(error)) return 'K04'
  if (/SOURCE.*(WITHDRAW|SUPERSEDE)|EVIDENCE.*(WITHDRAW|STALE)/.test(error)) return 'K05'
  if (/HTTP 409|STALE_REVISION|REVISION_CONFLICT|FINGERPRINT/.test(error)) return 'K07'
  if (/BASIS|PERIOD_MISMATCH|INCOMPARABLE/.test(error)) return 'K06'
  return 'K09'
}
/** 현재 권리 재조회와 초안 복구는 분리한다. 접근 거절을 자동 재전송하지 않는다. */
export function ServerCommandRecovery({
  error,
  errorDetails,
  busy,
  onRead,
  onRetry,
  onRebase,
  onCancel,
}: {
  readonly error: string
  readonly errorDetails?: ServerCommandErrorDetails | null
  readonly busy: boolean
  readonly onRead: () => void
  readonly onRetry?: () => void
  readonly onRebase?: () => void
  readonly onCancel?: () => void
}) {
  const [role, setRole] = useState(false)
  if (!error && !busy) return null
  const code = busy ? 'K02' : serverErrorState(error, errorDetails)
  const invalid =
    !busy &&
    /HTTP 422|VALIDATION_FAILED|INVALID_INPUT/.test(
      errorDetails ? `${errorDetails.code} HTTP ${errorDetails.status}` : error,
    )
  return (
    <section aria-label="서버 상태 복구">
      {invalid ? (
        <ScreenNotice warning title="입력 값 확인이 필요합니다">
          형식·필수 값·참조 개정을 확인해 주세요. 남은 입력을 확인하고 잘못된 필드를 수정한 뒤 다시
          저장합니다.
        </ScreenNotice>
      ) : (
        <EnterpriseState
          code={code}
          detail={
            busy
              ? '현재 권한·고정 개정을 확인하고 있습니다.'
              : code === 'K07'
                ? '서버 기록과 초안의 기준이 다릅니다. 최신 개정과 비교한 뒤 명시적으로 새 개정을 저장하거나 초안을 취소해 주세요.'
                : code === 'K04'
                  ? '현재 조직·담당 역할의 read/process 권리가 필요합니다. 허용된 현재 조회로 확인하고 권한 담당 역할을 검토해 주세요.'
                  : code === 'K05'
                    ? '고정 근거의 현재 상태가 달라졌습니다. 기존 결과를 현재 read 권한으로 확인하고 새 가정 저장 전 대체 근거를 검토해 주세요.'
                    : code === 'K06'
                      ? '업무·기간·통화·비용 기준이 다릅니다. 같은 기준으로 입력을 맞춘 뒤 새 미리보기를 실행해 주세요.'
                      : '요청 처리 결과를 확인하지 못했습니다. 현재 기록 조회와 같은 요청으로 다시 확인하는 행동을 구분해 사용하세요.'
          }
        />
      )}
      {!busy && (
        <>
          {invalid ? (
            <ScreenAction
              onClick={() => {
                const input = document.querySelector<HTMLElement>(
                  '[aria-invalid="true"], main input:not([disabled])',
                )
                input?.focus()
              }}
            >
              입력 필드 확인
            </ScreenAction>
          ) : code === 'K04' ? (
            <ScreenAction onClick={() => setRole(true)}>권한 담당 역할 확인</ScreenAction>
          ) : (
            <ScreenAction onClick={onRead}>
              {code === 'K07'
                ? '최신 개정과 비교'
                : code === 'K05'
                  ? '고정 근거 현재 상태 확인'
                  : '현재 권한으로 기록 다시 확인'}
            </ScreenAction>
          )}
          {code === 'K04' && <ScreenAction onClick={onRead}>현재 조회 권한 다시 확인</ScreenAction>}
          {code === 'K07' && onRebase && (
            <ScreenAction onClick={onRebase}>내 초안으로 새 개정</ScreenAction>
          )}
          {code === 'K09' && !invalid && onRetry && (
            <ScreenAction onClick={onRetry}>같은 요청 재시도 · 같은 입력</ScreenAction>
          )}
          {onCancel && (
            <ScreenAction onClick={onCancel}>편집 초안 취소 · 고정 기록 유지</ScreenAction>
          )}
        </>
      )}
      <ScreenDialog open={role} title="현재 권한 담당 역할 확인" onCancel={() => setRole(false)}>
        <p>
          조직 소유자·관리자에게 현재 조직 멤버십과 해당 자료의 read/process 권리를 확인합니다. 이
          버튼은 권리를 변경하거나 외부 메시지를 발송하지 않습니다.
        </p>
        <ScreenAction onClick={() => setRole(false)}>권한 안내 닫기</ScreenAction>
      </ScreenDialog>
    </section>
  )
}
