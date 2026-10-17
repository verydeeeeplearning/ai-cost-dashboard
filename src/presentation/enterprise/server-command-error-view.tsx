'use client'

export interface ServerCommandErrorDetails {
  readonly code: string
  readonly status: number
  readonly requestId: string | null
}

export function serverCommandErrorMessage(details: ServerCommandErrorDetails) {
  if (details.status === 401 || details.status === 403)
    return '현재 권한으로 이 자료를 확인할 수 없습니다. 제한된 표시를 초기화했습니다. 현재 조회 권한을 다시 확인하세요.'
  if (/SOURCE.*(WITHDRAW|SUPERSEDE)|EVIDENCE.*(WITHDRAW|STALE)/.test(details.code))
    return '고정 근거의 현재 상태가 달라졌습니다. 표시 결과를 초기화했습니다. 현재 권한으로 근거를 다시 확인하세요.'
  if (details.status === 409)
    return '다른 변경이 있습니다. 표시 결과를 초기화했습니다. 최신 내용을 다시 조회하고 남은 입력과 비교하세요.'
  if (details.status === 422)
    return '입력 값이나 참조를 확인해야 합니다. 표시 결과를 초기화했습니다. 남은 입력의 형식·필수 값과 고정 개정을 확인하세요.'
  if (details.status >= 500)
    return '서버 오류로 처리 결과를 확인하지 못했습니다. 표시 결과를 초기화했습니다. 현재 기록을 조회하고 필요한 경우 같은 요청으로 다시 확인하세요.'
  return '요청을 처리하지 못했습니다. 표시 결과를 초기화했습니다. 현재 권한과 기록을 다시 확인하세요.'
}

export function ServerCommandErrorView({
  error,
  details,
}: {
  readonly error: string
  readonly details?: ServerCommandErrorDetails | null
}) {
  if (!error) return null
  return (
    <div>
      <p role="alert">{error}</p>
      {details && (
        <details>
          <summary>오류 상세</summary>
          <p>
            코드: {details.code} · HTTP {details.status} · 요청 ID: {details.requestId ?? '없음'}
          </p>
        </details>
      )}
    </div>
  )
}
