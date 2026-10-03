import { z } from 'zod'
import { ApplicationError } from '@/application/errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { deepFreeze } from '@/application/mappers/deep-freeze'
import type { Hasher } from '@/application/ports/hasher'
import type { PublishedPriceObservationData } from '@/application/reference-data/price-observations'
import { priceRevisionOf, type ReferenceScope } from '@/domain/platform/catalog/price-revision'
import { priceRevisionSchema } from './price-selection-schema'

const schema = z.strictObject({
  releaseId: z.string(),
  scope: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('public') }),
    z.strictObject({ kind: z.literal('organization'), organizationId: z.string() }),
  ]),
  observations: z
    .array(
      z.strictObject({
        price: priceRevisionSchema,
        evidence: z.array(
          z.strictObject({
            id: z.string(),
            sourceUrl: z
              .string()
              .max(4096)
              .regex(/^(?:https:\/\/[^\s?#@]+|upload:[^\s]+)$/),
            observedAt: z.iso.datetime(),
            rawHash: z.string().regex(/^[a-f0-9]{64}$/),
          }),
        ),
      }),
    )
    .max(50000),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
})

/** 수집 가격은 같은 발행·범위에 고정한 원문만 표시한다. 계산용 대안은 만들지 않는다. */
export async function parsePriceObservations(
  body: unknown,
  releaseId: string,
  scope: ReferenceScope,
  referenceRevisionIds: unknown,
  hasher: Hasher,
): Promise<PublishedPriceObservationData> {
  const fail = (): never => {
    throw new ApplicationError('REFERENCE_DATA_INVALID', '수집 가격의 해시나 발행 참조가 다르다.')
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) return fail()
  const { contentHash, ...document } = parsed.data
  const hash = (value: unknown) => hasher.sha256Hex(canonicalJson(value))
  if (
    document.releaseId !== releaseId ||
    canonicalJson(document.scope) !== canonicalJson(scope) ||
    (await hash(document)) !== contentHash ||
    !Array.isArray(referenceRevisionIds)
  )
    return fail()
  const seen = new Set<string>()
  for (const { price, evidence } of document.observations) {
    const { id, contentHash: priceHash, ...payload } = price
    if (
      seen.has(id) ||
      !referenceRevisionIds.includes(id) ||
      (await hash(payload)) !== priceHash ||
      (price.scope.kind !== 'public' && canonicalJson(price.scope) !== canonicalJson(scope)) ||
      evidence.some((row) => !price.evidenceIds.includes(row.id))
    )
      return fail()
    seen.add(id)
    try {
      priceRevisionOf(price)
    } catch {
      return fail()
    }
  }
  return deepFreeze(parsed.data)
}
