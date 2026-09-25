import { InvalidInputError } from '@/domain/errors/domain-error'
import type { Decimal } from '@/domain/value-objects/decimal'

const IDENTIFIER_PATTERN = /^[a-z][a-z0-9-]*$/

export function requireNonNegative(value: Decimal, field: string): void {
  if (value.isNegative()) {
    throw new InvalidInputError(field, `${field} 값은 0 이상이어야 한다: ${value}`)
  }
}

export function requirePositive(value: Decimal, field: string): void {
  if (!value.isPositive()) {
    throw new InvalidInputError(field, `${field} 값은 0보다 커야 한다: ${value}`)
  }
}

export function requireAtLeast(value: Decimal, minimum: Decimal, field: string): void {
  if (value.compare(minimum) < 0) {
    throw new InvalidInputError(field, `${field} 값은 ${minimum} 이상이어야 한다: ${value}`)
  }
}

export function requireBetween(
  value: Decimal,
  minimum: Decimal,
  maximum: Decimal,
  field: string,
): void {
  if (value.compare(minimum) < 0 || value.compare(maximum) > 0) {
    throw new InvalidInputError(
      field,
      `${field} 값은 ${minimum} 이상 ${maximum} 이하여야 한다: ${value}`,
    )
  }
}

export function requirePositiveInteger(value: Decimal, field: string): void {
  if (!value.isPositive() || !value.isInteger()) {
    throw new InvalidInputError(field, `${field} 값은 양의 정수여야 한다: ${value}`)
  }
}

/** 식별자는 영문 소문자로 시작하고, 영문 소문자, 숫자, 하이픈만 사용한다. */
export function requireIdentifier(value: string, field: string): void {
  if (!IDENTIFIER_PATTERN.test(value)) {
    throw new InvalidInputError(field, `${field} 값이 식별자 형식이 아니다: '${value}'`)
  }
}

export function requireText(value: string, field: string): void {
  if (value.trim() === '') {
    throw new InvalidInputError(field, `${field} 값은 비어 있을 수 없다.`)
  }
}

export function requireOneOf<T extends string>(
  value: string,
  allowed: readonly T[],
  field: string,
): asserts value is T {
  if (!(allowed as readonly string[]).includes(value)) {
    throw new InvalidInputError(
      field,
      `${field} 값은 ${allowed.join(', ')} 중 하나여야 한다: '${value}'`,
    )
  }
}
