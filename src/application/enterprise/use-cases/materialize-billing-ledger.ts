import { resolveBillingEconomicEvent } from '@/application/tca/fixed-economic-events'
import type { RequestContext } from '@/application/platform/request-context'
import type { BillingProductionDependencies } from './billing-production'
import type { BillingProductionTransactionalPorts } from '../ports/billing-production-unit-of-work'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  BillingLedgerBinding,
  BillingLedgerMaterialization,
} from '@/domain/enterprise/billing-ledger-materialization'
import {
  billingSourceLineKey,
  projectBillingLedgerLine,
} from '@/domain/enterprise/billing-ledger-materialization'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLedgerRevision } from '@/domain/tca/cost-ledger'
import { compareBillingRecords } from '@/domain/enterprise/billing-scope-comparison'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseRevisionHash } from '../revision-hash'
import { assertEnterpriseWriterEnabled } from '../capabilities'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
export interface BillingLedgerMaterializeInput {
  readonly dataMode: 'demo'
  readonly mappingRevisionId: string
  readonly mappingHash: string
  readonly admissions: readonly { readonly id: string; readonly payloadHash: string }[]
  readonly join: 'cost_only' | 'cost_outcome_value'
  readonly expectedFingerprint: string
  readonly ledgerId: string | null
  readonly expectedRevisionId: string | null
  readonly expectedGeneration: number
}
export interface BillingLedgerMaterializationView extends EnterpriseScope {
  readonly ledgerId: string
  readonly generation: number
  readonly boundary: CostBoundaryRevision
  readonly revision: CostLedgerRevision
  readonly materialization: BillingLedgerMaterialization
}
/** 확정 청구의 원천은 서버에서 읽는다. 새 원장을 만들며 계획 원장은 보존한다. */
export class MaterializeBillingLedger {
  constructor(private readonly d: BillingProductionDependencies) {}
  async authorize(
    c: RequestContext,
    scope: EnterpriseScope,
    input: BillingLedgerMaterializeInput,
    tx: BillingProductionTransactionalPorts,
  ) {
    if (scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    assertEnterpriseWriterEnabled(this.d.capabilities, 'billing_scope')
    assertEnterpriseWriterEnabled(this.d.capabilities, 'tca')
    const actor = await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'billing.manage',
      references: [
        { kind: 'organization', organizationId: scope.organizationId, dataKind: 'billing' },
      ],
    })
    await tx.currentAccess.requireWriteAccess({
      actor,
      organizationId: scope.organizationId,
      action: 'enterprise.write',
      references: [],
    })
    const mapping = await tx.billingMappings.revision(scope, input.mappingRevisionId)
    if (!mapping) throw new PlatformError('NOT_FOUND')
    if (
      mapping.payloadHash !== input.mappingHash ||
      canonicalJson(mapping.admissions) !== canonicalJson(input.admissions)
    )
      throw new PlatformError('REVISION_CONFLICT')
    await tx.billingMappings.validateCurrentSources(mapping, 'process', c)
    return { actor, mapping }
  }
  async execute(
    c: RequestContext,
    organizationId: string,
    mappingId: string,
    input: BillingLedgerMaterializeInput,
    transaction?: BillingProductionTransactionalPorts | null,
  ): Promise<BillingLedgerMaterializationView> {
    const scope = { organizationId, dataMode: input.dataMode }
    const work = async (tx: BillingProductionTransactionalPorts) => {
      const { actor, mapping } = await this.authorize(c, scope, input, tx)
      if (mapping.entityId !== mappingId) throw new PlatformError('NOT_FOUND')
      const current = await tx.billingMappings.current(scope, mappingId)
      if (current?.revision.id !== mapping.id) throw new PlatformError('REVISION_CONFLICT')
      const selection = {
        ...scope,
        serviceId: mapping.serviceId,
        period: mapping.period,
        provider: mapping.provider,
        externalAccountId: mapping.externalAccountId,
        costKind: mapping.costKind,
        mappingRevisionId: mapping.id,
        join: input.join,
      }
      await tx.currentAccess.requireReadAccess({
        actor,
        organizationId,
        action: 'enterprise.read',
        references: tx.billingScope.requiredReadReferences(selection),
      })
      const snapshot = await tx.billingScope.read(selection, c)
      if (!snapshot) throw new PlatformError('NOT_FOUND')
      const fingerprint = await this.d.hasher.sha256Hex(canonicalJson({ selection, snapshot }))
      if (fingerprint !== input.expectedFingerprint) throw new PlatformError('REVISION_CONFLICT')
      const comparison = compareBillingRecords(
        snapshot.plan,
        snapshot.records,
        mapping.costKind,
        snapshot.coverageComplete,
      )
      if (comparison.status !== 'calculated')
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH', comparison.reasonCode)
      // 청구서는 지급일을 증명하지 않는다. 지급 현금 기준은 별도 자료로 저장해야 한다.
      if (mapping.recognitionBasis !== 'period_cost')
        throw new PlatformError('VALIDATION_FAILED', 'BILLING_PAYMENT_PROOF_REQUIRED')
      const plan = await tx.costLedgers.getLedgerRevision(scope, mapping.ledger.id),
        planBoundary = await tx.costLedgers.getBoundaryRevision(scope, mapping.boundary.id)
      if (!plan || !planBoundary) throw new PlatformError('INTEGRITY_VIOLATION')
      const categories = mapping.costLines.map((ref) => plan.lines.find((l) => l.id === ref.id)!)
      const representative = categories[0]
      if (
        !representative ||
        categories.some(
          (l) =>
            !l ||
            l.categoryId !== representative.categoryId ||
            l.legacyComponent !== representative.legacyComponent ||
            l.ownerRole !== representative.ownerRole,
        )
      )
        throw new PlatformError('VALIDATION_FAILED', 'BILLING_CATEGORY_MAPPING_REQUIRED')
      const admissions = await Promise.all(
        mapping.admissions.map((ref) => tx.billingMappings.admission(scope, ref.id)),
      )
      if (admissions.some((a) => !a)) throw new PlatformError('INTEGRITY_VIOLATION')
      const fixedAdmissions = admissions.map((a) => a!),
        now = this.d.clock.now(),
        materializationId = this.d.ids.next(),
        ledgerId = input.ledgerId ?? this.d.ids.next()
      const previous = input.expectedRevisionId
        ? await tx.costLedgers.getLedgerRevision(scope, input.expectedRevisionId)
        : null
      if (input.ledgerId !== null) {
        const identity = await tx.costLedgers.getLedger(scope, input.ledgerId),
          old = previous
            ? await tx.billingLedgerMaterializations.getByLedgerRevision(scope, previous.id)
            : null
        if (
          !identity ||
          !previous ||
          previous.entityId !== input.ledgerId ||
          identity.currentRevisionId !== input.expectedRevisionId ||
          identity.generation !== input.expectedGeneration
        )
          throw new PlatformError('REVISION_CONFLICT')
        if (!old || old.binding.mapping.entityId !== mappingId)
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      }
      const processingRights = []
      for (const a of fixedAdmissions) {
        const rights = await tx.evidence.requireCurrentRights(
          { ...scope, scope: 'organization' },
          a.source.id,
          ['read', 'process', 'internal_report'],
          now,
        )
        processingRights.push({ admissionId: a.id, id: rights.id, payloadHash: rights.payloadHash })
      }
      const rows = snapshot.records.filter((r) =>
        mapping.components.includes(r.original.component as never),
      )
      if (
        !rows.length ||
        rows.some((r) => !r.mapping || !fixedAdmissions.some((a) => a.importId === r.importId)) ||
        canonicalJson([...snapshot.headImportIds].sort()) !==
          canonicalJson(fixedAdmissions.map((a) => a.importId).sort())
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      const binding: BillingLedgerBinding = {
        mapping,
        admissions: fixedAdmissions,
        processingRights,
        dataFingerprint: fingerprint,
        join: input.join,
        headImportIds: snapshot.headImportIds,
        categoryId: representative.categoryId,
        legacyComponent: representative.legacyComponent,
        ownerRole: representative.ownerRole,
        rows: await Promise.all(
          rows.map(async (r) => {
            const event = await resolveBillingEconomicEvent(
              {
                scope,
                serviceId: mapping.serviceId,
                provider: mapping.provider,
                externalAccountId: mapping.externalAccountId,
                period: {
                  start: `${r.original.periodStart}T00:00:00.000Z`,
                  end: `${r.original.periodEnd}T00:00:00.000Z`,
                  timeZone: 'UTC',
                },
                component: r.original.component as 'charge' | 'tax' | 'credit' | 'refund',
                mappedEconomicEventId: r.mapping!.economicEventId,
                planLines: categories,
              },
              this.d.hasher,
            )
            return {
              recordId: r.recordId,
              importId: r.importId,
              sourceHash: r.sourceHash,
              parserVersion: r.parserVersion,
              original: r.original,
              mappedEconomicEventId: r.mapping!.economicEventId,
              economicEventId: event.economicEventId,
              economicEventIdentity: event.identity,
            }
          }),
        ),
      }
      const bindingHash = await this.d.hasher.sha256Hex(canonicalJson(binding))
      const metadata = (prior?: { id: string; entityId: string; revisionNo: number } | null) => ({
        ...scope,
        id: this.d.ids.next(),
        entityId: prior?.entityId ?? this.d.ids.next(),
        revisionNo: (prior?.revisionNo ?? 0) + 1,
        parentRevisionId: prior?.id ?? null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: now,
        createdBy: actor.userId,
      })
      const priorBoundary = previous
        ? await tx.costLedgers.getBoundaryRevision(scope, previous.boundaryRevisionId)
        : null
      const unsignedBoundary: CostBoundaryRevision = {
        ...planBoundary,
        ...metadata(priorBoundary),
        expectedInputs: binding.rows.map((r) => ({
          key: billingSourceLineKey(r.recordId),
          categoryId: binding.categoryId,
          required: true,
        })),
      }
      const boundary = {
        ...unsignedBoundary,
        payloadHash: await enterpriseRevisionHash(unsignedBoundary, this.d.hasher),
      }
      const lines = await Promise.all(
        binding.rows.map(async (_, i) => {
          const unsigned = projectBillingLedgerLine(
            binding,
            i,
            materializationId,
            bindingHash,
            metadata(),
            boundary.id,
          )
          return { ...unsigned, payloadHash: await enterpriseRevisionHash(unsigned, this.d.hasher) }
        }),
      )
      const unsignedLedger: CostLedgerRevision = {
        ...metadata(previous),
        entityId: ledgerId,
        boundaryRevisionId: boundary.id,
        lines,
      }
      const revision = {
        ...unsignedLedger,
        payloadHash: await enterpriseRevisionHash(unsignedLedger, this.d.hasher),
      }
      const unsignedProof: BillingLedgerMaterialization = {
        format: 'ai-cost-dashboard/billing-ledger-materialization',
        version: 2,
        ...scope,
        id: materializationId,
        createdAt: now,
        createdBy: actor.userId,
        payloadHash: '0'.repeat(64),
        ledgerId,
        ledgerRevisionId: revision.id,
        boundaryRevisionId: boundary.id,
        generation: revision.revisionNo,
        bindingHash,
        binding,
        lines: lines.map((l, i) => ({
          recordId: binding.rows[i]!.recordId,
          costLineRevisionId: l.id,
          payloadHash: l.payloadHash,
        })),
      }
      const proofDocument = Object.fromEntries(
        Object.entries(unsignedProof).filter(([k]) => k !== 'payloadHash'),
      )
      const materialization = {
        ...unsignedProof,
        payloadHash: await this.d.hasher.sha256Hex(canonicalJson(proofDocument)),
      }
      if (input.ledgerId === null)
        await tx.costLedgers.insertLedger({
          ...scope,
          id: ledgerId,
          currentRevisionId: null,
          generation: 0,
          createdAt: now,
          updatedAt: now,
          createdBy: actor.userId,
        })
      await tx.costLedgers.insertBoundaryRevision(boundary)
      await tx.billingLedgerMaterializations.insert(materialization)
      for (const line of lines) await tx.costLedgers.insertCostLineRevision(line)
      if (
        !(await tx.costLedgers.saveLedgerRevision(scope, {
          revision,
          expectedRevisionId: input.expectedRevisionId,
          expectedGeneration: input.expectedGeneration,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      await tx.billingLedgerMaterializations.verifyLedger(revision)
      try {
        await recordAuditEvent(
          { ...c, actor },
          {
            organizationId,
            action: 'enterprise.cost_ledger_revised',
            targetId: ledgerId,
            beforeRevisionId: input.expectedRevisionId,
            afterRevisionId: revision.id,
            details: {
              revisionId: revision.id,
              generation: revision.revisionNo,
              dataMode: 'demo',
              boundaryRevisionId: boundary.id,
              lineCount: lines.length,
            },
          },
          tx.audit,
        )
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      return {
        ...scope,
        ledgerId,
        generation: revision.revisionNo,
        boundary,
        revision,
        materialization,
      }
    }
    return transaction ? work(transaction) : this.d.unitOfWork.run(work)
  }
  async read(
    c: RequestContext,
    scope: EnterpriseScope,
    revisionId: string,
  ): Promise<BillingLedgerMaterializationView> {
    const read = async () =>
      this.d.unitOfWork.readSnapshot(async (tx) => {
        await tx.currentAccess.requireReadAccess({
          actor: c.actor,
          organizationId: scope.organizationId,
          action: 'enterprise.read',
          references: [
            { kind: 'organization', organizationId: scope.organizationId, dataKind: 'billing' },
          ],
        })
        const v = await tx.billingLedgerMaterializations.getByLedgerRevision(scope, revisionId)
        if (!v) throw new PlatformError('NOT_FOUND')
        await tx.billingMappings.validateCurrentSources(v.binding.mapping, 'read', c)
        const revision = await tx.costLedgers.getLedgerRevision(scope, revisionId),
          boundary = await tx.costLedgers.getBoundaryRevision(scope, v.boundaryRevisionId)
        if (!revision || !boundary) throw new PlatformError('INTEGRITY_VIOLATION')
        return {
          ...scope,
          ledgerId: v.ledgerId,
          generation: v.generation,
          boundary,
          revision,
          materialization: v,
        }
      })
    const result = await read()
    await read()
    return result
  }
}
