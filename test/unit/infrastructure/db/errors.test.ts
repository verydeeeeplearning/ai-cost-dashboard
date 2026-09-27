import { DrizzleQueryError } from 'drizzle-orm/errors'
import { describe, expect, it } from 'vitest'
import {
  classifyDatabaseError,
  databaseErrorLogFields,
  DatabaseOperationError,
} from '@/infrastructure/db/errors'

interface PgErrorFields {
  readonly code: string
  readonly message?: string
  readonly constraint?: string
  readonly table?: string
  readonly detail?: string
}

/** pg 드라이버와 PGlite의 DatabaseError와 같은 속성(severity, SQLSTATE 코드)을 가진 오류를 만든다. */
function pgError(fields: PgErrorFields): Error {
  return Object.assign(new Error(fields.message ?? 'database error'), { severity: 'ERROR' }, fields)
}

/** 네트워크 연결 실패처럼 severity 없이 Node.js 오류 코드만 가진 오류를 만든다. */
function systemError(code: string, message = `connect ${code} 10.0.0.1:5432`): Error {
  return Object.assign(new Error(message), { code })
}

/** Drizzle 0.45.x는 드라이버 오류를 DrizzleQueryError의 cause로 감싼다. */
function wrapped(cause: Error): DrizzleQueryError {
  return new DrizzleQueryError('insert into "t" values ($1)', ['value-secret'], cause)
}

describe('classifyDatabaseError', () => {
  it('DrizzleQueryError의 cause에서 Postgres 오류 코드를 읽는다', () => {
    // Act
    const classification = classifyDatabaseError(
      wrapped(pgError({ code: '23505', constraint: 'ux_projects_name', table: 'projects' })),
    )

    // Assert
    expect(classification.kind).toBe('unique_violation')
  })

  it('23505는 제약 이름을 포함한 고유 제약 위반이다', () => {
    // Act
    const classification = classifyDatabaseError(
      pgError({ code: '23505', constraint: 'ux_projects_name', table: 'projects' }),
    )

    // Assert
    expect(classification).toEqual({
      kind: 'unique_violation',
      constraint: 'ux_projects_name',
      table: 'projects',
    })
  })

  it.each(['40P01', '40001'])('%s는 재시도할 수 있는 충돌이다', (code) => {
    // Act
    const classification = classifyDatabaseError(wrapped(pgError({ code })))

    // Assert
    expect(classification).toEqual({ kind: 'retryable_conflict', code })
  })

  it('P0001의 IMMUTABLE_ROW:<테이블> 메시지를 무결성 위반으로 분류하고, 메시지에서 테이블 이름을 추출한다', () => {
    // Act
    const classification = classifyDatabaseError(
      wrapped(pgError({ code: 'P0001', message: 'IMMUTABLE_ROW:audit_events' })),
    )

    // Assert
    expect(classification).toEqual({
      kind: 'integrity_violation',
      code: 'P0001',
      constraint: null,
      table: 'audit_events',
    })
  })

  it('IMMUTABLE_ROW 형식이 아닌 P0001은 알 수 없는 오류다', () => {
    // Act
    const classification = classifyDatabaseError(pgError({ code: 'P0001', message: 'other' }))

    // Assert
    expect(classification).toEqual({ kind: 'unknown', code: 'P0001' })
  })

  it.each([
    'ECONNREFUSED',
    'ECONNRESET',
    'ETIMEDOUT',
    'ENOTFOUND',
    '57P01',
    '57P03',
    '08006',
    '08001',
    '53100',
    '53300',
  ])('%s는 저장소 사용 불가다', (code) => {
    // Arrange: Drizzle은 질의 중 연결 실패도 DrizzleQueryError로 감싼다.
    const cause = code.startsWith('E') ? systemError(code) : pgError({ code })

    // Act
    const classification = classifyDatabaseError(wrapped(cause))

    // Assert
    expect(classification).toEqual({ kind: 'unavailable', code })
  })

  it('여러 주소의 연결 실패를 모은 AggregateError는 저장소 사용 불가다', () => {
    // Arrange: Node.js는 localhost의 IPv4와 IPv6 연결이 모두 실패하면, AggregateError를 발생시킨다.
    const error = Object.assign(
      new AggregateError([systemError('ECONNREFUSED'), systemError('ECONNREFUSED')]),
      { code: 'ECONNREFUSED' },
    )

    // Act
    const classification = classifyDatabaseError(wrapped(error))

    // Assert
    expect(classification).toEqual({ kind: 'unavailable', code: 'ECONNREFUSED' })
  })

  it('DB 어댑터가 DatabaseOperationError로 감싼 연결 제한 시간 초과와 연결 종료는 코드가 없어도 저장소 사용 불가다', () => {
    // Arrange: 트랜잭션의 연결 획득처럼 Drizzle이 감싸지 않는 연결 풀 오류는 DB 어댑터가 감싼다.
    const timeout = new DatabaseOperationError(new Error('timeout exceeded when trying to connect'))
    const terminated = new DatabaseOperationError(new Error('Connection terminated unexpectedly'))

    // Act
    const classifications = [classifyDatabaseError(timeout), classifyDatabaseError(terminated)]

    // Assert
    expect(classifications).toEqual([
      { kind: 'unavailable', code: null },
      { kind: 'unavailable', code: null },
    ])
  })

  it.each([
    [
      '외부 API 호출의 연결 실패(fetch failed와 ECONNREFUSED)',
      new TypeError('fetch failed', { cause: systemError('ECONNREFUSED') }),
    ],
    [
      '애플리케이션 오류 코드를 가진 오류',
      Object.assign(new Error('invalid'), { code: 'INVALID_SCENARIO' }),
    ],
    ['DB 어댑터가 감싸지 않은 연결 종료 문구', new Error('Connection terminated unexpectedly')],
  ])('DB에서 발생하지 않은 오류(%s)는 알 수 없는 오류이고, 코드를 반환하지 않는다', (_, error) => {
    // Act
    const classification = classifyDatabaseError(error)

    // Assert
    expect(classification).toEqual({ kind: 'unknown', code: null })
  })

  it.each([
    ['23503', 'fk_budget_baselines_superseded_by'],
    ['23514', 'ck_organization_usage_nonnegative'],
  ])('%s(외래키, CHECK)는 무결성 위반이다', (code, constraint) => {
    // Act
    const classification = classifyDatabaseError(
      wrapped(pgError({ code, constraint, table: 'budget_baselines' })),
    )

    // Assert
    expect(classification).toEqual({
      kind: 'integrity_violation',
      code,
      constraint,
      table: 'budget_baselines',
    })
  })

  it('지연 확인 외래키가 커밋 시점에 실패해도(DrizzleQueryError 없이) 무결성 위반이다', () => {
    // Act
    const classification = classifyDatabaseError(
      pgError({ code: '23503', constraint: 'fk_budget_baselines_superseded_by' }),
    )

    // Assert
    expect(classification).toMatchObject({ kind: 'integrity_violation', code: '23503' })
  })

  it.each([
    ['코드가 없는 오류', new Error('boom')],
    ['오류가 아닌 값', 'boom'],
    ['다른 Postgres 코드', pgError({ code: '42P01' })],
  ])('%s는 알 수 없는 오류다', (_, error) => {
    // Act
    const classification = classifyDatabaseError(error)

    // Assert
    expect(classification.kind).toBe('unknown')
  })
})

