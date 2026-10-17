import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionAnalysisPublicInputs } from '@/application/enterprise/ports/decision-analysis-public-inputs'
import type { EnterpriseUnitOfWork } from '@/application/enterprise/ports/enterprise-unit-of-work'
import { ReadPublicEconomicAccess } from '@/application/enterprise/use-cases/read-public-economic-access'
import { InspectPublicEconomicReference } from '@/application/enterprise/use-cases/inspect-public-economic-reference'
import { PlatformError } from '@/application/platform/platform-errors'
import { assertEnterpriseScope } from '@/domain/enterprise/context'
import { Decimal } from '@/domain/value-objects/decimal'
import type {
  PublicEconomicInputReader,
  PublicEconomicCalculationInput,
} from '@/application/enterprise/ports/public-economic-references'
import { publishedPublicEconomicAttribution } from './published-public-economic-registry'
import { assertPlainDecisionApiPrice } from '@/application/enterprise/plain-decision-api-price'

/** 저장 결과 열람에서는 처리 허락만 별도 경계입니다. 기간·출처·read·보고 권리 제한은 유지합니다. */
function permitted(
  assessment: Awaited<ReturnType<InspectPublicEconomicReference['execute']>>['assessment'],
  purpose: 'read' | 'process' | 'internal_report',
) {
  return purpose === 'process'
    ? assessment.canEstimate
    : assessment.reasons.every((reason) =>
        ['RIGHTS_PROCESS_DENIED', 'RIGHTS_PROCESS_UNCONFIRMED'].includes(reason),
      )
}

/** 현재 권리는 같은 읽기 범위에서 재검사하고 불변 지문에는 현재 권리 개정을 넣지 않습니다. */
export class PublishedDecisionAnalysisPublicInputs implements DecisionAnalysisPublicInputs {
  constructor(private readonly unitOfWork: EnterpriseUnitOfWork) {}
  async read(...[context, selection, tx]: Parameters<DecisionAnalysisPublicInputs['read']>) {
    assertEnterpriseScope(selection.scope)
    if (
      selection.temporalPolicy !== 'snapshot_reference' ||
      !['read', 'process', 'internal_report'].includes(selection.purpose) ||
      selection.priceIds.length > 200 ||
      (selection.fxId !== null && selection.priceIds.includes(selection.fxId)) ||
      new Set(selection.priceIds).size !== selection.priceIds.length
    )
      throw new PlatformError('MALFORMED_REQUEST')
    await tx.currentAccess.requireReadAccess({
      actor: context.actor,
      organizationId: selection.scope.organizationId,
      action: 'enterprise.read',
    })
    const reader: PublicEconomicInputReader | undefined = tx.publicEconomicInputs
    if (!reader) throw new PlatformError('EVIDENCE_UNAVAILABLE')
    const accessReader = new ReadPublicEconomicAccess(this.unitOfWork)
    const access = {
      readCurrent: (metadata: Parameters<typeof accessReader.readCurrent>[0]) =>
        accessReader.readCurrentInSnapshot(metadata, tx),
    }
    const inspector = new InspectPublicEconomicReference({
      reader,
      access,
      clock: { now: () => context.now.toISOString() },
    })
    const pins = []
    const prices = []
    let fx = null
    for (const id of [
      ...selection.priceIds,
      ...(selection.fxId === null ? [] : [selection.fxId]),
    ].toSorted()) {
      const kind = id === selection.fxId ? ('exchange_rate' as const) : ('api_price' as const)
      const split = id.indexOf(':')
      if (split < 1) throw new PlatformError('MALFORMED_REQUEST')
      const request = { kind, revisionId: id.slice(0, split), itemId: id.slice(split + 1) }
      const metadata = await reader.readFixed(request)
      if (!metadata) throw new PlatformError('EVIDENCE_UNAVAILABLE')
      const usage = {
        purpose:
          kind === 'api_price' ? ('cost_estimate' as const) : ('exchange_reference' as const),
        period: selection.period,
        expectedUnit: kind === 'api_price' ? 'USD/1M tokens' : 'KRW/USD',
        expectedCurrency: kind === 'api_price' ? 'USD' : 'KRW',
        conditions: {},
        temporalPolicy: selection.temporalPolicy,
        use: 'internal_report' as const,
      }
      const inspected = await inspector.execute(
        { ...request, expectedNormalizedHash: metadata.normalizedHash },
        usage,
      )
      if (!permitted(inspected.assessment, selection.purpose)) throw new PlatformError('FORBIDDEN')
      const value: PublicEconomicCalculationInput | null = await reader.readInput({
        ...request,
        expectedNormalizedHash: metadata.normalizedHash,
      })
      if (!value || value.kind !== kind || value.fixed.normalizedHash !== metadata.normalizedHash)
        throw new PlatformError('INTEGRITY_VIOLATION')
      pins.push({ id, metadata, input: value })
      if (value.kind === 'api_price') {
        assertPlainDecisionApiPrice(value.price)
        prices.push({ id, price: value.price })
      } else if (value.kind === 'exchange_rate') {
        const reference = value.reference
        fx = {
          revisionId: id,
          scope: 'public' as const,
          organizationId: null,
          contentHash: reference.contentHash,
          createdAt: metadata.timestamps.retrievedAt!,
          from: reference.from,
          to: reference.to,
          rate: Decimal.parse(reference.quoteAmount)
            .dividedBy(Decimal.parse(reference.baseUnits))
            .toString(),
          asOf: reference.asOf,
          provider: 'ECB' as const,
        }
      } else throw new PlatformError('INTEGRITY_VIOLATION')
    }
    for (const pin of pins) {
      const inspected = await inspector.execute(
        {
          kind: pin.metadata.kind,
          revisionId: pin.metadata.revisionId,
          itemId: pin.metadata.itemId,
          expectedNormalizedHash: pin.metadata.normalizedHash,
        },
        {
          purpose: pin.metadata.kind === 'api_price' ? 'cost_estimate' : 'exchange_reference',
          period: selection.period,
          expectedUnit: pin.metadata.unit!,
          expectedCurrency: pin.metadata.currency,
          conditions: {},
          temporalPolicy: selection.temporalPolicy,
          use: 'internal_report',
        },
      )
      if (!permitted(inspected.assessment, selection.purpose)) throw new PlatformError('FORBIDDEN')
      if (canonicalJson(inspected.metadata) !== canonicalJson(pin.metadata))
        throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const sources = [
      ...new Map(
        pins.map((pin) => [
          pin.metadata.sourceRevisionId,
          publishedPublicEconomicAttribution(pin.metadata),
        ]),
      ).values(),
    ]
    const snapshotHash = createHash('sha256')
      .update(
        canonicalJson({
          policy: 'published-public-economic-inputs/1',
          period: selection.period,
          temporalPolicy: selection.temporalPolicy,
          pins,
          sources,
          fxRoundingPolicy: 'decimal12_half_even',
        }),
      )
      .digest('hex')
    return { prices, fx, snapshotHash, sources }
  }
}
