import { ManageDecisionWorkSignals } from './manage-decision-work-signals'
import { readProviderInput } from '@/application/providers/provider-input-access'
import { providerCommercialCost } from '@/domain/providers/provider-input-consumption'
import { summarizeRevenue } from '@/domain/enterprise/revenue-dataset'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { Hasher } from '@/application/ports/hasher'
import type { IdGenerator } from '@/application/ports/id-generator'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import {
  assertEnterpriseScope,
  assertEnterpriseUuid,
  type EnterpriseScope,
} from '@/domain/enterprise/context'
import {
  assertMeasurementImport,
  type MeasurementImport,
  type MeasurementDatasetRevision,
} from '@/domain/enterprise/measurement-dataset'
import { summarizeOutcomeMeasurements } from '@/domain/enterprise/measurement'
import { decideEnterpriseSourceUse } from '@/domain/enterprise/source-rights'
import {
  assertObservationRevision,
  type ObservationKind,
  type ObservationRevision,
} from '@/domain/enterprise/observation-record'
import { reviewValueClaim } from '@/domain/enterprise/realized-value'
import {
  evaluateReviewCondition,
  transitionReviewSignal,
} from '@/domain/enterprise/review-condition'
import { evaluateCommercialPlan } from '@/domain/enterprise/product-unit-economics'
import type { ObservationFields, ObservationViewDto } from '../dtos/observations'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
  ObservationReadPorts,
} from '../ports/observation-unit-of-work'
import type { ObservationAuditRecorder, ObservationAuditEvent } from '../observation-audit'
import type { MeasurementParser } from '../ports/measurement-parser'
import type { RevenueParser } from '../ports/revenue-parser'
import type { RevenueImport } from '../ports/revenue-import-repository'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import { enterpriseRevisionHash } from '../revision-hash'
import type { PlatformAction } from '@/domain/platform/access/required-permission'
import type { EnterpriseDataReference } from '../access'
import { requireTcaEvidenceAccess } from '@/application/tca/evidence-access'
export interface ObservationDependencies {
  readonly unitOfWork: EnterpriseObservationUnitOfWork
  readonly hasher: Hasher
  readonly ids: IdGenerator
  readonly capabilities: EnterpriseCapabilities
  readonly measurementParser: MeasurementParser
  readonly revenueParser: RevenueParser
  readonly recordObservationAudit: ObservationAuditRecorder
}
export type MeasurementPreviewFields = Omit<
  MeasurementImport,
  | keyof EnterpriseScope
  | 'id'
  | 'sourceHash'
  | 'capture'
  | 'rights'
  | 'state'
  | 'generation'
  | 'validationHash'
  | 'createdAt'
  | 'createdBy'
  | 'records'
  | 'errors'
>
export type RevenuePreviewFields = Omit<
  RevenueImport,
  | keyof EnterpriseScope
  | 'id'
  | 'sourceHash'
  | 'state'
  | 'generation'
  | 'validationHash'
  | 'createdAt'
  | 'createdBy'
  | 'records'
  | 'errors'
