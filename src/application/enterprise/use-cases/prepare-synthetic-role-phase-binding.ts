import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { EnterpriseScope, EnterprisePeriod } from '@/domain/enterprise/context'
import type { OperatingModelRecord } from '@/domain/enterprise/operating-revisions'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
} from '../ports/observation-unit-of-work'
import type {
  DecisionRolePhaseBinding,
  FixedDecisionRolePhaseBinding,
} from '../dtos/decision-role-phase-binding'
import { requireEvidenceReferenceAccess } from '../evidence-reference-access'
import { enterpriseRevisionHash } from '../revision-hash'
import { ReviseEnterpriseEvidence } from './revise-evidence'
import { ReviewEnterpriseSourceRights } from './review-source-rights'
import { ChangeEnterpriseEvidenceState } from './change-evidence-state'
import { RecordEnterpriseEvidence } from './record-evidence'

export interface SyntheticRolePhasePin extends EnterpriseScope {
  readonly serviceId: string
  readonly period: EnterprisePeriod
  readonly operatingRevisionId: string
  readonly operatingHash: string
}
const marker = 'synthetic-company-declared-role-phases/1'
export class PrepareSyntheticRolePhaseBinding {
  constructor(
    private readonly deps: {
      unitOfWork?: EnterpriseObservationUnitOfWork
      evidence?: EnterpriseEvidenceCommandDependencies
      hasher?: Hasher
      codec: { parse(value: unknown): DecisionRolePhaseBinding }
      policy: (roles: readonly string[]) => DecisionRolePhaseBinding['phases'] | null
    },
  ) {}
  private get hasher(): Hasher {
    const value = this.deps.hasher ?? this.deps.evidence?.hasher
    if (!value) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    return value
  }
  private async ids(pin: SyntheticRolePhasePin) {
    const id = async (label: string) => {
      const h = await this.hasher.sha256Hex(`${marker}:${canonicalJson(pin)}:${label}`)
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
    }
    return {
      sourceId: await id('source'),
      sourceRevisionId: await id('source-revision'),
      evidenceId: await id('evidence'),
    }
  }
  private async declared(
    c: RequestContext,
    pin: SyntheticRolePhasePin,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report',
  ) {
    if (pin.dataMode !== 'demo' || !tx.operations) throw new PlatformError('VALIDATION_BLOCKED')
    const record = await tx.operations.getRevision(pin, pin.operatingRevisionId)
    if (
      !record ||
      record.kind !== 'operating_model' ||
      record.serviceId !== pin.serviceId ||
      record.payloadHash !== pin.operatingHash ||
      canonicalJson(record.model.period) !== canonicalJson(pin.period)
    )
      throw new PlatformError('NOT_FOUND')
    const refs = await tx.operations.validateSources(
      record,
      purpose === 'process' ? 'process' : 'read',
    )
    await requireEvidenceReferenceAccess(
      tx,
      c,
      pin,
      record.evidenceRefs,
      [
        {
          type: 'business_service',
          entityId: record.serviceId,
          revisionId: record.serviceRevisionId,
        },
      ],
      purpose,
    )
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: pin.organizationId,
      action: 'enterprise.read',
      references: refs,
    })
    const roles = record.model.steps
      .filter((s) => s.executionMode !== 'automated')
      .map((s) => s.roleId)
    if (roles.some((role) => !role)) return null
    const phases = this.deps.policy(roles as string[])
    if (!phases) return null
    return {
      record: record as OperatingModelRecord,
      body: this.deps.codec.parse({
        ...pin,
        phases,
        syntheticDependency: true,
        dataReferences: refs,
      }),
    }
  }
  /** 회사 설정이 동일한 현재 권리 검사를 거쳐 선언 역할만 고정할 때 사용합니다. 쓰기는 없습니다. */
  async readDeclaredInSnapshot(
    c: RequestContext,
    pin: SyntheticRolePhasePin,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ): Promise<DecisionRolePhaseBinding | null> {
    return (await this.declared(c, pin, tx, purpose))?.body ?? null
  }
  async readInSnapshot(
    c: RequestContext,
    pin: SyntheticRolePhasePin,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ): Promise<FixedDecisionRolePhaseBinding | null> {
    const declared = await this.declared(c, pin, tx, purpose)
    if (!declared) return null
    const ids = await this.ids(pin),
      context = {
        scope: 'organization' as const,
        organizationId: pin.organizationId,
        dataMode: pin.dataMode,
      },
      identity = await tx.evidence.getSource(context, ids.sourceId)
    if (!identity) return null
    const evidence = await tx.evidence.getEvidence(context, ids.evidenceId),
      source = await tx.evidence.getSourceRevision(context, ids.sourceRevisionId),
      control = await tx.evidence.getSourceControl(context, ids.sourceRevisionId)
    if (
      !source ||
      !evidence ||
      identity.currentRevisionId !== source.id ||
      identity.generation !== 1 ||
      source.sourceKind !== 'synthetic_fixture' ||
      source.sourceSchemaVersion !== marker ||
      evidence.sourceRevisionId !== source.id ||
      evidence.method !== marker ||
      evidence.population !== pin.serviceId ||
      evidence.measurementBoundary !== canonicalJson(pin) ||
      !evidence.provenance.syntheticDependency
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (control?.state !== 'available') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    await tx.evidence.requireCurrentRights(
      context,
      source.id,
      purpose === 'process'
        ? ['read', 'process', 'internal_report']
        : purpose === 'internal_report'
          ? ['read', 'internal_report']
          : ['read'],
      c.now.toISOString(),
    )
    const capture = await tx.evidence.getCapture(context, evidence.captureRevisionId),
      bytes = await tx.evidence.readCaptureBytes(
        context,
        evidence.captureRevisionId,
        c.now.toISOString(),
      )
    if (
      !capture ||
      !bytes ||
      capture.storage.kind !== 'native' ||
      capture.sourceRevisionId !== source.id
    )
      throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
    if (
      (await enterpriseRevisionHash(source, this.hasher)) !== source.payloadHash ||
      (await enterpriseRevisionHash(evidence, this.hasher)) !== evidence.payloadHash ||
      (await enterpriseRevisionHash(capture, this.hasher)) !== capture.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    let text: string, raw: unknown
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      raw = JSON.parse(text)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const body = this.deps.codec.parse(raw)
    if (
      canonicalJson(body) !== canonicalJson(declared.body) ||
      (await this.hasher.sha256Hex(text)) !== capture.capture.rawBytesHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return { ...body, sourcePin: { id: evidence.id, payloadHash: evidence.payloadHash } }
  }
  async prepare(
    c: RequestContext,
    pin: SyntheticRolePhasePin,
    transaction?: ObservationTransactionalPorts,
  ): Promise<FixedDecisionRolePhaseBinding | null> {
    const evidenceDeps = this.deps.evidence,
      unitOfWork = this.deps.unitOfWork
    if (!evidenceDeps || (!transaction && !unitOfWork))
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const work = async (tx: ObservationTransactionalPorts) => {
      const declared = await this.declared(c, pin, tx, 'process')
      if (!declared) return null
      await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: pin.organizationId,
        action: 'enterprise.write',
        references: declared.body.dataReferences,
      })
      if (!tx.syntheticCompanyRegistry) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      const ids = await this.ids(pin)
      await tx.syntheticCompanyRegistry.lock(pin, ids.sourceId)
      const prior = await this.readInSnapshot(c, pin, tx, 'process')
      if (prior) return prior
      const context = {
          scope: 'organization' as const,
          organizationId: pin.organizationId,
          dataMode: pin.dataMode,
        },
        location = `document:synthetic-company-role-phases:${ids.sourceId}`,
        deps = { ...evidenceDeps, clock: { now: () => c.now.toISOString() } }
      let sourceIndex = 0
      const sourceIds = [ids.sourceId, ids.sourceRevisionId]
      const { source } = await new ReviseEnterpriseEvidence({
        ...deps,
        ids: { next: () => sourceIds[sourceIndex++] ?? deps.ids.next() },
      }).execute(
        c.actor,
        context,
        {
          sourceId: null,
          expected: { revisionId: null, generation: 0 },
          correction: null,
          fields: {
            sourceKind: 'synthetic_fixture',
            publisher: '합성 기업의 선언 역할 정책',
            sourceLocation: location,
            accessMethod: 'upload',
            sourceUnit: 'role_phase_binding',
            sourceSchemaVersion: marker,
            catalogSourceId: null,
          },
        },
        tx,
      )
      const rights = await new ReviewEnterpriseSourceRights(deps).execute(
        c.actor,
        context,
        source.id,
        {
          evidenceLocation: 'document:synthetic-company-role-policy:1',
          permissions: {
            read: 'allowed',
            store: 'allowed',
            process: 'allowed',
            internal_report: 'allowed',
            external_report: 'denied',
            redistribute: 'denied',
          },
          validFrom: null,
          validUntil: null,
          attribution: '합성 역할 정책입니다. 실제 고객 인력·공수·임금을 확인한 자료가 아닙니다.',
          restrictions: ['SYNTHETIC_ONLY'],
        },
        { revisionId: null, generation: 0 },
        tx,
      )
      await new ChangeEnterpriseEvidenceState(deps).execute(
        c.actor,
        context,
        source.id,
        { state: 'available', reasonCode: 'SYNTHETIC_DECLARED_ROLE_PHASES' },
        { revisionId: null, generation: 0 },
        tx,
      )
      const text = canonicalJson(declared.body),
        bytes = new TextEncoder().encode(text),
        rawBytesHash = await deps.hasher.sha256Hex(text)
      let captureIndex = 0
      const { evidence } = await new RecordEnterpriseEvidence({
        ...deps,
        ids: { next: () => (++captureIndex === 3 ? ids.evidenceId : deps.ids.next()) },
      }).execute(
        c.actor,
        context,
        {
          sourceRevisionId: source.id,
          rightsRevisionId: rights.id,
          capture: {
            mode: 'stored',
            sourceLocation: location,
            storageLocation: `native:${rawBytesHash}`,
            bodyStored: true,
            rawBytesHash,
            capturedAt: c.now.toISOString(),
            mimeType: 'application/json',
            encoding: 'utf-8',
            byteLength: bytes.byteLength,
          },
          storage: { kind: 'native' },
          fields: {
            obtainedBy: 'estimated',
            method: marker,
            population: pin.serviceId,
            measurementBoundary: canonicalJson(pin),
            originalUnit: 'role_phase_binding',
            completeness: 'complete',
            missingScope: null,
            referenceRevisionId: null,
            syntheticDependency: true,
          },
        },
        bytes,
        tx,
      )
      if (evidence.id !== ids.evidenceId || source.id !== ids.sourceRevisionId)
        throw new PlatformError('INTEGRITY_VIOLATION')
      await recordAuditEvent(
        c,
        {
          organizationId: pin.organizationId,
          action: 'enterprise.evidence.recorded',
          targetId: evidence.entityId,
          beforeRevisionId: null,
          afterRevisionId: evidence.id,
          details: {
            revisionId: evidence.id,
            generation: 1,
            dataMode: pin.dataMode,
            reasonCode: 'SYNTHETIC_DECLARED_ROLE_PHASES',
          },
        },
        tx.audit,
      )
      return { ...declared.body, sourcePin: { id: evidence.id, payloadHash: evidence.payloadHash } }
    }
    return transaction ? work(transaction) : unitOfWork!.writeSnapshot(work)
  }
}
