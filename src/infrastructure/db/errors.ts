import { DrizzleQueryError } from 'drizzle-orm/errors'

/**
 * DB 어댑터가 DB 작업의 오류를 감싸는 오류다. Drizzle은 질의 오류를 DrizzleQueryError로 감싸지만, 트랜잭션의 연결 획득처럼
 * 질의 밖에서 발생한 연결 풀 오류는 감싸지 않는다. 따라서 DB 어댑터는 질의 밖의 오류를 DatabaseOperationError로 감싸서
 * 전달해야 하고, 오류 분류는 감싼 오류를 DB 오류로 분류한다. 메시지는 원래 오류의 메시지를 포함하지 않는다.
 */
export class DatabaseOperationError extends Error {
  constructor(cause: unknown) {
    super('DB 작업이 실패했다.', { cause })
    this.name = 'DatabaseOperationError'
  }
}

/**
 * DB 오류의 분류다. 저장소 어댑터와 작업 단위는 분류로 오류 코드를 정하고, 서버 로그에는 databaseErrorLogFields의
 * 값만 기록한다. DB에서 발생하지 않은 오류는 코드가 없는 unknown이다.
 */
export type DatabaseErrorClassification =
  | {
      readonly kind: 'unique_violation'
      readonly constraint: string | null
      readonly table: string | null
    }
  | { readonly kind: 'retryable_conflict'; readonly code: string }
  | { readonly kind: 'unavailable'; readonly code: string | null }
  | {
      readonly kind: 'integrity_violation'
      readonly code: string
      readonly constraint: string | null
      readonly table: string | null
    }
  | { readonly kind: 'unknown'; readonly code: string | null }

/**
 * 서버 로그에 기록하는 DB 오류 값이다. 오류 메시지, detail, SQL, 질의 인자는 사용자 입력 값이나 비밀 값을 포함할 수
 * 있으므로, 로그 값에서 제외한다.
 */
export interface DatabaseErrorLogFields {
  readonly code: string | null
  readonly constraint: string | null
  readonly table: string | null
}

/** 트리거가 수정과 삭제를 거부할 때 발생시키는 메시지 형식이다(마이그레이션 0000의 reject_modification). */
const IMMUTABLE_ROW = /^IMMUTABLE_ROW:([a-z_][a-z0-9_]*)$/

/** 연결 실패를 나타내는 Node.js 오류 코드다. */
const CONNECTION_ERROR_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'EHOSTUNREACH',
  'ENETUNREACH',
])

/**
 * Postgres가 연결을 받을 수 없는 상태의 오류 코드다. 57P01(관리자 종료), 57P02(비정상 종료), 57P03(연결 불가 상태)이다.
 * 또한 08로 시작하는 연결 예외와 53으로 시작하는 자원 부족(예를 들어 53100 저장 용량 초과)도 저장소 사용 불가로 분류한다.
 */
const SERVER_UNAVAILABLE_CODES = new Set(['57P01', '57P02', '57P03'])

/** pg 연결 풀이 코드 없이 발생시키는 연결 오류의 메시지다. */
const CONNECTION_ERROR_MESSAGES = [
  /timeout exceeded when trying to connect/i,
  /connection terminated/i,
]

const RETRYABLE_CODES = new Set(['40P01', '40001'])

/** Postgres 오류 응답의 SQLSTATE 코드 형식이다(숫자와 대문자 5자). */
const SQLSTATE = /^[0-9A-Z]{5}$/

const MAX_CAUSE_DEPTH = 5

/**
 * DB 오류를 분류한다. Drizzle 0.45.x는 드라이버 오류를 DrizzleQueryError의 cause로 감싸므로, cause 연쇄에서 첫 오류
 * 코드를 읽는다. 반면 지연 확인 외래키처럼 커밋 시점에 발생한 오류는 감싸지 않은 드라이버 오류로 전달된다. 또한 DB에서
 * 발생하지 않은 오류(예를 들어 외부 API 호출의 연결 실패, 애플리케이션 오류 코드)는 코드가 있어도 unknown으로 분류한다.
 */