>
export function measurementValidationPayload(v: MeasurementImport) {
  return {
    sourceHash: v.sourceHash,
    mappingRevisionId: v.mappingRevisionId,
    definitionRevisionId: v.definitionRevisionId,
    measurementKind: v.measurementKind,
    period: v.period,
    populationId: v.populationId,
    unit: v.unit,
    cohort: v.cohort,
    datumBasis: v.datumBasis,
    provenance: v.provenance,
    completeness: v.completeness,
    records: v.records,
    errors: v.errors,
    ...(v.workloadResultMetadata !== undefined
      ? { workloadResultMetadata: v.workloadResultMetadata }
      : {}),
  }
}
const ref = (
  scope: EnterpriseScope,
  dataKind: 'measurement' | 'value' | 'billing',
): EnterpriseDataReference => ({
  kind: 'organization',
  organizationId: scope.organizationId,
  dataKind,
})
export class Observations {
  constructor(readonly dependencies: ObservationDependencies) {}
  private write<T>(
    tx: ObservationTransactionalPorts | null | undefined,
    work: (tx: ObservationTransactionalPorts) => Promise<T>,
  ): Promise<T> {
    return tx ? work(tx) : this.dependencies.unitOfWork.writeSnapshot(work)
  }
  private async actor(
    tx: ObservationTransactionalPorts,
    c: RequestContext,
    scope: EnterpriseScope,
    action: PlatformAction,
    refs: readonly EnterpriseDataReference[] = [],
  ) {
    assertEnterpriseScope(scope)
    return tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action,
      references: refs,
    })
  }
  private async service(tx: ObservationReadPorts, scope: EnterpriseScope, id: string) {
    assertEnterpriseUuid(id)
    if (!(await tx.services.getById(scope, id))) throw new PlatformError('NOT_FOUND')
  }
  private async audit(
    tx: ObservationTransactionalPorts,
    c: RequestContext,
    event: ObservationAuditEvent,
  ) {
    try {
      await this.dependencies.recordObservationAudit(tx, c, event)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
  }
  async previewMeasurement(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly fields: MeasurementPreviewFields
      readonly sourceText: string
      readonly sourceLocation: string
    },
    transaction?: ObservationTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'measurements')
    return this.write(transaction, async (tx) => {
      const actor = await this.actor(tx, c, input.scope, 'measurement.import', [
        ref(input.scope, 'measurement'),
      ])
      await this.service(tx, input.scope, input.fields.serviceId)
      const bytes = new TextEncoder().encode(input.sourceText),
        id = this.dependencies.ids.next(),
        sourceHash = await this.dependencies.hasher.sha256Hex(input.sourceText)
      const parsed = this.dependencies.measurementParser.parse(
        bytes,
        input.fields.measurementKind,
        input.fields.parserVersion,
      )
      const rights = await tx.observationRights.current(input.scope, input.fields.sourceRevisionId)
      const record: MeasurementImport = {
        ...input.fields,
        ...input.scope,
        id,
        sourceHash,
        rights,
        capture: {
          mode: 'stored',
          sourceLocation: input.sourceLocation,
          storageLocation: `measurement-import:${id}`,
          bodyStored: true,
          rawBytesHash: sourceHash,
          capturedAt: c.now.toISOString(),
          mimeType:
            input.fields.parserVersion === 'enterprise-measurement-csv/1'
              ? 'text/csv'
              : 'application/json',
          encoding: 'utf-8',
          byteLength: bytes.byteLength,
        },
        state: 'preview',
        generation: 0,
        validationHash: null,
        createdBy: actor.userId,
        createdAt: c.now.toISOString(),
        records: parsed.records,
        errors: parsed.errors,
      }
      const definition = await tx.measurements.getOutcomeDefinition(
        input.scope,
        record.definitionRevisionId,
      )
      if (!definition) throw new PlatformError('NOT_FOUND')
      assertMeasurementImport(record, definition)
      const receipt = await tx.measurements.previewImport(record, bytes)
      if (receipt.created)
        await this.audit(
          tx,
          { ...c, actor },
          {
            organizationId: input.scope.organizationId,
            action: 'measurement.previewed',
            targetId: receipt.importId,
            revisionId: null,
            previousRevisionId: null,
            generation: 0,
            recordKind: record.measurementKind,
            sourceHash,
          },
        )
      const saved = await tx.measurements.getImport(input.scope, receipt.importId)
      if (!saved) throw new PlatformError('INTEGRITY_VIOLATION')
      return {
        import: saved,
        outcomeConfirmed: saved.state === 'confirmed',
        syntheticDependency: saved.provenance.syntheticDependency,
      }
    })
  }
  async validateMeasurement(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly importId: string
      readonly expectedGeneration: number
      readonly mappingRevisionId: string
    },
    transaction?: ObservationTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'measurements')
    return this.write(transaction, async (tx) => {
      const actor = await this.actor(tx, c, input.scope, 'measurement.confirm', [
        ref(input.scope, 'measurement'),
      ])
      const record = await tx.measurements.getImport(input.scope, input.importId)
      if (!record) throw new PlatformError('NOT_FOUND')
      const validationHash = await this.dependencies.hasher.sha256Hex(
        canonicalJson(measurementValidationPayload(record)),
      )
      if (
        !(await tx.measurements.validateImport(input.scope, {
          importId: input.importId,
          expectedGeneration: input.expectedGeneration,
          mappingRevisionId: input.mappingRevisionId,
          validationHash,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      await this.audit(
        tx,
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'measurement.validated',
          targetId: record.id,
          revisionId: null,
          previousRevisionId: null,
          generation: input.expectedGeneration + 1,
          recordKind: record.measurementKind,
          sourceHash: record.sourceHash,
        },
      )
      return { importId: record.id, generation: input.expectedGeneration + 1, validationHash }
    })
  }
  async rejectMeasurement(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly importId: string
      readonly expectedGeneration: number
    },
    transaction?: ObservationTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'measurements')
    return this.write(transaction, async (tx) => {
      const actor = await this.actor(tx, c, input.scope, 'measurement.manage', [
        ref(input.scope, 'measurement'),
      ])
      const record = await tx.measurements.getImport(input.scope, input.importId)
      if (!record) throw new PlatformError('NOT_FOUND')
      if (
        !(await tx.measurements.rejectImport(input.scope, {
          importId: input.importId,
          expectedGeneration: input.expectedGeneration,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      await this.audit(
        tx,
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'measurement.rejected',
          targetId: record.id,
          revisionId: null,
          previousRevisionId: null,
          generation: input.expectedGeneration + 1,
          recordKind: record.measurementKind,
          sourceHash: record.sourceHash,
        },
      )
      return { importId: record.id, state: 'rejected' as const }
    })
  }
  async confirmMeasurement(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly importId: string
      readonly datasetId?: string
      readonly expectedImportGeneration: number
      readonly validationHash: string
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
    transaction?: ObservationTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'measurements')
    return this.write(transaction, async (tx) => {
      const replacing = input.expectedRevisionId !== null
      const actor = await this.actor(
        tx,
        c,
        input.scope,
        replacing ? 'measurement.replace' : 'measurement.confirm',
        [ref(input.scope, 'measurement')],
      )
      const record = await tx.measurements.getImport(input.scope, input.importId)
      if (!record) throw new PlatformError('NOT_FOUND')
      if (replacing && !input.datasetId) throw new PlatformError('MALFORMED_REQUEST')
      const revision: MeasurementDatasetRevision = {
        ...input.scope,
        id: this.dependencies.ids.next(),
        entityId: input.datasetId ?? this.dependencies.ids.next(),
        revisionNo: input.expectedGeneration + 1,
        parentRevisionId: input.expectedRevisionId,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdBy: actor.userId,
        createdAt: c.now.toISOString(),
        serviceId: record.serviceId,
        definitionRevisionId: record.definitionRevisionId,
        sourceImportId: record.id,
        sourceHash: record.sourceHash,
        mappingRevisionId: record.mappingRevisionId,
        measurementKind: record.measurementKind,
        period: record.period,
        populationId: record.populationId,
        unit: record.unit,
        cohort: record.cohort,
        datumBasis: record.datumBasis,
        provenance: record.provenance,
        supersedesRevisionId: input.expectedRevisionId,
        completeness: record.completeness,
        records: record.records,
        ...(record.workloadResultMetadata !== undefined
          ? { workloadResultMetadata: record.workloadResultMetadata }
          : {}),
      }
      const fixed = {
        ...revision,
        payloadHash: await enterpriseRevisionHash(revision, this.dependencies.hasher),
      }
      const currentRights = await tx.observationRights.current(input.scope, record.sourceRevisionId)
      const confirmation = {
        revision: fixed,
        expectedImportGeneration: input.expectedImportGeneration,
        validationHash: input.validationHash,
        expectedRevisionId: input.expectedRevisionId,
        expectedGeneration: input.expectedGeneration,
        currentRights,
      }
      if (
        !(await (replacing
          ? tx.measurements.replaceDataset(input.scope, confirmation)
          : tx.measurements.confirmImport(input.scope, confirmation)))
      )
        throw new PlatformError('REVISION_CONFLICT')
      await this.audit(
        tx,
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: replacing ? 'measurement.replaced' : 'measurement.confirmed',
          targetId: fixed.entityId,
          revisionId: fixed.id,
          previousRevisionId: input.expectedRevisionId,
          generation: fixed.revisionNo,
          recordKind: fixed.measurementKind,
          sourceHash: fixed.sourceHash,
        },
      )
      return {
        revision: fixed,
        generation: fixed.revisionNo,
        syntheticDependency: fixed.provenance.syntheticDependency,
      }
    })
  }
  async revise(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly fields: ObservationFields
      readonly entityId?: string
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
    transaction?: ObservationTransactionalPorts | null,
  ): Promise<ObservationViewDto> {
    if (
      ['revenue_dataset', 'economic_evaluation', 'execution_observation'].includes(
        input.fields.recordKind,
      )
    )
      throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
    assertEnterpriseWriterEnabled(
      this.dependencies.capabilities,
      input.fields.recordKind === 'value_claim'
        ? 'values'
        : input.fields.recordKind === 'commercial_plan' ||
            input.fields.recordKind === 'customer_segment'
          ? 'revenue'
          : 'measurements',
    )
    return this.write(transaction, async (tx) => {
      const fields = input.fields
      const actor = await this.actor(
        tx,
        c,
        input.scope,
        fields.recordKind === 'value_claim' ? 'value.write' : 'enterprise.write',
      )
      await this.service(tx, input.scope, fields.serviceId)
      const previous = input.entityId
        ? await tx.observations.current(input.scope, fields.recordKind, input.entityId)
        : null
      if (input.expectedGeneration !== 0 && !previous) throw new PlatformError('NOT_FOUND')
      if (previous && previous.revision.serviceId !== fields.serviceId)
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      if (
        previous?.revision.id !== input.expectedRevisionId &&
        !(previous === null && input.expectedRevisionId === null)
      )
        throw new PlatformError('REVISION_CONFLICT')
      if (fields.recordKind === 'value_claim') {
        if (!previous && fields.duplicateResolution !== 'unresolved')
          await this.actor(tx, c, input.scope, 'value.review', [ref(input.scope, 'value')])
        if (!previous && fields.state !== 'draft')
          throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
        if (previous?.revision.recordKind === 'value_claim') {
          const p = previous.revision
          if (
            fields.state === 'finance_confirmed' &&
            Object.keys(fields).some(
              (key) =>
                !['state', 'evidenceRevisionIds', 'duplicateResolution'].includes(key) &&
                canonicalJson(fields[key as keyof typeof fields]) !==
                  canonicalJson(p[key as keyof typeof p]),
            )
          )
            throw new PlatformError('VALIDATION_FAILED')
          if (fields.state !== p.state || fields.duplicateResolution !== p.duplicateResolution) {
            await this.actor(tx, c, input.scope, 'value.review', [ref(input.scope, 'value')])
            if (fields.state !== p.state)
              reviewValueClaim(p, fields.state, fields.evidenceRevisionIds)
          }
        }
        for (const id of fields.evidenceRevisionIds)
          await tx.observationReferences.require(
            input.scope,
            fields.serviceId,
            'value_evidence',
            id,
            c,
          )
      }
      if (fields.recordKind === 'review_condition')
        await tx.observationReferences.require(
          input.scope,
          fields.serviceId,
          'target_revision',
          fields.targetRevisionId,
          c,
        )
      if (fields.recordKind === 'review_signal') {
        const condition = await tx.observations.getRevision(
          input.scope,
          'review_condition',
          fields.conditionRevisionId,
        )
        if (
          !condition ||
          condition.recordKind !== 'review_condition' ||
          condition.serviceId !== fields.serviceId ||
          condition.targetRevisionId !== fields.targetRevisionId
        )
          throw new PlatformError('NOT_FOUND')
        if (previous?.revision.recordKind === 'review_signal')
          transitionReviewSignal(previous.revision.state, fields.state)
        else {
          if (fields.state !== 'open') throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
          const repeated = await tx.observations.findSignal(
            input.scope,
            fields.conditionRevisionId,
            fields.targetRevisionId,
            fields.causeKey,
          )
          if (repeated) return this.view(repeated.revision)
        }
        if (fields.newEvaluationRunId === fields.targetRevisionId)
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
        if (fields.newEvaluationRunId !== null)
          await tx.observationReferences.require(
            input.scope,
            fields.serviceId,
            'evaluation_run',
            fields.newEvaluationRunId,
            c,
          )
      }
      if (fields.recordKind === 'commercial_plan') {
        if (fields.fields.providerInput) {
          const fixed = await readProviderInput(
            tx,
            input.scope,
            fields.fields.providerInput,
            'process',
            c.now.toISOString(),
          )
          await tx.currentAccess.requireReadAccess({
            actor: c.actor,
            organizationId: input.scope.organizationId,
            action: 'enterprise.read',
            references: fixed.references,
          })
          if (
            canonicalJson(
              providerCommercialCost(fields.fields, fixed.input, fixed.price, fixed.offering),
            ) !== canonicalJson(fields.fields)
          )
            throw new PlatformError('VALIDATION_FAILED')
        }
        const def = await tx.measurements.getOutcomeDefinition(
            input.scope,
            fields.definitionRevisionId,
          ),
          segment = await tx.observations.getRevision(
            input.scope,
            'customer_segment',
            fields.segmentRevisionId,
          )
        if (
          !def ||
          def.serviceId !== fields.serviceId ||
          !segment ||
          segment.serviceId !== fields.serviceId
        )
          throw new PlatformError('NOT_FOUND')
        if (
          def.period.start !== fields.fields.period.start ||
          def.period.end !== fields.fields.period.end ||
          def.period.timeZone !== fields.fields.period.timeZone
        )
          throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
      }
      const revision = {
        ...fields,
        ...('syntheticDependency' in fields
          ? { syntheticDependency: fields.syntheticDependency || input.scope.dataMode === 'demo' }
          : {}),
        ...input.scope,
        id: this.dependencies.ids.next(),
        entityId: input.entityId ?? this.dependencies.ids.next(),
        revisionNo: input.expectedGeneration + 1,
        parentRevisionId: input.expectedRevisionId,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdBy: actor.userId,
        createdAt: c.now.toISOString(),
      } as ObservationRevision
      assertObservationRevision(revision)
      const fixed = {
        ...revision,
        payloadHash: await enterpriseRevisionHash(revision, this.dependencies.hasher),
      }
      if (
        !(await tx.observations.save(fixed, {
          revisionId: input.expectedRevisionId,
          generation: input.expectedGeneration,
        }))
      )
        throw new PlatformError('REVISION_CONFLICT')
      await this.audit(
        tx,
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: 'observation.revised',
          targetId: fixed.entityId,
          revisionId: fixed.id,
          previousRevisionId: fixed.parentRevisionId,
          generation: fixed.revisionNo,
          recordKind: fixed.recordKind,
          sourceHash: null,
        },
      )
      if (fixed.recordKind === 'review_signal')
        await new ManageDecisionWorkSignals(this.dependencies).capture(
          { ...c, actor },
          input.scope,
          fixed.id,
          tx,
        )
      return this.view(fixed)
    })
  }
  private view(revision: ObservationRevision): ObservationViewDto {
    return {
      recordKind: revision.recordKind,
      revision,
      generation: revision.revisionNo,
      sourceMode:
        revision.dataMode === 'demo' ||
        ('syntheticDependency' in revision && revision.syntheticDependency) ||
        (revision.recordKind === 'economic_evaluation' && revision.document.syntheticDependency)
          ? 'synthetic'
          : 'customer_input',
    }
  }
  async read(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly recordKind: ObservationKind
      readonly entityId?: string
      readonly revisionId?: string
    },
  ) {
    if (input.recordKind === 'execution_observation')
      throw new PlatformError('INVALID_CHANGE_SET_TRANSITION')
    return this.readCurrent(
      c,
      input.scope,
      input.recordKind === 'value_claim' ? 'value.read' : 'enterprise.read',
      input.recordKind === 'value_claim'
        ? [ref(input.scope, 'value')]
        : input.recordKind === 'economic_evaluation'
          ? [
              ref(input.scope, 'value'),
              ref(input.scope, 'measurement'),
              ref(input.scope, 'billing'),
            ]
          : input.recordKind === 'revenue_dataset'
            ? [ref(input.scope, 'billing')]
            : [],
      async (tx) => {
        const revision = input.revisionId
          ? await tx.observations.getRevision(input.scope, input.recordKind, input.revisionId)
          : input.entityId
            ? (await tx.observations.current(input.scope, input.recordKind, input.entityId))
                ?.revision
            : null
        if (!revision || (input.entityId && revision.entityId !== input.entityId))
          throw new PlatformError('NOT_FOUND')
        if (revision.recordKind === 'commercial_plan' && revision.fields.providerInput) {
          const fixed = await readProviderInput(
            tx,
            input.scope,
            revision.fields.providerInput,
            'read',
            c.now.toISOString(),
          )
          await tx.currentAccess.requireReadAccess({
            actor: c.actor,
            organizationId: input.scope.organizationId,
            action: 'enterprise.read',
            references: fixed.references,
          })
        }
        if (revision.recordKind === 'value_claim')
          for (const id of revision.evidenceRevisionIds)
            await tx.observationReferences.require(
              input.scope,
              revision.serviceId,
              'value_evidence',
              id,
              c,
              'read',
            )
        if (revision.recordKind === 'economic_evaluation') {
          const manifest = revision.document.manifest
          const ledger = await tx.costLedgers.getLedgerRevision(
            input.scope,
            manifest.costLedgerRevisionId,
          )
          const boundary = await tx.costLedgers.getBoundaryRevision(
            input.scope,
            manifest.boundaryRevisionId,
          )
          const dataset = await tx.measurements.getDatasetRevision(
            input.scope,
            manifest.outcomeDatasetRevisionId,
          )
          const source = dataset
            ? await tx.measurements.getImport(input.scope, dataset.sourceImportId)
            : null
          if (!ledger || !boundary || !source) throw new PlatformError('INTEGRITY_VIOLATION')
          await this.readableSource(tx, c, input.scope, source.sourceRevisionId)
          await requireTcaEvidenceAccess(tx, c, boundary, ledger.lines, 'read')
          for (const pin of manifest.valueRevisions) {
            const value = await tx.observations.getRevision(input.scope, 'value_claim', pin.id)
            if (!value || value.recordKind !== 'value_claim')
              throw new PlatformError('INTEGRITY_VIOLATION')
            for (const id of value.evidenceRevisionIds)
              await tx.observationReferences.require(
                input.scope,
                value.serviceId,
                'value_evidence',
                id,
                c,
                'read',
              )
          }
        }
        if (revision.recordKind === 'revenue_dataset') {
          const source = await tx.observations.getRevenueImport(
            input.scope,
            revision.sourceImportId,
          )
          if (!source) throw new PlatformError('INTEGRITY_VIOLATION')
          await this.readableSource(tx, c, input.scope, source.sourceRevisionId)
        }
        return {
          ...this.view(revision),
          ...(revision.recordKind === 'review_condition'
            ? {
                judgement: evaluateReviewCondition(revision.condition, {
                  ...((await tx.observationReferences.reviewData?.(
                    c,
                    input.scope,
                    revision.serviceId,
                    revision.targetRevisionId,
                    revision.condition,
                  )) ?? {}),
                  now: c.now.toISOString(),
                }),
              }
            : {}),
        }
      },
    )
  }
  private async readableSource(
    tx: ObservationReadPorts,
    c: RequestContext,
    scope: EnterpriseScope,
    sourceRevisionId: string,
  ) {
    const rights = await tx.observationRights.current(scope, sourceRevisionId, 'read')
    if (!decideEnterpriseSourceUse(rights, 'read', c.now.toISOString()).allowed)
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
  }
  async readRevenueImport(c: RequestContext, scope: EnterpriseScope, id: string) {
    return this.readCurrent(c, scope, 'enterprise.read', [ref(scope, 'billing')], async (tx) => {
      const source = await tx.observations.getRevenueImport(scope, id)
      if (!source) throw new PlatformError('NOT_FOUND')
      await this.readableSource(tx, c, scope, source.sourceRevisionId)
      return source
    })
  }
  async readMeasurement(
    c: RequestContext,
    scope: EnterpriseScope,
    id: string,
    kind: 'import' | 'dataset' | 'dataset_current',
  ) {
    return this.readCurrent(
      c,
      scope,
      'measurement.read',
      [ref(scope, 'measurement')],
      async (tx) => {
        if (kind === 'import') {
          const value = await tx.measurements.getImport(scope, id)
          if (!value) throw new PlatformError('NOT_FOUND')
          await this.readableSource(tx, c, scope, value.sourceRevisionId)
          return {
            import: value,
            outcomeConfirmed: value.state === 'confirmed',
            syntheticDependency: value.provenance.syntheticDependency,
          }
        }
        const revision =
          kind === 'dataset_current'
            ? await tx.measurements.currentDataset(scope, id)
            : await tx.measurements.getDatasetRevision(scope, id)
        if (!revision) throw new PlatformError('NOT_FOUND')
        const source = await tx.measurements.getImport(scope, revision.sourceImportId)
        if (!source) throw new PlatformError('INTEGRITY_VIOLATION')
        await this.readableSource(tx, c, scope, source.sourceRevisionId)
        const definition = await tx.measurements.getOutcomeDefinition(
          scope,
          revision.definitionRevisionId,
        )
        if (!definition) throw new PlatformError('INTEGRITY_VIOLATION')
        return {
          revision,
          outcome: summarizeOutcomeMeasurements(revision, definition),
          syntheticDependency: revision.provenance.syntheticDependency,
        }
      },
    )
  }
  async readCurrent<T>(
    c: RequestContext,
    scope: EnterpriseScope,
    action: PlatformAction,
    refs: readonly EnterpriseDataReference[],
    work: (tx: ObservationReadPorts) => Promise<T>,
    verifyCurrent?: (tx: ObservationReadPorts) => Promise<void>,
  ): Promise<T> {
    assertEnterpriseScope(scope)
    const request = {
      actor: c.actor,
      organizationId: scope.organizationId,
      action,
      references: refs,
    }
    const used = new Map<string, EnterpriseDataReference>(
      refs.map((reference) => [canonicalJson(reference), reference]),
    )
    const value = await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess(request)
      const tracked: ObservationReadPorts = {
        ...tx,
        currentAccess: {
          requireReadAccess: async (access) => {
            for (const reference of access.references ?? [])
              used.set(canonicalJson(reference), reference)
            return tx.currentAccess.requireReadAccess(access)
          },
        },
      }
      const result = await work(tracked)
      for (const reference of tx.observationReferences.requiredReadReferences?.() ?? [])
        used.set(canonicalJson(reference), reference)
      return result
    })
    await this.dependencies.unitOfWork.readSnapshot(async (tx) => {
      await tx.currentAccess.requireReadAccess({ ...request, references: [...used.values()] })
      await verifyCurrent?.(tx)
    })
    return value
  }
  private async commercialSources(
    c: RequestContext,
    scope: EnterpriseScope,
    revisionId: string,
    revenueRevisionId: string | undefined,
    tx: ObservationReadPorts,
  ) {
    const plan = await tx.observations.getRevision(scope, 'commercial_plan', revisionId)
    if (!plan || plan.recordKind !== 'commercial_plan') throw new PlatformError('NOT_FOUND')
    if (plan.fields.providerInput) {
      const fixed = await readProviderInput(
        tx,
        scope,
        plan.fields.providerInput,
        'process',
        c.now.toISOString(),
      )
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: scope.organizationId,
        action: 'enterprise.read',
        references: fixed.references,
      })
    }
    if (!revenueRevisionId) return { plan, dataset: null }
    const dataset = await tx.observations.getRevision(scope, 'revenue_dataset', revenueRevisionId)
    if (!dataset || dataset.recordKind !== 'revenue_dataset') throw new PlatformError('NOT_FOUND')
    const revenueSource = await tx.observations.getRevenueImport(scope, dataset.sourceImportId)
    if (!revenueSource) throw new PlatformError('INTEGRITY_VIOLATION')
    const rights = await tx.observationRights.current(
      scope,
      revenueSource.sourceRevisionId,
      'process',
    )
    if (
      !(['read', 'process', 'internal_report'] as const).every(
        (use) => decideEnterpriseSourceUse(rights, use, c.now.toISOString()).allowed,
      )
    )
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    return { plan, dataset }
  }
  async commercialPreviewInSnapshot(
    c: RequestContext,
    scope: EnterpriseScope,
    revisionId: string,
    revenueRevisionId: string | undefined,
    recognitionPolicy: 'cash_received' | 'service_period',
    tx: ObservationReadPorts,
  ) {
    const { plan, dataset } = await this.commercialSources(
      c,
      scope,
      revisionId,
      revenueRevisionId,
      tx,
    )
    const result = evaluateCommercialPlan(plan.fields)
    if (!dataset)
      return {
        planRevisionId: plan.id,
        result,
        syntheticDependency: plan.syntheticDependency,
        revenue: { status: 'unknown' as const, reasonCode: 'REVENUE_MISSING' },
      }
    const revenue =
      dataset.serviceId !== plan.serviceId ||
      dataset.definitionRevisionId !== plan.definitionRevisionId ||
      dataset.segmentRevisionId !== plan.segmentRevisionId
        ? { status: 'unknown' as const, reasonCode: 'REVENUE_DEFINITION_MISMATCH' }
        : summarizeRevenue(dataset, {
            period: plan.fields.period,
            currency: plan.fields.currency,
            unit: plan.fields.unit,
            recognitionPolicy,
          })
    return {
      planRevisionId: plan.id,
      result: {
        ...result,
        observedRevenue:
          revenue.status === 'calculated' && revenue.basis === 'observed' ? revenue.revenue : null,
      },
      syntheticDependency: plan.syntheticDependency || dataset.syntheticDependency,
      revenue: { ...revenue, datasetRevisionId: dataset.id, payloadHash: dataset.payloadHash },
    }
  }
  async commercialPreview(
    c: RequestContext,
    scope: EnterpriseScope,
    revisionId: string,
    revenueRevisionId?: string,
    recognitionPolicy: 'cash_received' | 'service_period' = 'service_period',
  ) {
    return this.readCurrent(
      c,
      scope,
      'enterprise.read',
      [ref(scope, 'measurement'), ...(revenueRevisionId ? [ref(scope, 'billing')] : [])],
      (tx) =>
        this.commercialPreviewInSnapshot(
          c,
          scope,
          revisionId,
          revenueRevisionId,
          recognitionPolicy,
          tx,
        ),
      async (tx) => {
        await this.commercialSources(c, scope, revisionId, revenueRevisionId, tx)
      },
    )
  }
  async previewRevenue(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly fields: RevenuePreviewFields
      readonly sourceText: string
    },
    transaction?: ObservationTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'revenue')
    return this.write(transaction, async (tx) => {
      const actor = await this.actor(tx, c, input.scope, 'enterprise.write', [
        ref(input.scope, 'billing'),
      ])
      await this.service(tx, input.scope, input.fields.serviceId)
      const rights = await tx.observationRights.current(input.scope, input.fields.sourceRevisionId)
      if (
        !['read', 'store', 'process'].every(
          (use) => decideEnterpriseSourceUse(rights, use as 'read', c.now.toISOString()).allowed,
        )
      )
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      const raw = new TextEncoder().encode(input.sourceText),
        parsed = this.dependencies.revenueParser.parse(raw, input.fields.parserVersion)
      const value: RevenueImport = {
        ...input.fields,
        ...input.scope,
        id: this.dependencies.ids.next(),
        sourceHash: await this.dependencies.hasher.sha256Hex(input.sourceText),
        createdBy: actor.userId,
        createdAt: c.now.toISOString(),
        state: 'preview',
        generation: 0,
        validationHash: null,
        records: parsed.records,
        errors: parsed.errors,
      }
      if (
        value.datumBasis === 'observed' &&
        (value.dataMode === 'demo' ||
          value.syntheticDependency ||
          rights.sourceKind !== 'organization_invoice')
      )
        throw new PlatformError('VALIDATION_FAILED')
      const receipt = await tx.observations.previewRevenue(value, raw)
      if (receipt.created)
        await this.audit(
          tx,
          { ...c, actor },
          {
            organizationId: input.scope.organizationId,
            action: 'measurement.previewed',
            targetId: receipt.importId,
            revisionId: null,
            previousRevisionId: null,
            generation: 0,
            recordKind: 'revenue_dataset',
            sourceHash: value.sourceHash,
          },
        )
      return tx.observations.getRevenueImport(input.scope, receipt.importId)
    })
  }
  async validateRevenue(
    c: RequestContext,
    scope: EnterpriseScope,
    id: string,
    generation: number,
    transaction?: ObservationTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'revenue')
    return this.write(transaction, async (tx) => {
      const actor = await this.actor(tx, c, scope, 'enterprise.write', [ref(scope, 'billing')])
      if (!(await tx.observations.validateRevenue(scope, id, generation)))
        throw new PlatformError('REVISION_CONFLICT')
      await this.audit(
        tx,
        { ...c, actor },
        {
          organizationId: scope.organizationId,
          action: 'measurement.validated',
          targetId: id,
          revisionId: null,
          previousRevisionId: null,
          generation: generation + 1,
          recordKind: 'revenue_dataset',
          sourceHash: null,
        },
      )
      return tx.observations.getRevenueImport(scope, id)
    })
  }
  async confirmRevenue(
    c: RequestContext,
    input: {
      readonly scope: EnterpriseScope
      readonly importId: string
      readonly datasetId?: string
      readonly expectedImportGeneration: number
      readonly validationHash: string
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
    transaction?: ObservationTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'revenue')
    return this.write(transaction, async (tx) => {
      const actor = await this.actor(tx, c, input.scope, 'enterprise.write', [
        ref(input.scope, 'billing'),
      ])
      const source = await tx.observations.getRevenueImport(input.scope, input.importId)
      if (!source) throw new PlatformError('NOT_FOUND')
      const rights = await tx.observationRights.current(input.scope, source.sourceRevisionId)
      if (
        !['read', 'process', 'internal_report'].every(
          (use) => decideEnterpriseSourceUse(rights, use as 'read', c.now.toISOString()).allowed,
        )
      )
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      if (input.expectedRevisionId !== null && !input.datasetId)
        throw new PlatformError('MALFORMED_REQUEST')
      const {
        id: _id,
        sourceRevisionId: _source,
        parserVersion: _parser,
        state: _state,
        generation: _generation,
        validationHash: _validation,
        errors: _errors,
        ...fields
      } = source
      void _id
      void _source
      void _parser
      void _state
      void _generation
      void _validation
      void _errors
      const revision: Extract<ObservationRevision, { recordKind: 'revenue_dataset' }> = {
        ...fields,
        recordKind: 'revenue_dataset',
        sourceImportId: source.id,
        id: this.dependencies.ids.next(),
        entityId: input.datasetId ?? this.dependencies.ids.next(),
        revisionNo: input.expectedGeneration + 1,
        parentRevisionId: input.expectedRevisionId,
        schemaVersion: 1,
        payloadHash: '0'.repeat(64),
        createdBy: actor.userId,
        createdAt: c.now.toISOString(),
      }
      assertObservationRevision(revision)
      const fixed = {
        ...revision,
        payloadHash: await enterpriseRevisionHash(revision, this.dependencies.hasher),
      }
      if (
        !(await tx.observations.confirmRevenue(
          fixed,
          { revisionId: input.expectedRevisionId, generation: input.expectedGeneration },
          input.expectedImportGeneration,
          input.validationHash,
        ))
      )
        throw new PlatformError('REVISION_CONFLICT')
      await this.audit(
        tx,
        { ...c, actor },
        {
          organizationId: input.scope.organizationId,
          action: input.expectedRevisionId ? 'measurement.replaced' : 'measurement.confirmed',
          targetId: fixed.entityId,
          revisionId: fixed.id,
          previousRevisionId: input.expectedRevisionId,
          generation: fixed.revisionNo,
          recordKind: 'revenue_dataset',
          sourceHash: fixed.sourceHash,
        },
      )
      return this.view(fixed)
    })
  }
  async rejectRevenue(
    c: RequestContext,
    scope: EnterpriseScope,
    id: string,
    generation: number,
    transaction?: ObservationTransactionalPorts | null,
  ) {
    assertEnterpriseWriterEnabled(this.dependencies.capabilities, 'revenue')
    return this.write(transaction, async (tx) => {
      const actor = await this.actor(tx, c, scope, 'enterprise.write', [ref(scope, 'billing')])
      if (!(await tx.observations.rejectRevenue(scope, id, generation)))
        throw new PlatformError('REVISION_CONFLICT')
      await this.audit(
        tx,
        { ...c, actor },
        {
          organizationId: scope.organizationId,
          action: 'measurement.rejected',
          targetId: id,
          revisionId: null,
          previousRevisionId: null,
          generation: generation + 1,
          recordKind: 'revenue_dataset',
          sourceHash: null,
        },
      )
      return { importId: id, state: 'rejected' as const }
    })
  }
}
