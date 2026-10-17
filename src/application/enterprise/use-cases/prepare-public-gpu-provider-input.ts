import type { RequestContext } from '@/application/platform/request-context'
import { PlatformError } from '@/application/platform/platform-errors'
import type { ProviderOfferings } from '@/application/providers/provider-offerings'
import { RecordEnterpriseApplicability } from './record-applicability'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type { PrepareSyntheticCloudGpuProfile } from './prepare-synthetic-cloud-gpu-profile'
import type { PublicGpuFromProfileInput } from '../dtos/public-gpu-profile'
import { evidenceOrganizationContext } from '../evidence-access'
import { projectPublicGpuProfile } from '../project-public-gpu-profile'

/** 고정한 회사 청구 설정과 공식 인스턴스 가격을 정상 공급업체 계산 입력으로 고정합니다. */
export class PreparePublicGpuProviderInput {
  constructor(
    private readonly deps: {
      profiles: PrepareSyntheticCloudGpuProfile
      providers: ProviderOfferings
      evidence: EnterpriseEvidenceCommandDependencies
      price: (
        itemId: string,
      ) => { sku: string; region: string; gpuModel: string; unitPrice: string } | null
    },
  ) {}
  async prepare(
    c: RequestContext,
    input: PublicGpuFromProfileInput,
    tx: ObservationTransactionalPorts,
  ) {
    if (!tx.providerOfferings) throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const ports = { ...tx, providerOfferings: tx.providerOfferings }
    const fixed = await this.deps.profiles.prepare(c, input, tx),
      profile = fixed.body.profile
    const row = this.deps.price(profile.reference.itemId)
    if (!row) throw new PlatformError('INTEGRITY_VIOLATION')
    const scope = { organizationId: input.organizationId, dataMode: input.dataMode },
      logicalCommandId = `public-gpu:${fixed.evidence.id}`
    const created = await this.deps.providers.create(
      c,
      {
        scope,
        logicalCommandId,
        fields: {
          providerKey: 'aws',
          providerName: 'Amazon Web Services',
          region: row.region,
          sku: row.sku,
          gpuModel: row.gpuModel,
          supportScope: 'unknown',
          supportDetails: '지원·세금·외부 저장장치·네트워크·고객 계약은 미확인입니다.',
          provenance: { sourceKind: 'official_price', syntheticDependency: true },
        },
      },
      ports,
    )
    const applicable = await new RecordEnterpriseApplicability({
      ...this.deps.evidence,
      clock: { now: () => c.now.toISOString() },
    }).execute(
      c.actor,
      evidenceOrganizationContext(scope),
      {
        evidenceContext: { scope: 'public' },
        evidenceRevisionId: fixed.body.referenceEvidence.ref.revisionId,
        target: {
          type: 'provider_offering',
          entityId: created.offering.id,
          revisionId: created.revision.id,
        },
        status: 'approximate',
        reviewedAs: 'general_reference',
        differences: [
          '정확 SKU·Tokyo·Linux·Shared·Used·OnDemand 공개 가격의 명시 참고이며 실제 고객 견적·재고·처리 용량은 미확인입니다.',
        ],
        reason: '고정 합성 회사의 인스턴스 청구 설정과 공개 가격을 연결합니다.',
      },
      tx,
    )
    const price = await this.deps.providers.recordPrice(
      c,
      {
        scope,
        logicalCommandId,
        offeringId: created.offering.id,
        offeringRevisionId: created.revision.id,
        previousPriceRevisionId: null,
        fields: {
          priceBasis: 'public_reference',
          catalogId: null,
          unitPrice: { amount: row.unitPrice, currency: 'USD', unit: 'instance_hour' },
          period: profile.period,
          evidence: {
            context: { scope: 'public' },
            evidenceRevisionId: fixed.body.referenceEvidence.ref.revisionId,
            applicabilityRevisionId: applicable.id,
          },
        },
      },
      ports,
    )
    const projected = projectPublicGpuProfile(profile, row.unitPrice)
    const frozen = await this.deps.providers.freeze(
      c,
      {
        scope,
        logicalCommandId,
        offeringId: created.offering.id,
        offeringRevisionId: created.revision.id,
        priceRevisionId: price.id,
        publicAssessmentRevisionId: null,
        technicalMeasurementRevisionId: null,
        quantity: projected.quantity,
        purpose: 'calculation_input',
      },
      ports,
    )
    return { fixed, offering: created, price, input: frozen.input }
  }
}