export function classifyDatabaseError(error: unknown): DatabaseErrorClassification {
  const chain = causeChain(error)
  if (!isDatabaseOriginated(chain)) {
    return { kind: 'unknown', code: null }
  }
  const driverError = chain.find((entry) => typeof entry.code === 'string')
  if (driverError === undefined) {
    return isConnectionMessage(chain)
      ? { kind: 'unavailable', code: null }
      : { kind: 'unknown', code: null }
  }
  const code = driverError.code as string
  const constraint = stringField(driverError, 'constraint')
  const table = stringField(driverError, 'table')
  if (code === '23505') {
    return { kind: 'unique_violation', constraint, table }
  }
  if (RETRYABLE_CODES.has(code)) {
    return { kind: 'retryable_conflict', code }
  }
  if (isUnavailableCode(code)) {
    return { kind: 'unavailable', code }
  }
  if (code === '23503' || code === '23514') {
    return { kind: 'integrity_violation', code, constraint, table }
  }
  if (code === 'P0001') {
    const immutableTable = immutableRowTable(driverError)
    if (immutableTable !== null) {
      return { kind: 'integrity_violation', code, constraint: null, table: immutableTable }
    }
  }
  return { kind: 'unknown', code }
}

/**
 * 서버 로그에 기록할 DB 오류 값을 만든다. 트리거 오류의 경우, 메시지에서 테이블 이름만 추출한다. 오류 분류와 달리 오류의
 * 출처를 확인하지 않으므로, 호출자는 DB 오류로 분류한 오류나 DB 작업에서 받은 오류에만 사용해야 한다.
 */
export function databaseErrorLogFields(error: unknown): DatabaseErrorLogFields {
  const driverError = causeChain(error).find((entry) => typeof entry.code === 'string')
  if (driverError === undefined) {
    return { code: null, constraint: null, table: null }
  }
  return {
    code: driverError.code as string,
    constraint: stringField(driverError, 'constraint'),
    table: stringField(driverError, 'table') ?? immutableRowTable(driverError),
  }
}

/** DB 오류 값을 로그 정책의 항목 이름(dbCode, dbConstraint, dbTable)으로 바꾸고, 값이 없는 항목은 제외한다. */
export function databaseLogEntries(
  fields: DatabaseErrorLogFields,
): Readonly<Record<string, string>> {
  return {
    ...(fields.code === null ? {} : { dbCode: fields.code }),
    ...(fields.constraint === null ? {} : { dbConstraint: fields.constraint }),
    ...(fields.table === null ? {} : { dbTable: fields.table }),
  }
}

type ErrorRecord = Readonly<Record<string, unknown>>

/**
 * 오류가 DB에서 발생했는지 확인한다. 먼저 Drizzle이 감싼 질의 오류와 DB 어댑터가 감싼 오류는 DB 오류다. 다음으로 pg와
 * PGlite의 오류 응답(severity와 SQLSTATE 코드)은 감싸지 않아도 DB 오류다. 예를 들어 지연 확인 외래키의 커밋 오류는
 * 감싸지 않은 오류 응답이다.
 */
function isDatabaseOriginated(chain: readonly ErrorRecord[]): boolean {
  return chain.some(
    (entry) =>
      entry instanceof DrizzleQueryError ||
      entry instanceof DatabaseOperationError ||
      (typeof entry.severity === 'string' &&
        typeof entry.code === 'string' &&
        SQLSTATE.test(entry.code)),
  )
}

/** 오류와 cause를 최대 5단계까지 나열한다. 순환 참조가 있으면, 이미 나열한 오류를 다시 만날 때 나열을 종료한다. */
function causeChain(error: unknown): ErrorRecord[] {
  const chain: ErrorRecord[] = []
  let current: unknown = error
  while (typeof current === 'object' && current !== null && chain.length < MAX_CAUSE_DEPTH) {
    const entry = current as ErrorRecord
    if (chain.includes(entry)) {
      break
    }
    chain.push(entry)
    current = entry.cause
  }
  return chain
}

function isUnavailableCode(code: string): boolean {
  return (
    CONNECTION_ERROR_CODES.has(code) ||
    SERVER_UNAVAILABLE_CODES.has(code) ||
    code.startsWith('08') ||
    code.startsWith('53')
  )
}

/** Drizzle의 질의 오류(query 속성)는 SQL을 메시지에 포함하므로, 드라이버 오류의 메시지만 확인한다. */
function isConnectionMessage(chain: readonly ErrorRecord[]): boolean {
  return chain.some(
    (entry) =>
      !('query' in entry) &&
      typeof entry.message === 'string' &&
      CONNECTION_ERROR_MESSAGES.some((pattern) => pattern.test(entry.message as string)),
  )
}

function immutableRowTable(entry: ErrorRecord): string | null {
  const message = entry.message
  if (typeof message !== 'string') {
    return null
  }
  return IMMUTABLE_ROW.exec(message)?.[1] ?? null
}

function stringField(entry: ErrorRecord, name: string): string | null {
  const value = entry[name]
  return typeof value === 'string' && value !== '' ? value : null
}
