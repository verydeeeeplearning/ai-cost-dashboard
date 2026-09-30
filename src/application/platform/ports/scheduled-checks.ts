/**
 * 예약 확인 작업의 종류다(2D 7-4). aggregator_cross_check는 집계기 교차 검증, model_performance_source는 Epoch AI
 * 성능 자료의 변경 확인이다. 두 작업 모두 발행 후보를 만들지 않고, 날짜별 결과 1건만 저장한다.
 */
export type ScheduledCheckType = 'aggregator_cross_check' | 'model_performance_source'

export interface ScheduledCheckRecord {
  readonly checkType: ScheduledCheckType
  /** 예약 실행의 UTC 날짜(YYYY-MM-DD)다. */
  readonly checkedOn: string
  readonly payload: unknown
  readonly createdAt: string
}

/** 예약 확인 결과의 저장소다. 같은 종류·날짜의 결과는 1건만 저장한다. */
export interface ScheduledCheckStore {
  find(checkType: ScheduledCheckType, checkedOn: string): Promise<ScheduledCheckRecord | null>
  latest(checkType: ScheduledCheckType): Promise<ScheduledCheckRecord | null>
  /** 결과를 저장한다. 같은 종류·날짜의 결과가 이미 있으면 저장하지 않고 false를 반환한다. */
  save(checkType: ScheduledCheckType, checkedOn: string, payload: unknown): Promise<boolean>
}

export type ScheduledCheckOutcome = 'executed' | 'already_completed' | 'not_started' | 'error'

export interface ScheduledCheckResultDto {
  readonly checkType: ScheduledCheckType
  readonly outcome: ScheduledCheckOutcome
  readonly summary?: Readonly<Record<string, unknown>>
  readonly errorCode?: string
}

/** 출처 그룹의 예약 수집 뒤에 실행하는 확인 작업이다. deadline은 요청 전체의 시간 예산이 끝나는 시각이다. */
export interface ScheduledCheck {
  readonly checkType: ScheduledCheckType
  execute(now: Date, deadline: Date): Promise<ScheduledCheckResultDto>
}
