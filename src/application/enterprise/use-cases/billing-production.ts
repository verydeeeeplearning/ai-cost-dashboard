import type { Hasher, ByteHasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import type { Clock } from '@/application/ports/clock'
import type { BillingFileParser } from '@/application/platform/ports/billing-file-parser'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  BillingDemoAdmission,
  BillingFixedReference,
  BillingMappingFields,
  BillingMappingRevision,
} from '@/domain/enterprise/billing-scope-mapping'
import type { BillingOriginalRecord } from '@/domain/enterprise/billing-scope-comparison'
import type {
  BillingProductionUnitOfWork,
  BillingProductionTransactionalPorts,
} from '../ports/billing-production-unit-of-work'
import type { BillingDemoFixtureReader } from '../ports/billing-demo-fixture-reader'
import type { EnterpriseCapabilities } from '../capabilities'
import { assertEnterpriseWriterEnabled } from '../capabilities'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { PrepareBillingImport } from '@/application/platform/use-cases/billing/prepare-billing-import'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { enterpriseRevisionHash } from '../revision-hash'
import { ReviseEnterpriseEvidence } from './revise-evidence'
import { ReviewEnterpriseSourceRights } from './review-source-rights'
import { ChangeEnterpriseEvidenceState } from './change-evidence-state'
import { RecordEnterpriseEvidence } from './record-evidence'
import { RecordEnterpriseApplicability } from './record-applicability'
import {
  pinBillingCounterfactual,
  authorizeBillingCounterfactualRuns,
} from '../billing-counterfactual'
import type { BillingCounterfactualSelection } from '@/domain/enterprise/billing-counterfactual'

