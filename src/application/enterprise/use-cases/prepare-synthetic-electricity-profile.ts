import { canonicalJson } from '@/application/mappers/canonical-json'
import { requireFixedAlternativeLineage } from '../require-fixed-alternative-lineage'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type {
  PublicElectricityCaseSelection,
  SyntheticElectricityProfile,
  FixedElectricityEvidence,
} from '../dtos/public-electricity-profile'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { prepareElectricityEvidence } from '../prepare-electricity-evidence'
import { RecordEnterpriseApplicability } from './record-applicability'
import type { EnterpriseDecisions } from './decisions'
import type { PublicElectricityReferencePolicy } from '../public-electricity-fixed-inputs'
import {
  ELECTRICITY_PROFILE_METHOD,
  ELECTRICITY_TARIFF_METHOD,
  readPublicElectricityFixedInputs,
} from '../public-electricity-fixed-inputs'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type { StoredDecisionWorkflowEvaluation } from '../ports/enterprise-evaluation-repository'
import { readElectricityProof } from '../public-electricity-proof'

export class PrepareSyntheticElectricityProfile {
  constructor(
    private readonly deps: {
      evidence: EnterpriseEvidenceCommandDependencies
      capabilities: EnterpriseCapabilities
      decisions: EnterpriseDecisions
      reference: PublicElectricityReferencePolicy
      raw: { read(): Promise<Uint8Array> }
      profile: (
        input: PublicElectricityCaseSelection & {
          caseRevisionId: string
          serviceId: string
          serviceRevisionId: string
          period: SyntheticElectricityProfile['period']
        },
      ) => SyntheticElectricityProfile
      codec: { parse(raw: unknown): SyntheticElectricityProfile }
    },
  ) {}
  private async ids(body: SyntheticElectricityProfile) {
    const pin = { ...body, input: body.input }
    const base = await this.deps.evidence.hasher.sha256Hex(canonicalJson(pin))
    const id = async (key: string) => {
      const h = await this.deps.evidence.hasher.sha256Hex(`${base}:${key}`)
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
    }
    return {
      sourceId: await id('source'),
      sourceRevisionId: await id('source-revision'),
      profileId: await id('profile'),
      tariffId: await this.publicEvidenceId(),
      profileApplicability: await id('profile-applicability'),
      tariffApplicability: await id('tariff-applicability'),
    }
  }
  private async publicEvidenceId() {
    const h = await this.deps.evidence.hasher.sha256Hex(
      canonicalJson({
        policy: ELECTRICITY_TARIFF_METHOD,
        ...this.deps.reference.fixed,
        rawBytesHash: this.deps.reference.rawBytesHash,
      }),
    )
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
  }
  async requirePublicTariffInSnapshot(
    c: RequestContext,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ) {
    const context = { scope: 'public' as const },
      evidence = await tx.evidence.getEvidence(context, await this.publicEvidenceId())
    if (
      !evidence ||
      evidence.method !== ELECTRICITY_TARIFF_METHOD ||
      evidence.measurementBoundary !== canonicalJson(this.deps.reference.fixed)
    )
      throw new PlatformError('VALIDATION_REQUIRED', 'PUBLIC_TARIFF_CAPTURE_NOT_READY')
    const source = await tx.evidence.getSourceRevision(context, evidence.sourceRevisionId),
      capture = await tx.evidence.getCapture(context, evidence.captureRevisionId)
    if (
      source?.sourceSchemaVersion !== this.deps.reference.sourceMarker ||
      !capture ||
      capture.storage.kind !== 'native' ||
      capture.capture.rawBytesHash !== this.deps.reference.rawBytesHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await tx.evidence.requireCurrentRights(
      context,
      evidence.sourceRevisionId,
      ['read', purpose],
      c.now.toISOString(),
    )
    if (!(await tx.evidence.readCaptureBytes(context, capture.id, c.now.toISOString())))
      throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
    return evidence
  }
  /** 공개 수집 producer가 publisher 권한으로 호출합니다. 회사 소비 명령은 공개 원문을 쓰지 않습니다. */
  async preparePublicTariffInSnapshot(
    c: RequestContext,
    scope: EnterpriseScope,
    tx: ObservationTransactionalPorts,
  ) {
    if (!tx.publicEconomicInputs) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    const metadata = await tx.publicEconomicInputs.readFixed({
      kind: 'korean_electricity',
      revisionId: this.deps.reference.fixed.revisionId,
      itemId: this.deps.reference.fixed.itemId,
      expectedNormalizedHash: this.deps.reference.fixed.normalizedHash,
    })
    if (!metadata?.sourceRevisionId)
      throw new PlatformError('VALIDATION_REQUIRED', 'PUBLIC_SOURCE_NOT_REGISTERED')
    return prepareElectricityEvidence(c, scope, tx, this.deps.evidence, {
      context: { scope: 'public' },
      evidenceId: await this.publicEvidenceId(),
      bytes: await this.deps.raw.read(),
      rawBytesHash: this.deps.reference.rawBytesHash,
      source: { revisionId: metadata.sourceRevisionId },
      mimeType: 'application/vnd.hancom.hwpx',
      encoding: null,
      fields: {
        obtainedBy: 'reported',
        method: ELECTRICITY_TARIFF_METHOD,
        population: 'general-a-I-high-a-option-I',
        measurementBoundary: canonicalJson(this.deps.reference.fixed),
        originalUnit: 'KRW/kWh',
        completeness: 'partial',
        missingScope: '현재 요금·지역 적용·조정·세금·청구 반올림 미확인',
        referenceRevisionId: null,
        syntheticDependency: false,
      },
    })
  }
  private async declared(
    c: RequestContext,
    input: PublicElectricityCaseSelection,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process',
    suppliedEvaluation?: StoredDecisionWorkflowEvaluation,
    fixedHistorical = false,
  ) {
    if (input.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    const scope = { organizationId: input.organizationId, dataMode: input.dataMode }
    const evaluation =
      suppliedEvaluation ??
      (await this.deps.decisions.readWorkflowEvaluationInSnapshot(
        c,
        { scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
        { now: () => c.now.toISOString() },
        tx,
        purpose,
      ))
    if (evaluation.document.fingerprint !== input.evaluationFingerprint)
      throw new PlatformError('FINGERPRINT_CHANGED')
    const revision = await tx.cases.getRevision(scope, evaluation.caseRevisionId),
      current = await tx.cases.getById(scope, input.caseId)
    const alternative = await tx.cases.getAlternativeRevision(scope, input.alternativeRevisionId)
    if (
      !revision ||
      !current ||
      current.archivedAt !== null ||
      (!fixedHistorical && current.currentRevisionId !== revision.id) ||
      !alternative ||
      alternative.caseRevisionId !== revision.id
    )
      throw new PlatformError('STALE_REVISION')
    if (
      alternative.changeType !== 'self_hosted' ||
      alternative.components.some((component) => component.execution !== null)
    )
      throw new PlatformError('VALIDATION_REQUIRED', 'SYNTHETIC_ON_PREMISE_PROFILE_NOT_AVAILABLE')
    const targets = revision.targets.filter((target) => target.type === 'service')
    if (targets.length !== 1)
      throw new PlatformError('VALIDATION_REQUIRED', 'SYNTHETIC_PROFILE_TARGET_AMBIGUOUS')
    const target = targets[0]!
    if (target.type !== 'service') throw new PlatformError('INTEGRITY_VIOLATION')
    const start = new Date(revision.period.start),
      end = new Date(revision.period.end)
    if (
      end.getTime() !==
      Date.UTC(
        start.getUTCFullYear(),
        start.getUTCMonth() + 1,
        start.getUTCDate(),
        start.getUTCHours(),
        start.getUTCMinutes(),
        start.getUTCSeconds(),
        start.getUTCMilliseconds(),
      )
    )
      throw new PlatformError('VALIDATION_REQUIRED', 'SYNTHETIC_PROFILE_MONTH_NOT_SUPPORTED')
    const body = this.deps.codec.parse(
      this.deps.profile({
        ...input,
        caseRevisionId: revision.id,
        serviceId: target.serviceId,
        serviceRevisionId: target.serviceRevisionId,
        period: revision.period,
      }),
    )
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: 'enterprise.read',
      references: body.dataReferences,
    })
    return body
  }
  async readInSnapshot(
    c: RequestContext,
    input: PublicElectricityCaseSelection,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' = 'read',
  ) {
    const scope = { organizationId: input.organizationId, dataMode: input.dataMode }
    const evaluation = await this.deps.decisions.readWorkflowEvaluationInSnapshot(
      c,
      { scope, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
      { now: () => c.now.toISOString() },
      tx,
      purpose,
    )
    const body = await this.declared(c, input, tx, purpose, evaluation)
    const bound = evaluation.document.result.inputManifest.tcaInputs.find(
      (ref) => ref.alternativeRevisionId === input.alternativeRevisionId,
    )
    if (bound) {
      const tca = await tx.tcaEvaluations.getById(scope, bound.runId)
      if (!tca || tca.document.fingerprint !== bound.fingerprint)
        throw new PlatformError('INTEGRITY_VIOLATION')
      const ledger = await tx.costLedgers.getLedgerRevision(
        scope,
        tca.document.scenario.tca.ledgerRevisionId,
      )
      const boundary = ledger
        ? await tx.costLedgers.getBoundaryRevision(scope, ledger.boundaryRevisionId)
        : null
      if (
        !ledger ||
        !boundary ||
        ledger.payloadHash !== tca.document.scenario.tca.ledgerHash ||
        boundary.payloadHash !== tca.document.scenario.tca.boundaryHash
      )
        throw new PlatformError('INTEGRITY_VIOLATION')
      const lines = ledger.lines.filter((line) => readElectricityProof(line.tags) !== null)
      if (lines.length) {
        if (lines.length !== 1 || ledger.lines.length !== 1 || !tx.publicElectricityCostAccess)
          throw new PlatformError('INTEGRITY_VIOLATION')
        const line = lines[0]!,
          proof = readElectricityProof(line.tags)!
        const profileRef = line.evidence.find((ref) => ref.revisionId === proof.profile.evidenceId),
          tariffRef = line.evidence.find((ref) => ref.revisionId === proof.tariff.evidenceId)
        if (!profileRef || !tariffRef) throw new PlatformError('INTEGRITY_VIOLATION')
        const pins = {
          profile: { ref: profileRef, evidenceHash: proof.profile.evidenceHash },
          tariff: { ref: tariffRef, evidenceHash: proof.tariff.evidenceHash },
        }
        const fixed = await readPublicElectricityFixedInputs(
          c,
          scope,
          pins,
          tx,
          { policy: this.deps.reference, codec: this.deps.codec },
          purpose,
        )
        if (fixed.profile.caseId !== input.caseId) throw new PlatformError('INTEGRITY_VIOLATION')
        await requireFixedAlternativeLineage(tx, scope, {
          caseId: input.caseId,
          currentCaseRevisionId: evaluation.caseRevisionId,
          currentAlternativeRevisionId: input.alternativeRevisionId,
          originalCaseRevisionId: fixed.profile.caseRevisionId,
          originalAlternativeRevisionId: fixed.profile.alternativeRevisionId,
        })
        const original = await this.declared(
          c,
          {
            ...input,
            alternativeRevisionId: fixed.profile.alternativeRevisionId,
            evaluationRunId: fixed.profile.evaluationRunId,
            evaluationFingerprint: fixed.profile.evaluationFingerprint,
          },
          tx,
          purpose,
          undefined,
          true,
        )
        if (canonicalJson(fixed.profile) !== canonicalJson(original))
          throw new PlatformError('INTEGRITY_VIOLATION')
        await tx.publicElectricityCostAccess.requireAccess(c, boundary, [line], purpose)
        return { ...fixed, pins }
      }
    }
    const ids = await this.ids(body)
    const profile = await tx.evidence.getEvidence(
      { scope: 'organization', organizationId: input.organizationId, dataMode: input.dataMode },
      ids.profileId,
    )
    const tariff = await tx.evidence.getEvidence({ scope: 'public' }, ids.tariffId)
    if (!profile || !tariff) return null
    const pins = this.pins(input, ids, profile.payloadHash, tariff.payloadHash)
    const fixed = await readPublicElectricityFixedInputs(
      c,
      input,
      pins,
      tx,
      { policy: this.deps.reference, codec: this.deps.codec },
      purpose,
    )
    if (canonicalJson(fixed.profile) !== canonicalJson(body))
      throw new PlatformError('INTEGRITY_VIOLATION')
    return { ...fixed, pins }
  }
  private pins(
    input: PublicElectricityCaseSelection,
    ids: Awaited<ReturnType<PrepareSyntheticElectricityProfile['ids']>>,
    profileHash: string,
    tariffHash: string,
  ): { profile: FixedElectricityEvidence; tariff: FixedElectricityEvidence } {
    return {
      profile: {
        ref: {
          scope: 'organization',
          organizationId: input.organizationId,
          dataMode: input.dataMode,
          dataType: 'synthetic_fixture',
          revisionId: ids.profileId,
          applicabilityRevisionId: ids.profileApplicability,
        },
        evidenceHash: profileHash,
      },
      tariff: {
        ref: {
          scope: 'public',
          dataType: 'official_price',
          revisionId: ids.tariffId,
          applicabilityRevisionId: ids.tariffApplicability,
        },
        evidenceHash: tariffHash,
      },
    }
  }
  async recheckInSnapshot(
    c: RequestContext,
    prepared: {
      readonly profile: SyntheticElectricityProfile
      readonly pins: {
        readonly profile: FixedElectricityEvidence
        readonly tariff: FixedElectricityEvidence
      }
    },
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' = 'read',
  ) {
    const fixed = await readPublicElectricityFixedInputs(
      c,
      prepared.profile,
      prepared.pins,
      tx,
      { policy: this.deps.reference, codec: this.deps.codec },
      purpose,
    )
    if (canonicalJson(fixed.profile) !== canonicalJson(prepared.profile))
      throw new PlatformError('INTEGRITY_VIOLATION')
  }
  async prepareInSnapshot(
    c: RequestContext,
    input: PublicElectricityCaseSelection,
    tx: ObservationTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'tca')
    const body = await this.declared(c, input, tx, 'process'),
      ids = await this.ids(body)
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: 'enterprise.write',
      references: body.dataReferences,
    })
    if (!tx.syntheticCompanyRegistry || !tx.publicEconomicInputs)
      throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
    await tx.syntheticCompanyRegistry.lock(input, ids.sourceId)
    const prior = await this.readInSnapshot(c, input, tx, 'process')
    if (prior) return prior
    const scope = { organizationId: input.organizationId, dataMode: input.dataMode },
      context = { ...scope, scope: 'organization' as const }
    const tariff = await tx.evidence.getEvidence({ scope: 'public' }, ids.tariffId)
    if (!tariff) throw new PlatformError('VALIDATION_REQUIRED', 'PUBLIC_TARIFF_CAPTURE_NOT_READY')
    const text = canonicalJson(body),
      rawBytesHash = await this.deps.evidence.hasher.sha256Hex(text),
      location = `document:synthetic-electricity-profile:${ids.sourceId}`
    const profile = await prepareElectricityEvidence(c, scope, tx, this.deps.evidence, {
      context,
      evidenceId: ids.profileId,
      bytes: new TextEncoder().encode(text),
      rawBytesHash,
      mimeType: 'application/json',
      encoding: 'utf-8',
      source: {
        sourceId: ids.sourceId,
        revisionId: ids.sourceRevisionId,
        fields: {
          sourceKind: 'synthetic_fixture',
          publisher: '합성 기업의 고정 자체 설비 전력 설정',
          sourceLocation: location,
          accessMethod: 'upload',
          sourceUnit: 'electricity_profile',
          sourceSchemaVersion: ELECTRICITY_PROFILE_METHOD,
          catalogSourceId: null,
        },
        rights: {
          evidenceLocation: 'document:synthetic-company-electricity-policy:1',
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
            '합성 기업의 자체 설비 참고 시나리오입니다. 실제 고객 계량·계약·전력 지급을 확인한 자료가 아닙니다.',
          restrictions: ['SYNTHETIC_ONLY'],
        },
      },
      fields: {
        obtainedBy: 'estimated',
        method: ELECTRICITY_PROFILE_METHOD,
        population: body.serviceId,
        measurementBoundary: canonicalJson({
          caseRevisionId: body.caseRevisionId,
          evaluationRunId: body.evaluationRunId,
          evaluationFingerprint: body.evaluationFingerprint,
          alternativeRevisionId: body.alternativeRevisionId,
        }),
        originalUnit: 'electricity_profile',
        completeness: 'complete',
        missingScope: null,
        referenceRevisionId: null,
        syntheticDependency: true,
      },
    })
    for (const [evidence, contextForEvidence, applicabilityId] of [
      [profile, context, ids.profileApplicability],
      [tariff, { scope: 'public' as const }, ids.tariffApplicability],
    ] as const) {
      let index = 0
      await new RecordEnterpriseApplicability({
        ...this.deps.evidence,
        clock: { now: () => c.now.toISOString() },
        ids: { next: () => (++index === 1 ? applicabilityId : this.deps.evidence.ids.next()) },
      }).execute(
        c.actor,
        context,
        {
          evidenceContext: contextForEvidence,
          evidenceRevisionId: evidence.id,
          target: {
            type: 'business_service',
            entityId: body.serviceId,
            revisionId: body.serviceRevisionId,
          },
          status: 'approximate',
          reviewedAs: 'general_reference',
          differences: ['합성 계량·요금 선택·배부 가정', '과거 요금·지역 적용·조정·세금 미확인'],
          reason: body.adoption.reason,
        },
        tx,
      )
    }
    const prepared = await this.readInSnapshot(c, input, tx, 'process')
    if (!prepared) throw new PlatformError('INTEGRITY_VIOLATION')
    return prepared
  }
}