describe('databaseErrorLogFields', () => {
  it('로그용 값은 오류 코드, 제약 이름, 테이블 이름만 포함하고, 오류 메시지와 detail을 포함하지 않는다', () => {
    // Arrange
    const error = wrapped(
      pgError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "ux_users_email"',
        constraint: 'ux_users_email',
        table: 'users',
        detail: 'Key (email)=(person@example.com) already exists.',
      }),
    )

    // Act
    const fields = databaseErrorLogFields(error)

    // Assert
    expect(fields).toEqual({ code: '23505', constraint: 'ux_users_email', table: 'users' })
    expect(JSON.stringify(fields)).not.toContain('person@example.com')
    expect(JSON.stringify(fields)).not.toContain('value-secret')
  })

  it('IMMUTABLE_ROW 트리거 오류의 로그용 값은 메시지 전체가 아니라 메시지에서 추출한 테이블 이름만 포함한다', () => {
    // Act
    const fields = databaseErrorLogFields(
      pgError({ code: 'P0001', message: 'IMMUTABLE_ROW:audit_events' }),
    )

    // Assert
    expect(fields).toEqual({ code: 'P0001', constraint: null, table: 'audit_events' })
  })

  it('DB 오류가 아니면, 모든 값이 null이다', () => {
    // Act
    const fields = databaseErrorLogFields(new Error('boom'))

    // Assert
    expect(fields).toEqual({ code: null, constraint: null, table: null })
  })
})