export interface BillingProductionDependencies {
  readonly unitOfWork: BillingProductionUnitOfWork
  readonly fixtureReader: BillingDemoFixtureReader
  readonly parser: BillingFileParser
  readonly hasher: Hasher & ByteHasher
  readonly ids: IdGenerator
  readonly clock: Clock
  readonly capabilities: EnterpriseCapabilities
}
const fixed = (v: { id: string; payloadHash: string }): BillingFixedReference => ({
  id: v.id,
  payloadHash: v.payloadHash,
})
const equal = (a: unknown, b: unknown) => canonicalJson(a) === canonicalJson(b)
export class BillingProduction {
  constructor(private readonly deps: BillingProductionDependencies) {}
  private async actor(
    tx: BillingProductionTransactionalPorts,
    c: RequestContext,
    scope: EnterpriseScope,
  ) {
    if (scope.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'billing_scope')
    return tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'billing.manage',
      references: [
        { kind: 'organization', organizationId: scope.organizationId, dataKind: 'billing' },
      ],
    })
  }
  async authorizeReplay(
    c: RequestContext,
    scope: EnterpriseScope,
    tx: BillingProductionTransactionalPorts,
    counterfactual?: BillingCounterfactualSelection,
  ) {
    const actor = await this.actor(tx, c, scope)
    if (counterfactual)
      await authorizeBillingCounterfactualRuns(
        tx,
        scope,
        counterfactual,
        { ...c, actor },
        this.deps.hasher,
      )
    return actor
  }
  async preview(
    c: RequestContext,
    organizationId: string,
    fixtureId: string,
    transaction?: BillingProductionTransactionalPorts | null,
  ) {
    const fixture = this.deps.fixtureReader.get(fixtureId),
      scope = { organizationId, dataMode: 'demo' as const }
    const importer = new PrepareBillingImport({
      unitOfWork: this.deps.unitOfWork,
      parser: this.deps.parser,
      ids: this.deps.ids,
      hasher: this.deps.hasher,
    })
    const prepared = await importer.prepare({
      organizationId,
      provider: fixture.provider,
      fileName: `synthetic-${fixtureId}.csv`,
      bytes: fixture.bytes,
    })
    if (prepared.fileHash !== fixture.rawBytesHash) throw new PlatformError('INTEGRITY_VIOLATION')
    return this.write(transaction, async (tx) => {
      const actor = await this.actor(tx, c, scope),
        context = { ...scope, scope: 'organization' as const },
        now = this.deps.clock.now()
      // 합성 자료의 허용 정책도 실제 E02 권리 개정에 저장한다. 고객 권리를 추론하지 않는다.
      await tx.evidenceAccess.requireEvidenceWrite(actor, context)
      const detail = await importer.execute({ ...c, actor }, prepared, tx),
        existing = await tx.billingMappings.admissionForImport(scope, detail.import.id)
      if (existing) {
        await tx.evidence.requireCurrentRights(
          context,
          existing.source.id,
          ['read', 'store', 'process'],
          now,
        )
        return { ...detail, admission: existing }
      }
      if (detail.duplicate) throw new PlatformError('REVISION_CONFLICT')
      const evidenceDeps = {
        uow: this.deps.unitOfWork,
        clock: this.deps.clock,
        hasher: this.deps.hasher,
        ids: this.deps.ids,
      }
      const { source } = await new ReviseEnterpriseEvidence(evidenceDeps).execute(
        actor,
        context,
        {
          sourceId: null,
          expected: { revisionId: null, generation: 0 },
          correction: null,
          fields: {
            sourceKind: 'synthetic_fixture',
            publisher: 'AI Cost Dashboard local synthetic billing fixture',
            sourceLocation: `document:billing-demo:${fixtureId}`,
            accessMethod: 'upload',
            sourceUnit: 'USD',
            sourceSchemaVersion: 'billing-demo-csv/1',
            catalogSourceId: null,
          },
        },
        tx,
      )
      const rights = await new ReviewEnterpriseSourceRights(evidenceDeps).execute(
        actor,
        context,
        source.id,
        {
          evidenceLocation: `document:billing-demo-policy:1`,
          permissions: {
            read: 'allowed',
            store: 'allowed',
            process: 'allowed',
            internal_report: 'allowed',
            external_report: 'denied',
            redistribute: 'denied',
          },
          validFrom: now,
          validUntil: null,
          attribution: 'Server bundled synthetic demonstration. No customer observations.',
          restrictions: ['SYNTHETIC_DEMO_ONLY'],
        },
        { revisionId: null, generation: 0 },
        tx,
      )
      const state = await new ChangeEnterpriseEvidenceState(evidenceDeps).execute(
        actor,
        context,
        source.id,
        { state: 'available', reasonCode: 'DEMO_FIXTURE_REGISTERED' },
        { revisionId: null, generation: 0 },
        tx,
      )
      const { capture, evidence } = await new RecordEnterpriseEvidence(evidenceDeps).execute(
        actor,
        context,
        {
          sourceRevisionId: source.id,
          rightsRevisionId: rights.id,
          capture: {
            mode: 'stored',
            sourceLocation: source.sourceLocation,
            storageLocation: `native:${fixture.rawBytesHash}`,
            bodyStored: true,
            rawBytesHash: fixture.rawBytesHash,
            capturedAt: now,
            mimeType: 'text/csv',
            encoding: 'utf-8',
            byteLength: fixture.bytes.length,
          },
          storage: { kind: 'native' },
          fields: {
            obtainedBy: 'estimated',
            method: 'Server-fixed synthetic CSV fixture',
            population: 'No actual customer population',
            measurementBoundary: 'Synthetic billing demo only',
            originalUnit: 'USD',
            completeness: 'complete',
            missingScope: null,
            referenceRevisionId: null,
            syntheticDependency: true,
          },
        },
        fixture.bytes,
        tx,
      )
      const records = await tx.billing.listAllRecords(organizationId, detail.import.id)
      const rows = records.map((r) => ({
        recordId: r.id,
        original: {
          recordKind: 'cost',
          periodStart: r.periodStart,
          periodEnd: r.periodEnd,
          costKind: r.costKind!,
          component: r.component!,
          amount: r.amount!,
          currency: r.currency!,
          quantity: r.quantity ?? '',
          unit: r.unit ?? '',
          sourceRecordId: r.sourceRecordId,
          externalProjectId: r.externalProjectId,
          workspaceId: r.workspaceId,
          modelId: r.modelId,
          dimension: r.dimension,
          taxIncluded: r.taxIncluded,
          creditsIncluded: r.creditsIncluded,
          finalized: r.finalized,
          note: r.note,
        } satisfies BillingOriginalRecord,
      }))
      const unsigned: BillingDemoAdmission = {
        id: this.deps.ids.next(),
        entityId: detail.import.id,
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdAt: now,
        createdBy: actor.userId,
        ...scope,
        importId: detail.import.id,
        fixtureId: fixture.fixtureId,
        provider: fixture.provider,
        externalAccountId: fixture.externalAccountId,
        costKind: fixture.costKind,
        period: fixture.period,
        origin: fixture.origin,
        syntheticDependency: true,
        rawBytesHash: fixture.rawBytesHash,
        parser: {
          ...fixture.parser,
          normalizedHash: await this.deps.hasher.sha256Hex(canonicalJson(rows)),
        },
        source: fixed(source),
        capture: fixed(capture),
        rights: fixed(rights),
        evidence: fixed(evidence),
        rows,
      }
      const admission = {
        ...unsigned,
        payloadHash: await enterpriseRevisionHash(unsigned, this.deps.hasher),
      }
      await tx.billingMappings.insertAdmission(admission)
      try {
        for (const [action, revision] of [
          ['enterprise.evidence.source_created', source],
          ['enterprise.evidence.rights_reviewed', rights],
          ['enterprise.evidence.state_changed', state],
          ['enterprise.evidence.recorded', evidence],
        ] as const)
          await recordAuditEvent(
            { ...c, actor },
            {
              organizationId,
              action,
              targetId: source.entityId,
              afterRevisionId: revision.id,
              details: {
                revisionId: revision.id,
                generation: revision.revisionNo,
                dataMode: 'demo',
                reasonCode: 'DEMO_FIXTURE_REGISTERED',
              },
            },
            tx.audit,
          )
        await recordAuditEvent(
          { ...c, actor },
          {
            organizationId,
            action: 'enterprise.billing_demo_admitted',
            targetId: detail.import.id,
            afterRevisionId: admission.id,
            details: {
              revisionId: admission.id,
              dataMode: 'demo',
              sourceHash: admission.rawBytesHash,
            },
          },
          tx.audit,
        )
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      return { ...detail, admission }
    })
  }
  async save(
    c: RequestContext,
    organizationId: string,
    fields: BillingMappingFields,
    existing?: { mappingId: string; revisionId: string; generation: number },
    transaction?: BillingProductionTransactionalPorts | null,
  ) {
    const scope = { organizationId, dataMode: fields.dataMode }
    return this.write(transaction, async (tx) => {
      const actor = await this.actor(tx, c, scope)
      await tx.currentAccess.requireWriteAccess({
        actor,
        organizationId,
        action: 'billing.manage',
        references: [
          { kind: 'organization', organizationId, dataKind: 'billing' },
          ...(fields.outcomeDatasetRevisionId
            ? [{ kind: 'organization' as const, organizationId, dataKind: 'measurement' as const }]
            : []),
          ...(fields.valueRevisionIds.length
            ? [{ kind: 'organization' as const, organizationId, dataKind: 'value' as const }]
            : []),
        ],
      })
      const service = await tx.services.getRevision(scope, fields.serviceRevisionId),
        current = await tx.services.getById(scope, fields.serviceId)
      if (!service || !current) throw new PlatformError('NOT_FOUND')
      if (service.entityId !== fields.serviceId || current.currentRevisionId !== service.id)
        throw new PlatformError('REVISION_CONFLICT')
      const [ledger, boundary, definition] = await Promise.all([
        tx.costLedgers.getLedgerRevision(scope, fields.planLedgerRevisionId),
        tx.costLedgers.getBoundaryRevision(scope, fields.boundaryRevisionId),
        tx.measurements.getOutcomeDefinition(scope, fields.definitionRevisionId),
      ])
      if (!ledger || !boundary || !definition) throw new PlatformError('NOT_FOUND')
      if (
        ledger.boundaryRevisionId !== boundary.id ||
        boundary.target.type !== 'service' ||
        boundary.target.serviceId !== fields.serviceId ||
        boundary.target.serviceRevisionId !== service.id ||
        definition.serviceId !== fields.serviceId ||
        !equal(boundary.period, definition.period) ||
        boundary.period.timeZone !== 'UTC'
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      const lines = fields.selectedCostLineRevisionIds.map((id) => {
        const line = ledger.lines.find((l) => l.id === id)
        if (!line) throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        return fixed(line)
      })
      const admissions = await Promise.all(
        fields.admissionIds.map((id) => tx.billingMappings.admission(scope, id)),
      )
      if (admissions.some((a) => !a)) throw new PlatformError('NOT_FOUND')
      const first = admissions[0]!
      if (
        admissions.some(
          (a) =>
            !a ||
            a.provider !== first.provider ||
            a.externalAccountId !== first.externalAccountId ||
            a.costKind !== first.costKind ||
            a.period.timeZone !== 'UTC' ||
            Date.parse(a.period.start) < Date.parse(boundary.period.start) ||
            Date.parse(a.period.end) > Date.parse(boundary.period.end),
        )
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      if (new Set(fields.rowRules.map((r) => r.sourceRecordId)).size !== fields.rowRules.length)
        throw new PlatformError('VALIDATION_FAILED')
      const now = this.deps.clock.now(),
        applicability: BillingFixedReference[] = []
      for (const a of admissions) {
        if (!a) throw new PlatformError('INTEGRITY_VIOLATION')
        await tx.evidence.requireCurrentRights(
          { ...scope, scope: 'organization' },
          a.source.id,
          ['read', 'process', 'internal_report'],
          now,
        )
        const app = await new RecordEnterpriseApplicability({
          uow: this.deps.unitOfWork,
          clock: this.deps.clock,
          hasher: this.deps.hasher,
          ids: this.deps.ids,
        }).execute(
          actor,
          { ...scope, scope: 'organization' },
          {
            evidenceContext: { ...scope, scope: 'organization' },
            evidenceRevisionId: a.evidence.id,
            target: {
              type: 'business_service',
              entityId: fields.serviceId,
              revisionId: service.id,
            },
            status: 'exact',
            reviewedAs: 'general_reference',
            differences: ['SYNTHETIC_DEMO_ONLY'],
            reason: 'Server-fixed synthetic billing scope registration',
          },
          tx,
        )
        applicability.push(fixed(app))
      }
      const outcome = fields.outcomeDatasetRevisionId
        ? await tx.measurements.getDatasetRevision(scope, fields.outcomeDatasetRevisionId)
        : null
      if (
        fields.outcomeDatasetRevisionId &&
        (!outcome ||
          outcome.serviceId !== fields.serviceId ||
          outcome.definitionRevisionId !== definition.id ||
          !equal(outcome.period, boundary.period))
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      const values: BillingFixedReference[] = []
      for (const id of fields.valueRevisionIds) {
        const v = await tx.observations.getRevision(scope, 'value_claim', id)
        if (
          !v ||
          v.recordKind !== 'value_claim' ||
          v.serviceId !== fields.serviceId ||
          v.currency !== boundary.reportingCurrency ||
          v.recognitionBasis !==
            (boundary.recognitionBasis === 'nominal_cash' ? 'cash' : 'period_cost') ||
          !equal(v.period, boundary.period)
        )
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        for (const evidenceId of v.evidenceRevisionIds)
          await tx.observationReferences.require(
            scope,
            fields.serviceId,
            'value_evidence',
            evidenceId,
            c,
            'process',
          )
        values.push(fixed(v))
      }
      const economic = fields.economicEvaluationRevisionId
        ? await tx.observations.getRevision(
            scope,
            'economic_evaluation',
            fields.economicEvaluationRevisionId,
          )
        : null
      if (
        fields.economicEvaluationRevisionId &&
        (!economic ||
          economic.recordKind !== 'economic_evaluation' ||
          economic.serviceId !== fields.serviceId ||
          economic.document.manifest.costLedgerRevisionId !== ledger.id ||
          economic.document.manifest.boundaryRevisionId !== boundary.id ||
          economic.document.manifest.definitionRevisionId !== definition.id ||
          economic.document.manifest.outcomeDatasetRevisionId !== outcome?.id ||
          !equal(economic.document.manifest.valueRevisions, values))
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      const expected = {
        revisionId: existing?.revisionId ?? null,
        generation: existing?.generation ?? 0,
      }
      const unsigned: BillingMappingRevision = {
        id: this.deps.ids.next(),
        entityId: existing?.mappingId ?? this.deps.ids.next(),
        revisionNo: expected.generation + 1,
        parentRevisionId: expected.revisionId,
        schemaVersion: fields.counterfactual ? 2 : 1,
        payloadHash: '0'.repeat(64),
        createdAt: now,
        createdBy: actor.userId,
        ...scope,
        serviceId: fields.serviceId,
        service: fixed(service),
        ledger: fixed(ledger),
        boundary: fixed(boundary),
        definition: fixed(definition),
        costLines: lines,
        admissions: admissions.map((a) => fixed(a!)),
        applicability,
        provider: first.provider,
        externalAccountId: first.externalAccountId,
        costKind: first.costKind,
        period: boundary.period,
        currency: boundary.reportingCurrency,
        recognitionBasis: boundary.recognitionBasis,
        components: fields.components,
        rowRules: fields.rowRules,
        outcome: outcome ? fixed(outcome) : null,
        values,
        economicEvaluation: economic ? fixed(economic) : null,
        syntheticDependency: true,
      }
      const revision = {
        ...unsigned,
        ...(fields.counterfactual
          ? {
              counterfactual: await pinBillingCounterfactual(
                tx,
                unsigned,
                fields.counterfactual,
                {
                  ...c,
                  actor,
                },
                this.deps.hasher,
              ),
            }
          : {}),
      }
      const hashed = {
        ...revision,
        payloadHash: await enterpriseRevisionHash(revision, this.deps.hasher),
      }
      if (!(await tx.billingMappings.save(hashed, expected)))
        throw new PlatformError('REVISION_CONFLICT')
      try {
        await recordAuditEvent(
          { ...c, actor },
          {
            organizationId,
            action: 'enterprise.billing_scope_mapping_revised',
            targetId: revision.entityId,
            beforeRevisionId: expected.revisionId,
            afterRevisionId: revision.id,
            details: {
              serviceId: fields.serviceId,
              revisionId: revision.id,
              generation: revision.revisionNo,
              dataMode: 'demo',
            },
          },
          tx.audit,
        )
      } catch {
        throw new PlatformError('INTEGRITY_VIOLATION')
      }
      return {
        mappingId: revision.entityId,
        revision: hashed,
        generation: revision.revisionNo,
        sourceMode: 'synthetic' as const,
      }
    })
  }
  async read(c: RequestContext, scope: EnterpriseScope, mappingId: string, revisionId?: string) {
    const request = {
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read' as const,
      references: [
        {
          kind: 'organization' as const,
          organizationId: scope.organizationId,
          dataKind: 'billing' as const,
        },
      ],
    }
    const result = await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(request)
      const current = await tx.billingMappings.current(scope, mappingId),
        revision = revisionId
          ? await tx.billingMappings.revision(scope, revisionId)
          : current?.revision
      if (!current || !revision || revision.entityId !== mappingId)
        throw new PlatformError('NOT_FOUND')
      await tx.billingMappings.validateCurrentSources(revision, 'read', c)
      return {
        mappingId,
        revision,
        generation: current.generation,
        sourceMode: 'synthetic' as const,
      }
    })
    await this.deps.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(request)
      await tx.billingMappings.validateCurrentSources(result.revision, 'read', c)
    })
    return result
  }
  private write<T>(
    tx: BillingProductionTransactionalPorts | null | undefined,
    work: (tx: BillingProductionTransactionalPorts) => Promise<T>,
  ) {
    return tx ? work(tx) : this.deps.unitOfWork.run(work)
  }
}
