import type { ApplicationErrorDto, FieldIssue, Result } from '@/application/errors'
import { COPY } from '@/presentation/copy'

/**
 * 유스케이스가 예외를 던졌을 때 화면이 표시하는 오류 코드다. 유스케이스는 예상한 실패를 결과로 돌려주므로, 예외는
 * 실행 환경의 문제이거나 결함이다.
 */
export const UNEXPECTED_ERROR = 'UNEXPECTED_ERROR'

/** 화면이 표시하는 오류다. 유스케이스가 돌려준 오류이거나, 유스케이스가 예외를 던진 경우의 오류다. */
export type ScreenErrorDto =
  | ApplicationErrorDto
  | {
      readonly code: typeof UNEXPECTED_ERROR
      readonly message: string
      readonly issues: readonly FieldIssue[]
    }

export type ScreenResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: ScreenErrorDto }

/**
 * 유스케이스의 결과를 기다린다. 유스케이스가 예외를 던지면 UNEXPECTED_ERROR 실패로 바꾼다. 따라서 화면이 계산 중
 * 상태에 남지 않고, 실패를 알린 뒤 새로 고침을 안내한다.
 */
export async function settle<T>(pending: Promise<Result<T>>): Promise<ScreenResult<T>> {
  try {
    return await pending
  } catch {
    return {
      ok: false,
      error: { code: UNEXPECTED_ERROR, message: COPY.unexpectedError, issues: [] },
    }
  }
}

/**
 * 오류 코드만 넣는 짧은 실패 문구에 새로 고침 안내를 덧붙인다. 유스케이스가 예외를 던진 경우(UNEXPECTED_ERROR)에는
 * 코드만으로 다음 행동을 알 수 없기 때문이다. 반면 다른 실패는 문구를 그대로 반환한다.
 */
export function withUnexpectedGuidance(text: string, code: string): string {
  return code === UNEXPECTED_ERROR ? `${text} ${COPY.unexpectedError}` : text
}

/**
 * 다시 계산하는 화면의 상태 문구다. 입력 오류이면 입력을 고치도록 안내하고, 다른 실패이면 이전 입력 기준 결과를
 * 표시한다고 알린다. 실패가 없으면 계산 중에는 계산 중 문구를, 계산을 마치면 빈 문자열을 반환한다.
 */
export function recalculationStatus(
  error: ScreenErrorDto | undefined,
  calculating: boolean,
  copy: { readonly invalid: string; readonly calculating: string },
): string {
  if (error !== undefined) {
    return error.code === 'INVALID_SCENARIO' ? copy.invalid : COPY.staleResult
  }
  return calculating ? copy.calculating : ''
}
