import type { Hasher } from '@/application/ports/hasher'
import type { Clock } from '@/application/ports/clock'
import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { Decimal } from '@/domain/value-objects/decimal'
import { tokenVolume } from '@/domain/value-objects/token-volume'
import { calculateApiCost } from '@/domain/services/api-cost'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterprisePeriod,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  assessPublicEconomicReference,
  type PublicEconomicReferenceUse,
} from '@/domain/enterprise/public-economic-reference'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type {
  PublicEconomicInputReader,
  PublicEconomicReferenceAccessReader,
  PublicEconomicReferenceRequest,
  PublicEconomicCalculationInput,
} from '../ports/public-economic-references'
import { enterpriseCostToDto } from '../mappers/alternative'
import { observedApiBillingPricing } from '../mappers/observed-api-billing-pricing'
import { InspectPublicEconomicReference } from './inspect-public-economic-reference'
import { ReadPublicEconomicAccess } from './read-public-economic-access'

export type ApiPriceReference = PublicEconomicReferenceRequest & { readonly kind: 'api_price' }
export interface ObservedApiCostInput {
  readonly scope: EnterpriseScope
  readonly service: { readonly entityId: string; readonly revisionId: string }
  readonly period: EnterprisePeriod
  readonly requests: string
  readonly inputTokensPerRequest: string
  readonly outputTokensPerRequest: string
  readonly policy: 'observed_snapshot/1'
  readonly billing: {
    readonly cacheReadShare: string
    readonly cacheWriteShare: string
    readonly batchShare: string
  }
  readonly prices: {
    readonly input: ApiPriceReference
    readonly output: ApiPriceReference
    readonly cache: {
      readonly read: ApiPriceReference
      readonly write: ApiPriceReference
      readonly ttlSeconds: 300 | 3600
    } | null
    readonly batch: { readonly input: ApiPriceReference; readonly output: ApiPriceReference } | null
  }
}
type Snapshot = Extract<PublicEconomicCalculationInput, { kind: 'api_price' }>
/** 공개 가격의 현재 이용권을 확인하고 기존 토큰 엔진으로 계산합니다. 청구·외부 호출을 만들지 않습니다. */
export class PreviewObservedApiCost {
  constructor(
    private readonly deps: {
      readonly unitOfWork: EnterpriseUnitOfWork
      readonly reader: PublicEconomicInputReader
      readonly access: PublicEconomicReferenceAccessReader
      readonly clock: Clock
      readonly hasher: Hasher
    },
  ) {}
  async execute(context: RequestContext, input: ObservedApiCostInput) {
    assertEnterpriseScope(input.scope)
    assertEnterprisePeriod(input.period)
    assertEnterpriseUuid(input.service.entityId)
    assertEnterpriseUuid(input.service.revisionId)
    if (input.policy !== 'observed_snapshot/1') throw new PlatformError('VALIDATION_REQUIRED')
    const quantity = (raw: string) => {
      if (typeof raw !== 'string' || raw.length > 24) throw new PlatformError('VALIDATION_FAILED')
      const value = Decimal.parse(raw)
      if (
        value.isNegative() ||
        !value.isInteger() ||
        value.compare(Decimal.parse('1000000000000')) > 0
      )
        throw new PlatformError('VALIDATION_FAILED')
      return value
    }
    const share = (raw: string) => {
      const value = Decimal.parse(raw)
      if (value.isNegative() || value.compare(Decimal.ONE) > 0)
        throw new PlatformError('VALIDATION_FAILED')
      return value
    }
    const requests = quantity(input.requests),
      inputPerRequest = quantity(input.inputTokensPerRequest),
      outputPerRequest = quantity(input.outputTokensPerRequest)
    const billing = {
      cacheReadShare: share(input.billing.cacheReadShare),
      cacheWriteShare: share(input.billing.cacheWriteShare),
      batchShare: share(input.billing.batchShare),
    }
    if (billing.cacheReadShare.plus(billing.cacheWriteShare).compare(Decimal.ONE) > 0)
      throw new PlatformError('VALIDATION_FAILED')
    if (
      (billing.cacheReadShare.isPositive() || billing.cacheWriteShare.isPositive()) &&
      !input.prices.cache
    )
      throw new PlatformError('VALIDATION_REQUIRED', 'CACHE_PRICE_REQUIRED')
    if (billing.batchShare.isPositive() && !input.prices.batch)
      throw new PlatformError('VALIDATION_REQUIRED', 'BATCH_PRICE_REQUIRED')
    const authorize = async (tx: EnterpriseReadPorts) => {
      await tx.currentAccess.requireReadAccess({
        actor: context.actor,
        organizationId: input.scope.organizationId,
        action: 'enterprise.read',
      })
      const entity = await tx.services.getById(input.scope, input.service.entityId),
        revision = await tx.services.getRevision(input.scope, input.service.revisionId)
      if (!entity || !revision || revision.entityId !== entity.id)
        throw new PlatformError('NOT_FOUND')
    }
    await this.deps.unitOfWork.readSnapshot(authorize)
    const inspector = new InspectPublicEconomicReference(this.deps)
    const sources: {
      reference: ApiPriceReference
      usage: PublicEconomicReferenceUse
      metadata: NonNullable<Awaited<ReturnType<PublicEconomicInputReader['readFixed']>>>
    }[] = []
    const requireEstimate = (
      assessment: Awaited<ReturnType<InspectPublicEconomicReference['execute']>>['assessment'],
    ) => {
      if (!assessment.canEstimate)
        throw new PlatformError(
          assessment.reasons.some(
            (reason) =>
              reason.includes('_DENIED') ||
              reason.includes('_EXPIRED') ||
              ['SOURCE_WITHDRAWN', 'SOURCE_ACCESS_RESTRICTED'].includes(reason),
          )
            ? 'EVIDENCE_ACCESS_REVOKED'
            : 'VALIDATION_REQUIRED',
        )
    }
    const read = async (reference: ApiPriceReference): Promise<Snapshot> => {
      if (reference.kind !== 'api_price') throw new PlatformError('MALFORMED_REQUEST')
      const metadata = await this.deps.reader.readFixed(reference)
      if (!metadata) throw new PlatformError('NOT_FOUND')
      if (
        reference.expectedNormalizedHash !== undefined &&
        reference.expectedNormalizedHash !== metadata.normalizedHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const conditions = Object.fromEntries(
        Object.entries(metadata.conditions).filter(
          (entry): entry is [string, string] => entry[1] !== null,
        ),
      )
      const usage: PublicEconomicReferenceUse = {
        purpose: 'cost_estimate',
        period: input.period,
        expectedUnit: 'USD/1M tokens',
        expectedCurrency: 'USD',
        conditions,
        temporalPolicy: 'snapshot_reference',
        use: 'internal_report',
      }
      const fixed = { ...reference, expectedNormalizedHash: metadata.normalizedHash }
      const checked = await inspector.execute(fixed, usage)
      requireEstimate(checked.assessment)
      const value = await this.deps.reader.readInput(fixed)
      if (
        value?.kind !== 'api_price' ||
        value.fixed.normalizedHash !== metadata.normalizedHash ||
        value.fixed.revisionId !== reference.revisionId ||
        value.fixed.itemId !== reference.itemId
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      sources.push({ reference: fixed, usage, metadata })
      return value
    }
    const pricing = observedApiBillingPricing({
      policy: input.policy,
      input: await read(input.prices.input),
      output: await read(input.prices.output),
      ...(input.prices.cache
        ? {
            cache: {
              read: await read(input.prices.cache.read),
              write: await read(input.prices.cache.write),
              ttlSeconds: input.prices.cache.ttlSeconds,
            },
          }
        : {}),
      ...(input.prices.batch
        ? {
            batch: {
              input: await read(input.prices.batch.input),
              output: await read(input.prices.batch.output),
            },
          }
        : {}),
    })
    const volume = tokenVolume(requests.times(inputPerRequest), requests.times(outputPerRequest))
    const calculation = calculateApiCost(volume, pricing, 'USD', billing)
    const fixed = {
      policy: input.policy,
      context: input.scope,
      service: input.service,
      period: input.period,
      requests: requests.toString(),
      inputTokensPerRequest: inputPerRequest.toString(),
      outputTokensPerRequest: outputPerRequest.toString(),
      volume: { input: volume.input.toString(), output: volume.output.toString() },
      billing: input.billing,
      cacheTtlSeconds: input.prices.cache?.ttlSeconds ?? null,
      references: sources.map((row) => row.reference),
      sourceRevisions: sources.map((row) => row.metadata.sourceRevisionId),
      cost: enterpriseCostToDto(calculation.cost),
      evidence: calculation.evidence,
    }
    const fingerprint = await this.deps.hasher.sha256Hex(canonicalJson(fixed))
    for (const source of sources) {
      const current = await inspector.execute(source.reference, source.usage)
      requireEstimate(current.assessment)
      if (canonicalJson(current.metadata) !== canonicalJson(source.metadata))
        throw new PlatformError('FINGERPRINT_CHANGED')
    }
    const currentAccess = new ReadPublicEconomicAccess(this.deps.unitOfWork)
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await authorize(tx)
      for (const source of sources) {
        const current = await currentAccess.readCurrentInSnapshot(source.metadata, tx)
        requireEstimate(
          assessPublicEconomicReference(source.metadata, source.usage, {
            ...current,
            at: this.deps.clock.now(),
          }),
        )
      }
    })
    return {
      ...fixed,
      fingerprint,
      checkedAt: this.deps.clock.now(),
      metadata: sources.map((row) => row.metadata),
      limitations: [
        ...new Set(sources.flatMap((row) => row.metadata.missingScope)),
        '과금 비중과 호출별 토큰은 계획 가정입니다. 캐시 적중·모델 문맥 적합성·품질·배치 완료 시간·전체 TCA는 별도 확인이 필요합니다.',
      ],
      persisted: false as const,
      actualCallExecuted: false as const,
      syntheticDependency: true as const,
    }
  }
}
