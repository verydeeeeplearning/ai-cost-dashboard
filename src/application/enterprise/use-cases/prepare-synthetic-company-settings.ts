import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import { recordAuditEvent } from '@/application/platform/audit-recorder'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { assertEnterpriseScope, assertEnterpriseUuid } from '@/domain/enterprise/context'
import { assertEnterpriseWriterEnabled, type EnterpriseCapabilities } from '../capabilities'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { EnterpriseDecisions } from './decisions'
import type {
  EnterpriseObservationUnitOfWork,
  ObservationReadPorts,
  ObservationTransactionalPorts,
} from '../ports/observation-unit-of-work'
import type {
  SyntheticCompanyProfileReader,
  SyntheticCompanySettingsCodec,
} from '../ports/synthetic-company-profiles'
import type {
  SyntheticCompanySelection,
  SyntheticCompanyProfile,
  SyntheticCompanySettingsView,
} from '../dtos/synthetic-company-settings'
import { ReviseEnterpriseEvidence } from './revise-evidence'
import { ReviewEnterpriseSourceRights } from './review-source-rights'
import { ChangeEnterpriseEvidenceState } from './change-evidence-state'
import { RecordEnterpriseEvidence } from './record-evidence'
import { ManageSyntheticCommercialBinding } from './manage-synthetic-commercial-binding'
import { enterpriseRevisionHash } from '../revision-hash'
import { SYNTHETIC_COMPANY_PIPELINE_SLOT } from '../ports/synthetic-company-registry'

