import { z } from 'zod'
import { isCatalogDate } from '@/domain/platform/catalog/price-revision'
import { MAX_DECIMAL_TEXT_LENGTH } from '@/domain/value-objects/decimal'

export const decimalString = z
  .string()
  .max(MAX_DECIMAL_TEXT_LENGTH)
  .regex(/^\d+(\.\d{1,12})?$/, '0 이상의 10진 문자열이어야 한다(소수점 이하 최대 12자리)')
export const text = z.string().trim().min(1, '비어 있을 수 없다')
export const identifier = z
  .string()
  .regex(/^[a-z][a-z0-9-]*$/, '영문 소문자로 시작하는 식별자여야 한다')
export const calendarDate = z
  .string()
  .refine(isCatalogDate, 'YYYY-MM-DD 형식의 달력에 있는 날짜여야 한다')
export const qualityTier = z.enum(['basic', 'balanced', 'flagship'])
