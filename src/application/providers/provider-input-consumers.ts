import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import type { RequestContext } from '@/application/platform/request-context'
import { assertEnterpriseWriterEnabled } from '@/application/enterprise/capabilities'
import { enterpriseRevisionHash } from '@/application/enterprise/revision-hash'
import {
  Observations,
  type ObservationDependencies,
} from '@/application/enterprise/use-cases/observations'
import type {
  ObservationReadPorts,
  ObservationTransactionalPorts,
} from '@/application/enterprise/ports/observation-unit-of-work'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { evaluateCostLedger, type CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { assertCostLineRevision, type CostLineRevision } from '@/domain/tca/cost-line'
import { Money } from '@/domain/value-objects/money'
import { Decimal } from '@/domain/value-objects/decimal'
import { calculatedCost } from '@/domain/value-objects/cost-value'
import {
  providerCommercialCost,
  providerInputTags,
  providerInputPeriodMatches,
  type ProviderInputRef,
} from '@/domain/providers/provider-input-consumption'
import { readProviderInput } from './provider-input-access'

export interface ProviderCostSelection {
  readonly scope: EnterpriseScope
  readonly providerInput: ProviderInputRef
  readonly boundaryRevisionId: string
  readonly sourceLineKey: string
  readonly categoryId: 'compute' | 'model_api'
  readonly cashDate: string | null
}
/** 가격 부분합을 새 원장·상품 가정으로 소비하며 과거 실행·승인·계약은 변경하지 않습니다. */
export class ProviderInputConsumers {
  constructor(private readonly d: ObservationDependencies) {}
  private request(c: RequestContext, s: EnterpriseScope) {
    return { actor: c.actor, organizationId: s.organizationId, action: 'enterprise.read' as const }
  }
  private enabled(s: EnterpriseScope) {
    assertEnterpriseWriterEnabled(this.d.capabilities, 'provider_offerings')
    if (s.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
  }
  private async prepare(
    c: RequestContext,
    selection: ProviderCostSelection,
    tx: ObservationReadPorts,
  ) {
    const actor = await tx.currentAccess.requireReadAccess(this.request(c, selection.scope))
    const fixed = await readProviderInput(
      tx,
      selection.scope,
      selection.providerInput,
      'process',
      c.now.toISOString(),
    )
    await tx.currentAccess.requireReadAccess({
      ...this.request(c, selection.scope),
      references: fixed.references,
    })
    const boundary = await tx.costLedgers.getBoundaryRevision(
      selection.scope,
      selection.boundaryRevisionId,
    )
    if (!boundary) throw new PlatformError('NOT_FOUND')
    const category = boundary.categoryScope.find((v) => v.categoryId === selection.categoryId)
    if (
      fixed.input.purpose !== 'calculation_input' ||
      !providerInputPeriodMatches(boundary.period, fixed.price.period) ||
      category?.status !== 'included' ||
      !boundary.expectedInputs.some(
        (v) => v.categoryId === selection.categoryId && v.key === selection.sourceLineKey,
      )
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    let fx: CostLineRevision['fx'] = null
    if (boundary.reportingCurrency !== fixed.input.priceSubtotal.currency) {
      if (!boundary.fxPolicyRevisionId || !tx.costLedgers.readFxReference)
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      const rate = await tx.costLedgers.readFxReference(
        selection.scope,
        boundary.fxPolicyRevisionId,
      )
      if (
        !rate ||
        rate.scope !== 'public' ||
        rate.from !== fixed.input.priceSubtotal.currency ||
        rate.to !== boundary.reportingCurrency ||
        Date.parse(rate.createdAt) > Date.parse(boundary.createdAt)
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      fx = {
        revisionId: rate.revisionId,
        fromCurrency: rate.from,
        toCurrency: rate.to,
        rate: rate.rate,
      }
    } else if (boundary.fxPolicyRevisionId !== null)
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    const revision = {
      ...selection.scope,
      id: this.d.ids.next(),
      entityId: this.d.ids.next(),
      revisionNo: 1,
      parentRevisionId: null,
      schemaVersion: 1,
      createdAt: c.now.toISOString(),
      createdBy: actor.userId,
      payloadHash: '0'.repeat(64),
    }
    const line: CostLineRevision = {
      ...revision,
      boundaryRevisionId: boundary.id,
      economicEventId: fixed.input.entityId,
      sourceLineKey: selection.sourceLineKey,
      categoryId: selection.categoryId,
      legacyComponent: 'compute',
      tags: providerInputTags(selection.providerInput),
      origin: 'manual_assumption',
      provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
      evidenceLevel: 'assumed',
      chargeType: 'charge',
      originalAmount: calculatedCost(
        Money.of(
          Decimal.parse(fixed.input.priceSubtotal.amount),
          fixed.input.priceSubtotal.currency,
        ),
      ),
      fx,
      quantity: { value: fixed.input.quantity, unit: fixed.input.unit },
      rate: Money.of(Decimal.parse(fixed.price.unitPrice.amount), fixed.price.unitPrice.currency),
      rateUnitQuantity: '1',
      servicePeriod: fixed.price.period,
      cashDate: selection.cashDate,
      recognitionPolicy: 'as_reported',
      recurrence: 'metered',
      inclusion: 'separate',
      includedInLineId: null,
      scope: { kind: 'unallocated' },
      ownerRole: category.ownerRole,
      taxRecoverable: null,
      evidence: [],
      assumptions: [
        'PROVIDER_PRICE_SUBTOTAL_ONLY',
        'DECLARED_QUANTITY_NOT_OBSERVED',
        'SUPPORT_AND_OTHER_COSTS_SEPARATE',
      ],
    }
    assertCostLineRevision(line)
    const fixedLine = { ...line, payloadHash: await enterpriseRevisionHash(line, this.d.hasher) }
    const ledger: CostLedgerRevision = {
      ...revision,
      id: this.d.ids.next(),
      entityId: this.d.ids.next(),
      boundaryRevisionId: boundary.id,
      lines: [fixedLine],
    }
    const fixedLedger = {
      ...ledger,
      payloadHash: await enterpriseRevisionHash(ledger, this.d.hasher),
    }
    const fingerprint = await this.d.hasher.sha256Hex(
      canonicalJson({
        selection: {
          scope: selection.scope,
          providerInput: selection.providerInput,
          boundaryRevisionId: selection.boundaryRevisionId,
          sourceLineKey: selection.sourceLineKey,
          categoryId: selection.categoryId,
          cashDate: selection.cashDate,
        },
        boundaryHash: boundary.payloadHash,
        inputManifestHash: fixed.input.inputManifestHash,
      }),
    )
    return {
      boundary,
      line: fixedLine,
      revision: fixedLedger,
      references: fixed.references,
      fingerprint,
      total: evaluateCostLedger(boundary, fixedLedger),
      fixed,
    }
  }
  async preview(c: RequestContext, input: ProviderCostSelection) {
    const fixed = await this.d.unitOfWork.readSnapshot((tx) => this.prepare(c, input, tx))
    await this.d.unitOfWork.readSnapshot(async (tx) => {
      const fresh = await this.prepare(c, input, tx)
      if (fresh.fingerprint !== fixed.fingerprint) throw new PlatformError('STALE_REVISION')
    })
    return {
      boundary: fixed.boundary,
      line: fixed.line,
      total: fixed.total,
      providerInput: fixed.fixed.input,
      offering: fixed.fixed.offering,
      price: fixed.fixed.price,
      previewFingerprint: fixed.fingerprint,
      syntheticDependency: true as const,
      priceScope: 'provider_price_subtotal' as const,
    }
  }
  async previewInSnapshot(
    c: RequestContext,
    input: ProviderCostSelection,
    tx: ObservationReadPorts,
  ) {
    const fixed = await this.prepare(c, input, tx)
    return {
      boundary: fixed.boundary,
      line: fixed.line,
      total: fixed.total,
      providerInput: fixed.fixed.input,
      offering: fixed.fixed.offering,
      price: fixed.fixed.price,
      previewFingerprint: fixed.fingerprint,
      syntheticDependency: true as const,
      priceScope: 'provider_price_subtotal' as const,
    }
  }
  async authorizeReplay(
    c: RequestContext,
    input: ProviderCostSelection,
    tx: ObservationTransactionalPorts,
  ) {
    this.enabled(input.scope)
    assertEnterpriseWriterEnabled(this.d.capabilities, 'tca')
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
    })
    const fixed = await this.prepare(c, input, tx)
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.scope.organizationId,
      action: 'enterprise.write',
      references: fixed.references,
    })
  }
  async save(
    c: RequestContext,
    input: ProviderCostSelection & { readonly previewFingerprint: string },
    tx: ObservationTransactionalPorts,
  ) {
    await this.authorizeReplay(c, input, tx)
    const fixed = await this.prepare(c, input, tx)
    if (fixed.fingerprint !== input.previewFingerprint) throw new PlatformError('STALE_REVISION')
    const revision = fixed.revision
    await tx.costLedgers.insertLedger({
      ...input.scope,
      id: revision.entityId,
      currentRevisionId: null,
      generation: 0,
      createdAt: revision.createdAt,
      updatedAt: revision.createdAt,
      createdBy: revision.createdBy,
    })
    await tx.costLedgers.insertCostLineRevision(fixed.line)
    if (
      !(await tx.costLedgers.saveLedgerRevision(input.scope, {
        revision,
        expectedRevisionId: null,
        expectedGeneration: 0,
      }))
    )
      throw new PlatformError('REVISION_CONFLICT')
    try {
      await recordAuditEvent(
        c,
        {
          organizationId: input.scope.organizationId,
          action: 'enterprise.cost_ledger_revised',
          targetId: revision.entityId,
          beforeRevisionId: null,
          afterRevisionId: revision.id,
          details: {
            revisionId: revision.id,
            generation: 1,
            dataMode: input.scope.dataMode,
            boundaryRevisionId: fixed.boundary.id,
            lineCount: 1,
          },
        },
        tx.audit,
      )
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    return {
      ...input.scope,
      ledgerId: revision.entityId,
      generation: 1,
      boundary: fixed.boundary,
      revision,
      total: fixed.total,
      providerInput: fixed.fixed.input,
      previewFingerprint: fixed.fingerprint,
      priceScope: 'provider_price_subtotal' as const,
      syntheticDependency: true as const,
    }
  }
  async authorizeCommercial(
    c: RequestContext,
    scope: EnterpriseScope,
    ref: ProviderInputRef,
    tx: ObservationTransactionalPorts,
  ) {
    this.enabled(scope)
    assertEnterpriseWriterEnabled(this.d.capabilities, 'revenue')
    const fixed = await readProviderInput(tx, scope, ref, 'process', c.now.toISOString())
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write',
      references: [
        ...fixed.references,
        { kind: 'organization', organizationId: scope.organizationId, dataKind: 'billing' },
      ],
    })
    return fixed
  }
  async adoptCommercial(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly providerInput: ProviderInputRef
      readonly entityId: string
      readonly expectedRevisionId: string
      readonly expectedGeneration: number
    },
    tx: ObservationTransactionalPorts,
  ) {
    const fixed = await this.authorizeCommercial(c, input.scope, input.providerInput, tx)
    const current = await tx.observations.current(input.scope, 'commercial_plan', input.entityId)
    if (!current || current.revision.recordKind !== 'commercial_plan')
      throw new PlatformError('NOT_FOUND')
    if (
      current.generation !== input.expectedGeneration ||
      current.revision.id !== input.expectedRevisionId
    )
      throw new PlatformError('REVISION_CONFLICT')
    let fields
    try {
      fields = providerCommercialCost(
        current.revision.fields,
        fixed.input,
        fixed.price,
        fixed.offering,
      )
    } catch {
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    }
    return new Observations(this.d).revise(
      c,
      {
        scope: input.scope,
        entityId: input.entityId,
        expectedRevisionId: input.expectedRevisionId,
        expectedGeneration: input.expectedGeneration,
        fields: {
          recordKind: 'commercial_plan',
          serviceId: current.revision.serviceId,
          segmentRevisionId: current.revision.segmentRevisionId,
          definitionRevisionId: current.revision.definitionRevisionId,
          fields,
          syntheticDependency: true,
        },
      },
      tx,
    )
  }
}
