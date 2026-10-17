import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import type { RequestContext } from '@/application/platform/request-context'
import type { EnterpriseEvidenceCommandDependencies } from '../evidence-command'
import type { ObservationTransactionalPorts } from '../ports/observation-unit-of-work'
import type { EnterpriseReadPorts } from '../ports/enterprise-unit-of-work'
import type {
  FixedSyntheticCloudGpuProfile,
  PublicGpuFromProfileInput,
  PublicGpuProfileCandidateDto,
  PublicGpuPreviewDto,
} from '../dtos/public-gpu-profile'
import type { EnterprisePeriod } from '@/domain/enterprise/context'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type { Hasher } from '@/application/ports/hasher'
import { evidenceOrganizationContext } from '../evidence-access'
import { prepareElectricityEvidence } from '../prepare-electricity-evidence'
import type { PreparePublicGpuReference } from './prepare-public-gpu-reference'
import { RecordEnterpriseApplicability } from './record-applicability'

export const COMPANY_CLOUD_GPU_PROFILE_METHOD = 'synthetic-company-cloud-gpu-profile/1'
interface FixedGpuReadDeps {
  hasher: Hasher
  codec: { decode(value: unknown): FixedSyntheticCloudGpuProfile }
  profile: (
    input: PublicGpuFromProfileInput & { period: EnterprisePeriod },
  ) => readonly PublicGpuProfileCandidateDto[]
  readReference: (
    c: RequestContext,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report',
  ) => Promise<{ id: string; payloadHash: string } | null>
}
async function profileId(hasher: Hasher, input: PublicGpuFromProfileInput) {
  const h = await hasher.sha256Hex(
    canonicalJson({ method: COMPANY_CLOUD_GPU_PROFILE_METHOD, input }),
  )
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
/** 명시한 회사 청구 설정을 E02 원문으로 고정합니다. 가격·처리 용량·실적을 추정하지 않습니다. */
export class PrepareSyntheticCloudGpuProfile {
  constructor(
    private readonly deps: {
      evidence: EnterpriseEvidenceCommandDependencies
      reader: {
        readInSnapshot(
          c: RequestContext,
          input: PublicGpuFromProfileInput,
          tx: EnterpriseReadPorts,
        ): Promise<PublicGpuPreviewDto>
      }
      source: PreparePublicGpuReference
      codec: { decode(value: unknown): FixedSyntheticCloudGpuProfile }
      profile: (
        input: PublicGpuFromProfileInput & { period: EnterprisePeriod },
      ) => readonly PublicGpuProfileCandidateDto[]
    },
  ) {}
  async id(input: PublicGpuFromProfileInput) {
    return profileId(this.deps.evidence.hasher, input)
  }
  async readFixed(
    c: RequestContext,
    input: PublicGpuFromProfileInput,
    tx: EnterpriseReadPorts,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ) {
    return PrepareSyntheticCloudGpuProfile.readInSnapshot(
      c,
      input,
      tx,
      {
        hasher: this.deps.evidence.hasher,
        codec: this.deps.codec,
        profile: this.deps.profile,
        readReference: (context, ports, use) =>
          this.deps.source.readInSnapshot(context, ports, use),
      },
      purpose,
    )
  }
  static async readInSnapshot(
    c: RequestContext,
    input: PublicGpuFromProfileInput,
    tx: EnterpriseReadPorts,
    deps: FixedGpuReadDeps,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ) {
    const context = evidenceOrganizationContext(input),
      saved = await tx.evidence.getEvidence(context, await profileId(deps.hasher, input))
    if (!saved) return null
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: 'enterprise.read',
      references: [
        { kind: 'organization', organizationId: input.organizationId, dataKind: 'measurement' },
      ],
    })
    const capture = await tx.evidence.getCapture(context, saved.captureRevisionId),
      source = await tx.evidence.getSourceRevision(context, saved.sourceRevisionId)
    if (
      !capture ||
      !source ||
      saved.method !== COMPANY_CLOUD_GPU_PROFILE_METHOD ||
      source.sourceSchemaVersion !== COMPANY_CLOUD_GPU_PROFILE_METHOD ||
      source.sourceKind !== 'synthetic_fixture' ||
      !saved.provenance.syntheticDependency ||
      capture.storage.kind !== 'native'
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    await tx.evidence.requireCurrentRights(
      context,
      source.id,
      ['read', purpose],
      c.now.toISOString(),
    )
    const bytes = await tx.evidence.readCaptureBytes(context, capture.id, c.now.toISOString())
    if (!bytes) throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    if ((await deps.hasher.sha256Hex(text)) !== capture.capture.rawBytesHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const body = deps.codec.decode(JSON.parse(text))
    if (
      body.format !== 'ai-cost-dashboard/synthetic-cloud-gpu-profile' ||
      body.version !== 1 ||
      body.policyVersion !== 'synthetic-company-cloud-gpu/1' ||
      canonicalJson(
        Object.fromEntries(
          Object.keys(input).map((k) => [k, body[k as keyof FixedSyntheticCloudGpuProfile]]),
        ),
      ) !== canonicalJson(input) ||
      body.syntheticDependency !== true
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const revision = await tx.cases.getRevision(input, body.caseRevisionId),
      alternative = await tx.cases.getAlternativeRevision(input, body.alternativeRevisionId)
    const service = revision?.targets.find((t) => t.type === 'service')
    const expected = revision
      ? deps
          .profile({ ...input, period: revision.period })
          .find((v) => v.id === input.profileCandidateId)
      : null
    if (
      !revision ||
      !alternative ||
      revision.entityId !== input.caseId ||
      alternative.caseRevisionId !== revision.id ||
      service?.type !== 'service' ||
      service.serviceId !== body.serviceId ||
      service.serviceRevisionId !== body.serviceRevisionId ||
      !expected ||
      canonicalJson(expected) !== canonicalJson(body.profile)
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const reference = await deps.readReference(c, tx, purpose)
    if (
      !reference ||
      reference.id !== body.referenceEvidence.ref.revisionId ||
      reference.payloadHash !== body.referenceEvidence.payloadHash
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    const binding =
      (await tx.evidence.readFixedEvidenceBinding(
        { scope: 'public' },
        reference.id,
        body.referenceEvidence.ref.applicabilityRevisionId,
        body.serviceRevisionId,
      )) ??
      (await tx.evidence.readFixedEvidenceBinding(
        context,
        reference.id,
        body.referenceEvidence.ref.applicabilityRevisionId,
        body.serviceRevisionId,
      ))
    if (
      !binding ||
      binding.applicability.target.type !== 'business_service' ||
      binding.applicability.target.entityId !== body.serviceId ||
      binding.applicability.status !== 'approximate'
    )
      throw new PlatformError('INTEGRITY_VIOLATION')
    return { body, evidence: { id: saved.id, payloadHash: saved.payloadHash } }
  }
  static async readByEvidence(
    c: RequestContext,
    scope: EnterpriseScope,
    pin: { id: string; payloadHash: string },
    tx: EnterpriseReadPorts,
    deps: FixedGpuReadDeps,
    purpose: 'read' | 'process' | 'internal_report' = 'read',
  ) {
    await tx.currentAccess.requireReadAccess({
      actor: c.actor,
      organizationId: scope.organizationId,
      action: 'enterprise.read',
      references: [
        { kind: 'organization', organizationId: scope.organizationId, dataKind: 'measurement' },
      ],
    })
    const context = evidenceOrganizationContext(scope),
      evidence = await tx.evidence.getEvidence(context, pin.id)
    if (!evidence || evidence.payloadHash !== pin.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    await tx.evidence.requireCurrentRights(
      context,
      evidence.sourceRevisionId,
      ['read', purpose],
      c.now.toISOString(),
    )
    const bytes = await tx.evidence.readCaptureBytes(
      context,
      evidence.captureRevisionId,
      c.now.toISOString(),
    )
    if (!bytes) throw new PlatformError('VALIDATION_BLOCKED', 'SOURCE_RAW_UNAVAILABLE')
    const body = deps.codec.decode(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
    )
    if (body.organizationId !== scope.organizationId || body.dataMode !== scope.dataMode)
      throw new PlatformError('INTEGRITY_VIOLATION')
    const input = {
      organizationId: scope.organizationId,
      dataMode: scope.dataMode,
      caseId: body.caseId,
      evaluationRunId: body.evaluationRunId,
      evaluationFingerprint: body.evaluationFingerprint,
      alternativeRevisionId: body.alternativeRevisionId,
      profileCandidateId: body.profileCandidateId,
    }
    const fixed = await PrepareSyntheticCloudGpuProfile.readInSnapshot(c, input, tx, deps, purpose)
    if (!fixed || fixed.evidence.id !== pin.id || fixed.evidence.payloadHash !== pin.payloadHash)
      throw new PlatformError('INTEGRITY_VIOLATION')
    return fixed
  }
  async prepare(
    c: RequestContext,
    input: PublicGpuFromProfileInput,
    tx: ObservationTransactionalPorts,
  ) {
    const existing = await this.readFixed(c, input, tx, 'process')
    if (existing) return existing
    const preview = await this.deps.reader.readInSnapshot(c, input, tx),
      candidate = preview.candidates.find((v) => v.id === input.profileCandidateId)
    if (!candidate || !candidate.available)
      throw new PlatformError(
        'VALIDATION_REQUIRED',
        candidate?.reasonCode ?? preview.reasonCode ?? 'GPU_PROFILE_NOT_READY',
      )
    const reference = await this.deps.source.readInSnapshot(c, tx, 'process')
    if (!reference) throw new PlatformError('VALIDATION_REQUIRED', 'PUBLIC_GPU_CAPTURE_NOT_READY')
    const evaluation = await tx.evaluations.getWorkflowById(input, input.evaluationRunId),
      revision = evaluation ? await tx.cases.getRevision(input, evaluation.caseRevisionId) : null
    const targets = revision?.targets.filter((t) => t.type === 'service') ?? []
    if (!revision || targets.length !== 1 || targets[0]?.type !== 'service')
      throw new PlatformError('VALIDATION_REQUIRED', 'CLOUD_TARGET_AMBIGUOUS')
    const target = targets[0],
      context = evidenceOrganizationContext(input)
    const dataReferences = [
      {
        kind: 'organization' as const,
        organizationId: input.organizationId,
        dataKind: 'measurement' as const,
      },
      { kind: 'public' as const },
    ]
    await tx.currentAccess.requireWriteAccess({
      actor: c.actor,
      organizationId: input.organizationId,
      action: 'enterprise.write',
      references: dataReferences,
    })
    const applicability = await new RecordEnterpriseApplicability({
      ...this.deps.evidence,
      clock: { now: () => c.now.toISOString() },
    }).execute(
      c.actor,
      context,
      {
        evidenceContext: { scope: 'public' },
        evidenceRevisionId: reference.id,
        target: {
          type: 'business_service',
          entityId: target.serviceId,
          revisionId: target.serviceRevisionId,
        },
        status: 'approximate',
        reviewedAs: 'general_reference',
        differences: [
          'AWS Tokyo 공식 인스턴스 가격을 회사 합성 청구 설정에 참고 적용합니다. 실제 고객 견적과 처리 성능은 미확인입니다.',
        ],
        reason: '합성 기업의 명시 클라우드 임대 정책입니다.',
      },
      tx,
    )
    const body: FixedSyntheticCloudGpuProfile = {
      ...input,
      format: 'ai-cost-dashboard/synthetic-cloud-gpu-profile',
      version: 1,
      policyVersion: 'synthetic-company-cloud-gpu/1',
      caseRevisionId: revision.id,
      serviceId: target.serviceId,
      serviceRevisionId: target.serviceRevisionId,
      profile: candidate,
      referenceEvidence: {
        ref: {
          scope: 'public',
          dataType: 'official_price',
          revisionId: reference.id,
          applicabilityRevisionId: applicability.id,
        },
        payloadHash: reference.payloadHash,
      },
      dataReferences,
      syntheticDependency: true,
    }
    const text = canonicalJson(body)
    await prepareElectricityEvidence(c, input, tx, this.deps.evidence, {
      context,
      evidenceId: await this.id(input),
      bytes: new TextEncoder().encode(text),
      rawBytesHash: await this.deps.evidence.hasher.sha256Hex(text),
      source: {
        sourceId: this.deps.evidence.ids.next(),
        revisionId: this.deps.evidence.ids.next(),
        fields: {
          sourceKind: 'synthetic_fixture',
          publisher: '합성 기업 클라우드 운영 시스템',
          sourceLocation: 'document:synthetic-company-cloud-gpu:1',
          accessMethod: 'documented_api',
          sourceUnit: 'instance_hour',
          sourceSchemaVersion: COMPANY_CLOUD_GPU_PROFILE_METHOD,
          catalogSourceId: null,
        },
        rights: {
          evidenceLocation: 'document:synthetic-company-cloud-gpu:1',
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
          attribution: '합성 기업의 명시 청구 설정입니다.',
          restrictions: [
            '실제 사용·처리 용량·고객 계약·확정 세금·전력 추가 원가로 표시하지 않습니다.',
          ],
        },
      },
      mimeType: 'application/json',
      encoding: 'utf-8',
      reasonCode: 'FIXED_CLOUD_GPU_PROFILE_READY',
      fields: {
        obtainedBy: 'reported',
        method: COMPANY_CLOUD_GPU_PROFILE_METHOD,
        population: target.serviceId,
        measurementBoundary: canonicalJson(input),
        originalUnit: 'instance_hour',
        completeness: 'partial',
        missingScope: '실제 청구·재고·처리 용량·지원·네트워크·저장장치·세금 미확인',
        referenceRevisionId: null,
        syntheticDependency: true,
      },
    })
    const result = await this.readFixed(c, input, tx, 'process')
    if (!result) throw new PlatformError('INTEGRITY_VIOLATION')
    return result
  }
}
