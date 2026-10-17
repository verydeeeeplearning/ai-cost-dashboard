import type { RequestContext } from '@/application/platform/request-context'
import type { Hasher } from '@/application/ports/hasher'
import { PlatformError } from '@/application/platform/platform-errors'
import { canonicalJson } from '@/application/mappers/canonical-json'
import type { DecisionAnalysisModel } from '@/domain/enterprise/decision-analysis-model'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationTransactionalPorts,
} from '../ports/observation-unit-of-work'
import type {
  DecisionAxisPolicyCodec,
  DecisionAxisProfileReader,
} from '../ports/decision-axis-policy'
import type {
  DecisionAxisSelection,
  FixedDecisionAxisPolicy,
  DecisionSensitivityAxesView,
} from '../dtos/decision-sensitivity-axes'
import type { HydrateDecisionSensitivity } from './hydrate-decision-sensitivity'
import type { EnterpriseDecisions } from './decisions'
import { enterpriseRevisionHash } from '../revision-hash'
import { ReviseEnterpriseEvidence } from './revise-evidence'
import { ReviewEnterpriseSourceRights } from './review-source-rights'
import { ChangeEnterpriseEvidenceState } from './change-evidence-state'
import { RecordEnterpriseEvidence } from './record-evidence'
import { SYNTHETIC_COMPANY_PIPELINE_SLOT } from '../ports/synthetic-company-registry'

export const DECISION_AXIS_EVIDENCE_MARKER = 'synthetic-decision-analysis-axes/1'
export interface DecisionSensitivityAxesDependencies {
  readonly unitOfWork: EnterpriseObservationUnitOfWork
  readonly evidence: EnterpriseEvidenceCommandDependencies
  readonly hasher: Hasher
  readonly codec: DecisionAxisPolicyCodec
  readonly profile: DecisionAxisProfileReader
  readonly sensitivity: Pick<HydrateDecisionSensitivity, 'requireFixedAccess'>
  readonly decisions: Pick<EnterpriseDecisions, 'readWorkflowEvaluationInSnapshot'>
  readonly requestNow?: () => Date
}
export type ReadDecisionSensitivityAxesInput = EnterpriseScope & {
  readonly caseId: string
  readonly evaluationRunId: string
  readonly evaluationFingerprint: string
}
const unavailable = (e: unknown) =>
  e instanceof PlatformError &&
  ['FORBIDDEN', 'EVIDENCE_ACCESS_REVOKED', 'VALIDATION_REQUIRED', 'VALIDATION_BLOCKED'].includes(
    e.code,
  )
