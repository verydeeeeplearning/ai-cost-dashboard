import { z } from 'zod'
import { InvalidInputError } from '@/domain/errors/domain-error'
import { MAX_DECIMAL_TEXT_LENGTH } from '@/domain/value-objects/decimal'
import { normalizeSupportChargePolicy, type SupportChargePolicy } from '@/domain/tca/support-charge'

const decimalText = z
  .string()
  .max(MAX_DECIMAL_TEXT_LENGTH)
  .regex(/^\d+(?:\.\d{1,12})?$/)
const common = {
  version: z.literal(1),
  currency: z.string().regex(/^[A-Z]{3}$/),
  rateBasis: z.enum(['list', 'contract', 'declared_assumption']),
  minimumAmount: decimalText.nullable(),
  maximumAmount: decimalText.nullable(),
}
const tiers = z
  .array(z.object({ upTo: decimalText.nullable(), rate: decimalText }).strict())
  .min(1)
  .max(1000)
const schema = z.discriminatedUnion('kind', [
  z.object({ ...common, kind: z.literal('fixed'), amount: decimalText }).strict(),
  z.object({ ...common, kind: z.literal('rate'), rate: decimalText }).strict(),
  z.object({ ...common, kind: z.literal('graduated'), tiers }).strict(),
  z.object({ ...common, kind: z.literal('volume'), tiers }).strict(),
])

/** 신규 지원료 정책만 읽습니다. 구형 RecurringCost의 저장 reader를 대체하지 않습니다. */
export function parseSupportChargePolicy(value: unknown): SupportChargePolicy {
  const parsed = schema.safeParse(value)
  if (!parsed.success)
    throw new InvalidInputError(
      'supportChargePolicy',
      '지원료 정책의 엄격한 저장 형식이 유효해야 한다.',
    )
  return normalizeSupportChargePolicy(parsed.data)
}
