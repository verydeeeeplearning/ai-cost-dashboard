/** DB 응답 확인 포트다. 제한 시간 안에 응답하면, ok이고, 실패하거나 시간을 넘으면, unavailable이다. */
export interface DatabaseHealth {
  check(timeoutMs: number): Promise<'ok' | 'unavailable'>
}
