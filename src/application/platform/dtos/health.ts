/** 상태 확인 API(A1)의 응답이다. DB를 확인하지 못해도 200으로 응답하고, status로 상태를 알린다. */
export interface PlatformHealthDto {
  readonly status: 'ok' | 'degraded'
  readonly database: 'ok' | 'not_configured' | 'unavailable'
  readonly auth: 'configured' | 'not_configured'
  /** 함수가 실행된 Vercel 지역이다. 예를 들어 sin1이다. */
  readonly region: string | null
  /** 배포한 커밋의 앞 7자다. 운영자는 단계를 main 브랜치에 병합한 뒤, commit 값을 병합 커밋과 비교한다. */
  readonly commit: string | null
}
