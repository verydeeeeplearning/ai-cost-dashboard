import type { Clock } from '@/application/ports/clock'
import type { Hasher } from '@/application/ports/hasher'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterprisePeriod,
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
  type EnterprisePeriod,
} from '@/domain/enterprise/context'
import {
  assessPublicEconomicReference,
  type PublicEconomicReferenceUse,
} from '@/domain/enterprise/public-economic-reference'
import { Decimal } from '@/domain/value-objects/decimal'
import { Money } from '@/domain/value-objects/money'
import { calculatedCost, unknownCost } from '@/domain/value-objects/cost-value'
import type { EnterpriseReadPorts, EnterpriseUnitOfWork } from '../ports/enterprise-unit-of-work'
import type {
  PublicEconomicInputReader,
  PublicEconomicReferenceAccessReader,
  PublicEconomicReferenceRequest,
} from '../ports/public-economic-references'
import {
  planObservedGpuCapacity,
  type ObservedGpuCapacityInput,
} from '../mappers/observed-gpu-capacity'
import { enterpriseCostToDto } from '../mappers/alternative'
import { projectPublicGpuProfile } from '../project-public-gpu-profile'
import { InspectPublicEconomicReference } from './inspect-public-economic-reference'
import { ReadPublicEconomicAccess } from './read-public-economic-access'

export interface ObservedGpuCostInput extends Pick<
  ObservedGpuCapacityInput,
  | 'workload'
  | 'operatingPoint'
  | 'requests'
  | 'hours'
  | 'utilization'
  | 'headroomFactor'
  | 'peakWindow'
