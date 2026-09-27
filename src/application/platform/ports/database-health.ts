/**
 * DB 응답 확인 포트다. DB가 제한 시간 안에 응답하면, 결과는 ok다. 반면 질의가 실패하거나, 제한 시간을 초과하면, 결과는
 * unavailable이다.
 */
export interface DatabaseHealth {
  check(timeoutMs: number): Promise<'ok' | 'unavailable'>
}
