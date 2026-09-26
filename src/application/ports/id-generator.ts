/** 저장 항목의 ID를 만든다. 만든 ID는 서로 겹치지 않아야 한다. */
export interface IdGenerator {
  next(): string
}