export class ManageDecisionSensitivityAxes {
  constructor(private readonly deps: DecisionSensitivityAxesDependencies) {}
  private fresh(c: RequestContext): RequestContext {
    return { actor: c.actor, requestId: c.requestId, now: this.deps.requestNow?.() ?? new Date() }
  }
  private async ids(pin: DecisionAxisSelection) {
    const id = async (label: string) => {
      const h = await this.deps.hasher.sha256Hex(
        `${DECISION_AXIS_EVIDENCE_MARKER}:${canonicalJson(pin)}:${label}`,
      )
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
    }
    return {
      sourceId: await id('source'),
      sourceRevisionId: await id('source-revision'),
      evidenceId: await id('evidence'),
    }
  }
  async readModelInSnapshot(
    c: RequestContext,
    input: ReadDecisionSensitivityAxesInput,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
  ): Promise<DecisionAnalysisModel> {
    if (input.dataMode !== 'demo') throw new PlatformError('FORBIDDEN')
    const evaluation = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
      c,
      { scope: input, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
      { now: () => c.now.toISOString() },
      tx,
      purpose,
    )
    if (evaluation.document.fingerprint !== input.evaluationFingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const model = await tx.analysisModels?.getByEvaluation(input, input.evaluationRunId)
    if (
      !model ||
      model.selection.caseId !== input.caseId ||
      model.evaluationFingerprint !== input.evaluationFingerprint
    )
      throw new PlatformError('NOT_FOUND')
    return this.deps.sensitivity.requireFixedAccess(c, model, tx, purpose)
  }
  selection(model: DecisionAnalysisModel): DecisionAxisSelection {
    return {
      ...model.selection.scope,
      caseId: model.selection.caseId,
      caseRevisionId: model.selection.caseRevisionId,
      evaluationRunId: model.selection.evaluationRunId,
      evaluationFingerprint: model.evaluationFingerprint,
      modelSourceManifestHash: model.sourceManifestHash,
    }
  }
  async readInSnapshot(
    c: RequestContext,
    pin: DecisionAxisSelection,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' = 'read',
  ): Promise<FixedDecisionAxisPolicy | null> {
    const model = await this.readModelInSnapshot(c, pin, tx, purpose)
    if (canonicalJson(this.selection(model)) !== canonicalJson(pin))
      throw new PlatformError('FINGERPRINT_CHANGED')
    const ids = await this.ids(pin),
      context = {
        scope: 'organization' as const,
        organizationId: pin.organizationId,
        dataMode: pin.dataMode,
      }
    const identity = await tx.evidence.getSource(context, ids.sourceId)
    if (!identity) return null
    const evidence = await tx.evidence.getEvidence(context, ids.evidenceId),
      source = await tx.evidence.getSourceRevision(context, ids.sourceRevisionId),
      control = await tx.evidence.getSourceControl(context, ids.sourceRevisionId)
    if (
      !evidence ||
      !source ||
      identity.currentRevisionId !== source.id ||
      identity.generation !== 1 ||
      source.sourceKind !== 'synthetic_fixture' ||
      source.sourceSchemaVersion !== DECISION_AXIS_EVIDENCE_MARKER ||
      evidence.sourceRevisionId !== source.id ||
      evidence.method !== DECISION_AXIS_EVIDENCE_MARKER ||
      evidence.measurementBoundary !== canonicalJson(pin) ||
      !evidence.provenance.syntheticDependency
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (control?.state !== 'available') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    try {
      await tx.evidence.requireCurrentRights(
        context,
        source.id,
        purpose === 'process' ? ['read', 'process'] : ['read'],
        c.now.toISOString(),
      )
    } catch (error) {
      if (
        error instanceof PlatformError &&
        ['VALIDATION_BLOCKED', 'VALIDATION_REQUIRED'].includes(error.code)
      )
        throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
      throw error
    }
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
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    if (
      (await enterpriseRevisionHash(source, this.deps.hasher)) !== source.payloadHash ||
      (await enterpriseRevisionHash(evidence, this.deps.hasher)) !== evidence.payloadHash ||
      (await enterpriseRevisionHash(capture, this.deps.hasher)) !== capture.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    let text: string, raw: unknown
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      raw = JSON.parse(text)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const document = this.deps.codec.parse(raw),
      expected = await this.deps.profile.derive(c, model, tx)
    if (
      canonicalJson(document) !== canonicalJson(expected) ||
      text !== canonicalJson(document) ||
      (await this.deps.hasher.sha256Hex(text)) !== capture.capture.rawBytesHash ||
      evidence.population !== document.serviceId ||
      Date.parse(evidence.createdAt) < Date.parse(document.declaredAt) ||
      Date.parse(evidence.createdAt) > c.now.getTime()
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return {
      evidenceRevisionId: evidence.id,
      payloadHash: evidence.payloadHash,
      sourceRevisionId: source.id,
      sourceHash: source.payloadHash,
      adoptedAt: evidence.createdAt,
      document,
    }
  }
  private async view(
    c: RequestContext,
    input: ReadDecisionSensitivityAxesInput,
    tx: EnterpriseReadPorts,
  ): Promise<DecisionSensitivityAxesView> {
    const model = await this.readModelInSnapshot(c, input, tx, 'read'),
      pin = this.selection(model),
      document = this.deps.codec.parse(await this.deps.profile.derive(c, model, tx)),
      fixedPolicy = await this.readInSnapshot(c, pin, tx)
    let reason: string | null = null
    try {
      await tx.currentAccess.requireReadAccess({
        actor: c.actor,
        organizationId: input.organizationId,
        action: 'enterprise.write',
      })
      await this.readModelInSnapshot(c, input, tx, 'process')
      if (fixedPolicy) await this.readInSnapshot(c, pin, tx, 'process')
      const identity = await tx.cases.getById(input, input.caseId)
      if (identity?.currentRevisionId !== pin.caseRevisionId) reason = 'FINGERPRINT_CHANGED'
    } catch (e) {
      if (!unavailable(e)) throw e
      reason = (e as PlatformError).code
    }
    return {
      format: 'ai-cost-dashboard/decision-sensitivity-axes',
      context: pin,
      fixedPolicy,
      axes: document.axes,
      scenarios: document.scenarios,
      actions: {
        prepare: { allowed: reason === null, reasonCode: reason },
        enqueue: {
          allowed: reason === null && fixedPolicy !== null,
          reasonCode: reason ?? (fixedPolicy ? null : 'FIXED_AXIS_POLICY_REQUIRED'),
        },
      },
      syntheticDependency: true,
    }
  }
  async read(
    c: RequestContext,
    input: ReadDecisionSensitivityAxesInput,
  ): Promise<DecisionSensitivityAxesView> {
    const first = await this.deps.unitOfWork.readSnapshot((tx) => this.view(c, input, tx))
    return this.deps.unitOfWork.readSnapshot(async (tx) => {
      const current = await this.view(this.fresh(c), input, tx)
      if (canonicalJson(first) !== canonicalJson(current))
        throw new PlatformError('FINGERPRINT_CHANGED')
      return current
    })
  }
  async authorizeReplay(
    c: RequestContext,
    pin: DecisionAxisSelection,
    tx: ObservationTransactionalPorts,
  ): Promise<void> {
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: pin.organizationId,
      action: 'enterprise.write',
    })
    if (!(await this.readInSnapshot(this.fresh(c), pin, tx, 'process')))
      throw new PlatformError('NOT_FOUND')
  }
  async prepare(
    c: RequestContext,
    pin: DecisionAxisSelection,
    transaction?: ObservationTransactionalPorts,
  ): Promise<FixedDecisionAxisPolicy> {
    const work = async (tx: ObservationTransactionalPorts) => {
      if (!tx.syntheticCompanyRegistry) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      await tx.syntheticCompanyRegistry.lock(pin, SYNTHETIC_COMPANY_PIPELINE_SLOT)
      const model = await this.readModelInSnapshot(c, pin, tx, 'process')
      if (canonicalJson(this.selection(model)) !== canonicalJson(pin))
        throw new PlatformError('FINGERPRINT_CHANGED')
      const identity = await tx.cases.getById(pin, pin.caseId)
      if (identity?.currentRevisionId !== pin.caseRevisionId)
        throw new PlatformError('FINGERPRINT_CHANGED')
      await tx.currentAccess.requireWriteAccess({
        actor: c.actor,
        organizationId: pin.organizationId,
        action: 'enterprise.write',
      })
      const ids = await this.ids(pin)
      await tx.syntheticCompanyRegistry.lock(pin, ids.sourceId, pin.caseId)
      const prior = await this.readInSnapshot(c, pin, tx, 'process')
      if (prior) return prior
      const document = this.deps.codec.parse(await this.deps.profile.derive(c, model, tx)),
        context = {
          scope: 'organization' as const,
          organizationId: pin.organizationId,
          dataMode: pin.dataMode,
        },
        location = `document:synthetic-decision-analysis-axes:${ids.sourceId}`,
        deps = { ...this.deps.evidence, clock: { now: () => c.now.toISOString() } }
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
            publisher: '합성 기업의 고정 민감도 범위 정책',
            sourceLocation: location,
            accessMethod: 'upload',
            sourceUnit: 'sensitivity_axis_policy',
            sourceSchemaVersion: DECISION_AXIS_EVIDENCE_MARKER,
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
          evidenceLocation: 'document:synthetic-decision-analysis-axis-policy:1',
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
          attribution:
            '합성 기업이 선언한 가정 범위입니다. 고객 실측·표본 신뢰구간·실현 성과가 아닙니다.',
          restrictions: ['SYNTHETIC_ONLY_SCENARIO_RANGE'],
        },
        { revisionId: null, generation: 0 },
        tx,
      )
      await new ChangeEnterpriseEvidenceState(deps).execute(
        c.actor,
        context,
        source.id,
        { state: 'available', reasonCode: 'SYNTHETIC_DECLARED_ANALYSIS_AXES' },
        { revisionId: null, generation: 0 },
        tx,
      )
      const text = canonicalJson(document),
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
            method: DECISION_AXIS_EVIDENCE_MARKER,
            population: document.serviceId,
            measurementBoundary: canonicalJson(pin),
            originalUnit: 'mixed_declared_axis_units',
            completeness: 'complete',
            missingScope: null,
            referenceRevisionId: null,
            syntheticDependency: true,
          },
        },
        bytes,
        tx,
      )
      if (source.id !== ids.sourceRevisionId || evidence.id !== ids.evidenceId)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const fixed = await this.readInSnapshot(this.fresh(c), pin, tx, 'process')
      if (!fixed) throw new PlatformError('INTEGRITY_VIOLATION')
      return fixed
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