const purpose = 'synthetic-company-fixed-execution-configuration/1'
function settingsBoundary(selection: SyntheticCompanySelection, profile: SyntheticCompanyProfile) {
  return canonicalJson({
    ...selection,
    definitionRevisionId: profile.commercial.definitionRevisionId,
    commercialPeriod: profile.commercial.period,
    commercialUnit: profile.commercial.unit,
  })
}
export interface SyntheticCompanySettingsDependencies {
  readonly unitOfWork: EnterpriseObservationUnitOfWork
  readonly evidence: EnterpriseEvidenceCommandDependencies
  readonly decisions: Pick<EnterpriseDecisions, 'readDecisionEvaluationInSnapshot'>
  readonly profiles: SyntheticCompanyProfileReader
  readonly codec: SyntheticCompanySettingsCodec
  readonly capabilities: EnterpriseCapabilities
  readonly requestNow?: () => Date
}
export class PrepareSyntheticCompanySettings {
  constructor(private readonly deps: SyntheticCompanySettingsDependencies) {}
  private async ids(input: SyntheticCompanySelection) {
    const slot = canonicalJson({
      organizationId: input.organizationId,
      dataMode: input.dataMode,
      caseId: input.caseId,
      decisionRecordId: input.decisionRecordId,
      profileKey: input.profileKey,
    })
    const id = async (label: string) => {
      const h = await this.deps.evidence.hasher.sha256Hex(`${purpose}:${slot}:${label}`)
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
    }
    return {
      sourceId: await id('source'),
      sourceRevisionId: await id('source-revision'),
      captureId: await id('capture'),
      captureEntityId: await id('capture-entity'),
      evidenceId: await id('evidence'),
      evidenceEntityId: await id('evidence-entity'),
    }
  }
  private commands(ids: readonly string[], c: RequestContext) {
    let index = 0
    return {
      ...this.deps.evidence,
      clock: { now: () => c.now.toISOString() },
      ids: { next: () => ids[index++] ?? this.deps.evidence.ids.next() },
    }
  }
  private async access(
    c: RequestContext,
    input: SyntheticCompanySelection,
    tx: ObservationReadPorts,
    write: boolean,
  ) {
    assertEnterpriseScope(input)
    if (input.dataMode !== 'demo') throw new PlatformError('ENGINE_VERSION_UNAVAILABLE')
    for (const id of [
      input.caseId,
      input.decisionRecordId,
      input.evaluationRunId,
      input.alternativeRevisionId,
    ])
      assertEnterpriseUuid(id)
    if (
      !/^[a-f0-9]{64}$/.test(input.evaluationFingerprint) ||
      !/^[a-z0-9][a-z0-9._/-]{0,127}$/.test(input.profileKey)
    )
      throw new PlatformError('MALFORMED_REQUEST')
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: write ? 'enterprise.write' : 'enterprise.read',
    })
    const record = await tx.evaluations.getDecisionRecord(input, input.decisionRecordId)
    if (
      !record ||
      record.selectionType !== 'select' ||
      record.evaluationRunId !== input.evaluationRunId ||
      record.selectedAlternativeRevisionId !== input.alternativeRevisionId
    )
      throw new PlatformError('NOT_FOUND')
    const evaluated = await this.deps.decisions.readDecisionEvaluationInSnapshot(
      c,
      { scope: input, caseId: input.caseId, evaluationRunId: input.evaluationRunId },
      tx,
      write ? 'process' : 'read',
    )
    const revision = await tx.cases.getRevision(input, record.caseRevisionId)
    if (
      !revision ||
      revision.entityId !== input.caseId ||
      evaluated.caseRevisionId !== record.caseRevisionId ||
      evaluated.document.fingerprint !== input.evaluationFingerprint
    )
      throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    if (revision.targets.length !== 1 || revision.targets[0]?.type !== 'service')
      throw new PlatformError(
        'VALIDATION_REQUIRED',
        'SYNTHETIC_COMPANY_SINGLE_SERVICE_TARGET_REQUIRED',
      )
    if (write) {
      const current = await tx.evaluations.getCurrentDecisionRecord(input, input.caseId),
        head = await tx.cases.getById(input, input.caseId)
      if (
        current?.id !== record.id ||
        head?.currentRevisionId !== record.caseRevisionId ||
        head.archivedAt !== null
      )
        throw new PlatformError('STALE_REVISION')
    }
    return revision.targets[0].serviceId
  }
  private async profile(
    c: RequestContext,
    input: SyntheticCompanySelection,
    tx: ObservationReadPorts,
    serviceId: string,
    prepared?: SyntheticCompanyProfile,
  ): Promise<SyntheticCompanyProfile> {
    const profile = prepared ?? (await this.deps.profiles.get(c, input, tx))
    if (profile.key !== input.profileKey || profile.serviceId !== serviceId)
      throw new PlatformError('NOT_FOUND')
    const definitions = profile.coverage.definitionRevisionIds
    if (
      !definitions.length ||
      new Set(definitions.map((id) => id.toLowerCase())).size !== definitions.length ||
      !/^[1-9][0-9]{0,17}$/.test(profile.coverage.targetCount)
    )
      throw new PlatformError('VALIDATION_FAILED')
    for (const id of [...definitions, profile.commercial.definitionRevisionId]) {
      const definition = await tx.measurements.getOutcomeDefinition(input, id)
      if (!definition || definition.serviceId !== serviceId) throw new PlatformError('NOT_FOUND')
    }
    for (const m of profile.monitors) {
      if (
        m.organizationId !== input.organizationId ||
        m.dataMode !== input.dataMode ||
        m.serviceId !== serviceId ||
        m.targetRevisionId !== input.evaluationRunId ||
        m.cohort.populationId !== profile.coverage.populationId ||
        m.cohort.cohortId !== profile.coverage.cohortId ||
        canonicalJson([...m.cohort.definitionRevisionIds].sort()) !==
          canonicalJson([...definitions].sort())
      )
        throw new PlatformError('COMPARISON_SCOPE_MISMATCH')
    }
    return profile
  }
  async readInSnapshot(
    c: RequestContext,
    input: SyntheticCompanySelection,
    tx: ObservationReadPorts,
    process = false,
  ): Promise<SyntheticCompanySettingsView | null> {
    await this.access(c, input, tx, process)
    const ids = await this.ids(input),
      context = {
        scope: 'organization' as const,
        organizationId: input.organizationId,
        dataMode: input.dataMode,
      }
    const identity = await tx.evidence.getSource(context, ids.sourceId)
    if (!identity) return null
    const source = await tx.evidence.getSourceRevision(context, ids.sourceRevisionId),
      evidence = await tx.evidence.getEvidence(context, ids.evidenceId),
      control = await tx.evidence.getSourceControl(context, ids.sourceRevisionId)
    if (
      !source ||
      !evidence ||
      identity.currentRevisionId !== source.id ||
      identity.generation !== 1 ||
      source.sourceKind !== 'synthetic_fixture' ||
      source.sourceSchemaVersion !== purpose ||
      evidence.method !== purpose ||
      evidence.sourceRevisionId !== source.id ||
      !evidence.provenance.syntheticDependency
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    if (!control || control.state !== 'available')
      throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    await tx.evidence.requireCurrentRights(
      context,
      source.id,
      process ? ['read', 'store', 'process', 'internal_report'] : ['read'],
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
      capture.sourceRevisionId !== source.id ||
      capture.storage.kind !== 'native'
    )
      throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
    if (
      (await enterpriseRevisionHash(evidence, this.deps.evidence.hasher)) !==
        evidence.payloadHash ||
      (await enterpriseRevisionHash(source, this.deps.evidence.hasher)) !== source.payloadHash ||
      (await enterpriseRevisionHash(capture, this.deps.evidence.hasher)) !== capture.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if ((await this.deps.evidence.hasher.sha256Hex(text)) !== capture.capture.rawBytesHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    let raw: unknown
    try {
      raw = JSON.parse(text)
    } catch {
      throw new PlatformError('INTEGRITY_VIOLATION')
    }
    const settings = this.deps.codec.parse(raw)
    const {
      format,
      version,
      purpose: storedPurpose,
      syntheticDependency,
      profile,
      profileHash,
      commercialFeed,
      preparedAt,
      ...pin
    } = settings
    void format
    void version
    void storedPurpose
    void syntheticDependency
    if (
      canonicalJson(pin) !== canonicalJson(input) ||
      (preparedAt !== undefined && preparedAt !== evidence.createdAt) ||
      (await this.deps.evidence.hasher.sha256Hex(canonicalJson(profile))) !== profileHash ||
      commercialFeed.organizationId !== input.organizationId ||
      commercialFeed.dataMode !== input.dataMode ||
      commercialFeed.serviceId !== profile.serviceId ||
      commercialFeed.definitionRevisionId !== profile.commercial.definitionRevisionId ||
      canonicalJson(commercialFeed.period) !== canonicalJson(profile.commercial.period) ||
      commercialFeed.unit !== profile.commercial.unit ||
      evidence.population !== profile.serviceId ||
      ![canonicalJson(input), settingsBoundary(input, profile)].includes(
        evidence.measurementBoundary ?? '',
      )
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const mapping = await tx.evidence.getEvidence(context, commercialFeed.mappingRevisionId)
    if (
      !mapping ||
      mapping.payloadHash !== commercialFeed.mappingHash ||
      mapping.sourceRevisionId !== commercialFeed.sourceRevisionId ||
      mapping.method !== commercialFeed.mappingPurpose ||
      mapping.population !== profile.serviceId ||
      mapping.originalUnit !== commercialFeed.unit ||
      mapping.measurementBoundary !==
        canonicalJson({
          definitionRevisionId: commercialFeed.definitionRevisionId,
          period: commercialFeed.period,
        }) ||
      (await enterpriseRevisionHash(mapping, this.deps.evidence.hasher)) !== mapping.payloadHash ||
      !mapping.provenance.syntheticDependency
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const commercialControl = await tx.evidence.getSourceControl(
      context,
      commercialFeed.sourceRevisionId,
    )
    if (commercialControl?.state !== 'available') throw new PlatformError('EVIDENCE_ACCESS_REVOKED')
    await tx.evidence.requireCurrentRights(
      context,
      commercialFeed.sourceRevisionId,
      process ? ['read', 'store', 'process', 'internal_report'] : ['read'],
      c.now.toISOString(),
    )
    if (
      !(await tx.evidence.readCaptureBytes(context, mapping.captureRevisionId, c.now.toISOString()))
    )
      throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
    return {
      sourceRevisionId: source.id,
      evidenceRevisionId: evidence.id,
      evidenceHash: evidence.payloadHash,
      settings,
    }
  }
  async read(c: RequestContext, input: SyntheticCompanySelection) {
    const initial = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.readInSnapshot(c, input, tx),
    )
    const fresh = { ...c, now: this.deps.requestNow?.() ?? new Date() }
    const current = await this.deps.unitOfWork.readSnapshot((tx) =>
      this.readInSnapshot(fresh, input, tx),
    )
    if (canonicalJson(initial) !== canonicalJson(current)) throw new PlatformError('STALE_REVISION')
    return current
  }
  async hasStored(input: SyntheticCompanySelection, tx: ObservationReadPorts) {
    const ids = await this.ids(input)
    return (
      (await tx.evidence.getSource(
        { scope: 'organization', organizationId: input.organizationId, dataMode: input.dataMode },
        ids.sourceId,
      )) !== null
    )
  }
  async authorizeReplay(
    c: RequestContext,
    input: SyntheticCompanySelection,
    tx: ObservationTransactionalPorts,
  ) {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    const stored = await this.readInSnapshot(c, input, tx, true)
    if (!stored) throw new PlatformError('NOT_FOUND')
    const profile = await this.profile(c, input, tx, stored.settings.profile.serviceId)
    const { usagePlan: _usagePlan, ...legacyProfile } = profile
    void _usagePlan
    const compatibleProfile =
      stored.settings.profile.usagePlan === undefined ? legacyProfile : profile
    if (
      (await this.deps.evidence.hasher.sha256Hex(canonicalJson(compatibleProfile))) !==
      stored.settings.profileHash
    )
      throw new PlatformError('IDEMPOTENCY_KEY_REUSED')
    for (const monitor of profile.monitors) {
      if (!tx.decisionMonitors?.requireRegistered)
        throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      await tx.decisionMonitors.requireRegistered(c, monitor)
    }
  }
  async prepare(
    c: RequestContext,
    input: SyntheticCompanySelection,
    transaction?: ObservationTransactionalPorts,
  ): Promise<SyntheticCompanySettingsView> {
    assertEnterpriseWriterEnabled(this.deps.capabilities, 'decisions')
    const work = async (tx: ObservationTransactionalPorts) => {
      const serviceId = await this.access(c, input, tx, true),
        ids = await this.ids(input)
      if (!tx.syntheticCompanyRegistry) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
      await tx.syntheticCompanyRegistry.lock(input, SYNTHETIC_COMPANY_PIPELINE_SLOT)
      await tx.syntheticCompanyRegistry.lock(input, ids.sourceId, input.caseId)
      const existing = await this.readInSnapshot(c, input, tx, true)
      if (existing) {
        await this.authorizeReplay(c, input, tx)
        return existing
      }
      const prepared = await this.deps.profiles.prepare?.(c, input, tx)
      const profile = await this.profile(c, input, tx, serviceId, prepared)
      const commandDeps = { ...this.deps.evidence, clock: { now: () => c.now.toISOString() } }
      const context = {
          scope: 'organization' as const,
          organizationId: input.organizationId,
          dataMode: input.dataMode,
        },
        location = `document:synthetic-company-settings:${ids.sourceId}`
      const { source } = await new ReviseEnterpriseEvidence(
        this.commands([ids.sourceId, ids.sourceRevisionId], c),
      ).execute(
        c.actor,
        context,
        {
          sourceId: null,
          expected: { revisionId: null, generation: 0 },
          correction: null,
          fields: {
            sourceKind: 'synthetic_fixture',
            publisher: '합성 기업의 고정 실행 설정',
            sourceLocation: location,
            accessMethod: 'upload',
            sourceUnit: 'configuration',
            sourceSchemaVersion: purpose,
            catalogSourceId: null,
          },
        },
        tx,
      )
      const rights = await new ReviewEnterpriseSourceRights(commandDeps).execute(
        c.actor,
        context,
        source.id,
        {
          evidenceLocation: 'document:synthetic-company-settings-internal-policy',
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
          attribution: '고정 합성 설정입니다. 실제 고객 연결·배포·구매를 뜻하지 않습니다.',
          restrictions: ['SYNTHETIC_ONLY'],
        },
        { revisionId: null, generation: 0 },
        tx,
      )
      await new ChangeEnterpriseEvidenceState(commandDeps).execute(
        c.actor,
        context,
        source.id,
        { state: 'available', reasonCode: 'SYNTHETIC_COMPANY_PREPARED' },
        { revisionId: null, generation: 0 },
        tx,
      )
      const commercialFeed = await new ManageSyntheticCommercialBinding(commandDeps).prepare(
        c,
        {
          scope: { organizationId: input.organizationId, dataMode: input.dataMode },
          serviceId,
          ...profile.commercial,
        },
        tx,
      )
      for (const monitor of profile.monitors) {
        if (!tx.decisionMonitors) throw new PlatformError('UNSUPPORTED_SCHEMA_VERSION')
        await tx.decisionMonitors.register(c, monitor)
      }
      const settings = this.deps.codec.parse({
          ...input,
          preparedAt: c.now.toISOString(),
          format: 'ai-cost-dashboard/synthetic-company-settings',
          version: 1,
          purpose: 'synthetic_company_fixed_execution_configuration',
          syntheticDependency: true,
          profile,
          profileHash: await this.deps.evidence.hasher.sha256Hex(canonicalJson(profile)),
          commercialFeed,
        }),
        text = canonicalJson(settings),
        bytes = new TextEncoder().encode(text),
        rawBytesHash = await this.deps.evidence.hasher.sha256Hex(text)
      const { evidence } = await new RecordEnterpriseEvidence(
        this.commands(
          [ids.captureId, ids.captureEntityId, ids.evidenceId, ids.evidenceEntityId],
          c,
        ),
      ).execute(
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
            method: purpose,
            population: serviceId,
            measurementBoundary: settingsBoundary(input, profile),
            originalUnit: 'configuration',
            completeness: 'complete',
            missingScope: null,
            referenceRevisionId: null,
            syntheticDependency: true,
          },
        },
        bytes,
        tx,
      )
      await this.access(c, input, tx, true)
      await recordAuditEvent(
        c,
        {
          organizationId: input.organizationId,
          action: 'enterprise.evidence.recorded',
          targetId: evidence.entityId,
          beforeRevisionId: null,
          afterRevisionId: evidence.id,
          details: {
            revisionId: evidence.id,
            generation: 1,
            dataMode: input.dataMode,
            reasonCode: 'SYNTHETIC_COMPANY_PREPARED',
          },
        },
        tx.audit,
      )
      return {
        sourceRevisionId: source.id,
        evidenceRevisionId: evidence.id,
        evidenceHash: evidence.payloadHash,
        settings,
      }
    }
    return transaction ? work(transaction) : this.deps.unitOfWork.writeSnapshot(work)
  }
}
