import type {
  PublishedPriceObservationData,
  PriceObservation,
} from '@/application/reference-data/price-observations'
import type { TcaPublicRateInput } from '@/application/tca/public-price-source'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { pricePerQuantity, marketOf } from '@/domain/platform/catalog/price-revision'
import { Decimal } from '@/domain/value-objects/decimal'
import { PlatformApiClient } from './platform-api-client'
import type { TcaServerLedgerDraft } from './enterprise-tca-ledger-api-client'
export interface PublicApiCandidate {
  readonly key: string
  readonly name: string
  readonly observations: readonly PriceObservation[]
  readonly rates: Readonly<Partial<Record<'input_token' | 'output_token', string>>>
}
export interface PublicApiEvidenceBinding {
  readonly priceRevisionId: string
  readonly priceHash: string
  readonly ref: TcaPublicRateInput['evidence']
}
export class EnterprisePublicPriceApiClient {
  constructor(private readonly api: PlatformApiClient) {}
  read(releaseId: string, signal?: AbortSignal): Promise<PublishedPriceObservationData> {
    if (!releaseId || releaseId.length > 200 || /[\u0000-\u001f]/.test(releaseId))
      throw new TypeError('고정 발행 ID가 필요합니다.')
    return this.api.request(`/api/catalog/releases/${encodeURIComponent(releaseId)}/prices`, {
      signal,
    })
  }
}
/** 가격의 적용 차원을 모두 고정한다. 입력·출력 이외의 누락 항목을 가격0으로 채우지 않는다. */
export function groupPublicApiCandidates(
  data: PublishedPriceObservationData,
): readonly PublicApiCandidate[] {
  if (data.scope.kind !== 'public') throw new TypeError('고정 공개 발행 가격이 필요합니다.')
  const groups = new Map<string, PriceObservation[]>()
  for (const observation of data.observations) {
    const p = observation.price
    if (
      p.scope.kind !== 'public' ||
      !p.modelId ||
      !['input_token', 'output_token'].includes(p.dimension)
    )
      continue
    const key = canonicalJson({
      modelId: p.modelId,
      optionId: p.optionId,
      provider: p.provider,
      channel: p.channel,
      region: p.region,
      market: marketOf(p.market),
      currency: p.currency,
      conditions: p.conditions,
      effectiveFrom: p.effectiveFrom,
      effectiveUntil: p.effectiveUntil,
      effectiveDateStatus: p.effectiveDateStatus,
    })
    const rows = groups.get(key) ?? []
    if (rows.some((row) => row.price.dimension === p.dimension))
      throw new TypeError('같은 조건의 중복 가격은 검토해야 합니다.')
    groups.set(key, [...rows, observation])
  }
  return [...groups].map(([key, observations]) => ({
    key,
    name: observations[0]!.price.modelId!,
    observations: observations.toSorted((a, b) =>
      a.price.dimension.localeCompare(b.price.dimension),
    ),
    rates: Object.fromEntries(
      observations.map((o) => [o.price.dimension, pricePerQuantity(o.price, '1000000').toString()]),
    ),
  }))
}
export function publicCandidateDraft(
  candidate: PublicApiCandidate,
  base: TcaServerLedgerDraft['boundary'],
  bindings: readonly PublicApiEvidenceBinding[],
  input: { readonly requests: string; readonly inputTokens: string; readonly outputTokens: string },
): TcaServerLedgerDraft {
  const quantity = (value: string) => {
    const n = Decimal.parse(value)
    if (!n.isInteger() || !n.isPositive())
      throw new TypeError('문의·토큰 수량은 명시한 양의 정수 가정이어야 합니다.')
    return n
  }
  const requests = quantity(input.requests)
  if (
    candidate.observations.length !== 2 ||
    !candidate.rates.input_token ||
    !candidate.rates.output_token
  )
    throw new TypeError('같은 조건의 입력·출력 가격이 모두 필요합니다.')
  const publicRates = candidate.observations.map(({ price }) => {
    const binding = bindings.find(
      (b) => b.priceRevisionId === price.id && b.priceHash === price.contentHash,
    )
    if (!binding || binding.ref.scope !== 'public' || binding.ref.dataType !== 'official_price')
      throw new TypeError('가격 개정과 hash에 대응하는 E02 업무 바인딩이 필요합니다.')
    if (price.currency !== base.reportingCurrency)
      throw new TypeError('같은 통화의 경계가 필요합니다. 환율을 추정하지 않습니다.')
    return {
      evidence: binding.ref,
      quantity: requests
        .times(quantity(price.dimension === 'input_token' ? input.inputTokens : input.outputTokens))
        .toString(),
      servicePeriod: base.period,
      cashDate: null,
      recognitionPolicy: 'as_reported' as const,
      ownerRole: 'finance',
      scope: { kind: 'unallocated' as const },
      taxRecoverable: null,
    }
  })
  return {
    boundary: {
      ...base,
      categoryScope: base.categoryScope.map((c) => ({
        ...c,
        status:
          c.categoryId === 'model_api' || c.categoryId === 'personnel'
            ? 'included'
            : 'not_applicable',
        reason:
          c.categoryId === 'model_api' || c.categoryId === 'personnel'
            ? null
            : '선언한 API 직접비·공수 비교 범위 밖',
      })),
      expectedInputs: [
        ...candidate.observations.map((o) => ({
          key: `public_price:${o.price.id}`,
          categoryId: 'model_api' as const,
          required: true,
        })),
        { key: 'human-review', categoryId: 'personnel' as const, required: true },
        { key: 'retry-usage', categoryId: 'model_api' as const, required: true },
      ],
    },
    lines: [],
    publicRates,
  }
}
