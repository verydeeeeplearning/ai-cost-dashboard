export interface IdempotencyRecord {
  readonly actorUserId: string
  readonly key: string
  readonly route: string
  readonly requestHash: string
  readonly status: 'in_progress' | 'completed'
  readonly responseStatus: number | null
  readonly responseBody: unknown | null
  readonly createdAt: Date
  readonly expiresAt: Date
}

/** 충돌 확인과 오래된 처리 중 기록의 인수는 어댑터에서 원자적으로 수행한다. */
export interface IdempotencyStore {
  /** 새 기록을 확보하면 null, 같은 행위자와 키의 기존 기록이 있으면 해당 기록을 반환한다. */
  reserve(record: IdempotencyRecord, now: Date): Promise<IdempotencyRecord | null>
  /** createdAt이 staleBefore보다 이른 처리 중 기록만 새 기록으로 바꾼다. */
  takeOver(record: IdempotencyRecord, staleBefore: Date): Promise<boolean>
  /** 확보한 시각이 현재 행과 같을 때만 완료한다. 인수된 기록을 이전 요청이 덮지 못하게 한다. */
  complete(
    actorUserId: string,
    key: string,
    claimedAt: Date,
    status: number,
    body: unknown,
  ): Promise<boolean>
  /** 확보한 시각이 현재 행과 같을 때만 처리 중 기록을 삭제한다. */
  release(actorUserId: string, key: string, claimedAt: Date): Promise<void>
}