> {
  readonly scope: EnterpriseScope
  readonly service: { readonly entityId: string; readonly revisionId: string }
  readonly period: EnterprisePeriod
  readonly policy: 'observed_snapshot/1'
  readonly benchmarkReference: PublicEconomicReferenceRequest & { readonly kind: 'benchmark' }
  readonly priceReference: PublicEconomicReferenceRequest & { readonly kind: 'gpu_price' }
  readonly priceConditions: {
    readonly provider: string
    readonly channel: string
    readonly region: string
    readonly instanceType: string
    readonly pricingCondition: 'on_demand'
  }
}
/** 권한 있는 고정 자료로 계획 용량과 인스턴스 시간 비용을 계산합니다. 실제 GPU를 실행하지 않습니다. */
export class PreviewObservedGpuCost {
  constructor(
    private readonly deps: {
      unitOfWork: EnterpriseUnitOfWork
      reader: PublicEconomicInputReader
      access: PublicEconomicReferenceAccessReader
      clock: Clock
      hasher: Hasher
    },
  ) {}
  async execute(c: RequestContext, input: ObservedGpuCostInput) {
    assertEnterpriseScope(input.scope)
    assertEnterprisePeriod(input.period)
    assertEnterpriseUuid(input.service.entityId)
    assertEnterpriseUuid(input.service.revisionId)
    if (
      input.policy !== 'observed_snapshot/1' ||
      input.benchmarkReference.kind !== 'benchmark' ||
      input.priceReference.kind !== 'gpu_price'
    )
      throw new PlatformError('MALFORMED_REQUEST')
    const hours = Decimal.parse(input.hours),
      periodHours = Decimal.fromInteger(
        Date.parse(input.period.end) - Date.parse(input.period.start),
      ).dividedBy(Decimal.fromInteger(3600000))
    if (!hours.isPositive() || !hours.isInteger() || hours.compare(periodHours) > 0)
      throw new PlatformError('VALIDATION_FAILED')
    const authorize = async (tx: EnterpriseReadPorts) => {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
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
    const requireEstimate = (a: ReturnType<typeof assessPublicEconomicReference>) => {
      if (!a.canEstimate)
        throw new PlatformError(
          a.reasons.some(
            (r) =>
              r.includes('_DENIED') ||
              r.includes('_EXPIRED') ||
              r === 'SOURCE_WITHDRAWN' ||
              r === 'SOURCE_ACCESS_RESTRICTED',
          )
            ? 'EVIDENCE_ACCESS_REVOKED'
            : 'VALIDATION_REQUIRED',
        )
    }
    const read = async (
      reference: PublicEconomicReferenceRequest,
      usage: PublicEconomicReferenceUse,
    ) => {
      const inspected = await inspector.execute(reference, usage)
      requireEstimate(inspected.assessment)
      const metadata = inspected.metadata
      if (!metadata) throw new PlatformError('NOT_FOUND')
      const fixed = { ...reference, expectedNormalizedHash: metadata.normalizedHash }
      const value = await this.deps.reader.readInput(fixed)
      if (
        !value ||
        value.kind !== metadata.kind ||
        value.fixed.revisionId !== metadata.revisionId ||
        value.fixed.itemId !== metadata.itemId ||
        value.fixed.normalizedHash !== metadata.normalizedHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      return { reference: fixed, metadata, usage, value }
    }
    const common = {
      period: input.period,
      temporalPolicy: 'snapshot_reference' as const,
      use: 'internal_report' as const,
    }
    const benchmark = await read(input.benchmarkReference, {
      ...common,
      purpose: 'throughput_reference',
      expectedUnit: 'tokens_per_second_per_gpu',
      expectedCurrency: null,
      conditions: input.workload,
    })
    const price = await read(input.priceReference, {
      ...common,
      purpose: 'cost_estimate',
      expectedUnit: 'USD/instance-hour',
      expectedCurrency: 'USD',
      conditions: { ...input.priceConditions, hardwareId: input.workload.hardwareId },
    })
    if (benchmark.value.kind !== 'benchmark' || price.value.kind !== 'gpu_price')
      throw new PlatformError('INTEGRITY_VIOLATION')
    const p = price.value,
      bundle = p.sourceConfiguration.gpusPerUnit
    if (
      input.priceConditions.pricingCondition !== 'on_demand' ||
      p.sourceConfiguration.pricingCondition !== 'on_demand' ||
      price.metadata.conditions.rateBasis !== 'instance_hour' ||
      price.metadata.conditions.electricityPricing !== 'not_separately_priced' ||
      price.metadata.conditions.gpusPerUnit !== String(bundle) ||
      p.price.conditions.gpusPerUnit !== bundle ||
      p.price.dimension !== 'gpu_hour' ||
      p.price.conditions.billingPeriod !== 'hour' ||
      p.price.unitQuantity !== '1' ||
      p.price.currency !== 'USD' ||
      p.price.modelId !== input.workload.hardwareId ||
      p.price.optionId !== input.priceConditions.instanceType ||
      p.price.provider !== input.priceConditions.provider ||
      p.price.channel !== input.priceConditions.channel ||
      p.price.region !== input.priceConditions.region
    )
      throw new PlatformError('VALIDATION_REQUIRED', 'INSTANCE_HOUR_PRICE_REQUIRED')
    const capacity = planObservedGpuCapacity({
      ...input,
      benchmark: benchmark.value,
      metadata: benchmark.metadata,
      gpusPerUnit: bundle,
    })
    const count =
      capacity.provisionedGpus === null
        ? null
        : Decimal.parse(capacity.provisionedGpus).dividedBy(Decimal.fromInteger(bundle))
    if (count && !count.isInteger()) throw new PlatformError('INTEGRITY_VIOLATION')
    const profile = count?.isPositive()
      ? {
          instanceCount: count.toString(),
          billedHoursPerInstance: hours.toString(),
          gpusPerInstance: bundle,
          billingUnit: 'instance_hour' as const,
          electricityPricing: 'not_separately_priced' as const,
        }
      : null
    const calculation = profile ? projectPublicGpuProfile(profile, p.price.rate) : null
    const cost =
      capacity.provisionedGpus === null
        ? unknownCost('PEAK_WINDOW_NOT_DECLARED', ['peakWindow'])
        : calculatedCost(calculation?.subtotal ?? Money.of(Decimal.ZERO, 'USD'))
    const sources = [benchmark, price]
    const fixed = {
      policy: input.policy,
      scope: input.scope,
      service: input.service,
      period: input.period,
      capacity,
      profile,
      quantity: calculation?.quantity ?? (count?.isZero() ? '0' : null),
      unit: 'instance_hour' as const,
      cost: enterpriseCostToDto(cost),
      references: sources.map((s) => s.reference),
      price: p.price,
      priceRateBasis: 'instance_hour' as const,
    }
    const fingerprint = await this.deps.hasher.sha256Hex(canonicalJson(fixed))
    for (const source of sources) {
      const current = await inspector.execute(source.reference, source.usage)
      requireEstimate(current.assessment)
      if (canonicalJson(current.metadata) !== canonicalJson(source.metadata))
        throw new PlatformError('FINGERPRINT_CHANGED')
    }
    const access = new ReadPublicEconomicAccess(this.deps.unitOfWork)
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await authorize(tx)
      for (const source of sources) {
        const current = await access.readCurrentInSnapshot(source.metadata, tx)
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
      metadata: sources.map((s) => s.metadata),
      checkedAt: this.deps.clock.now(),
      persisted: false as const,
      actualCallExecuted: false as const,
      syntheticDependency: true as const,
      limitations: [
        ...new Set(sources.flatMap((s) => s.metadata.missingScope)),
        '가동률·여유율·선형 확장·피크 구간은 계획 가정입니다. 고객 품질·전체 응답시간·배치 적합성·공급 가용성·구축/운영 원가와 전체 TCA는 확인하지 않습니다.',
      ],
    }
  }
}
