import type {
  EnterpriseSourceRightsRevision,
  EnterpriseSourceUse,
} from '@/domain/enterprise/source-rights'
import type {
  EnterpriseApplicabilityRevision,
  EnterpriseEvidenceCaptureRevision,
  EnterpriseEvidenceContext,
  EnterpriseEvidenceRevision,
  EnterpriseEvidenceSourceRevision,
  EnterpriseFixedEvidenceBinding,
  EnterpriseSourceControl,
  EnterpriseSourceIdentity,
  EnterpriseSourceStateRevision,
} from '@/domain/enterprise/evidence-source'

/** 신규 평가·보고·측정 확정은 서버가 읽은 현재 권리를 사용한다. 클라이언트 allowed 라벨은 입력이 아니다. */
export interface EnterpriseCurrentRightsReader {
  requireCurrentRights(
    context: EnterpriseEvidenceContext,
    sourceRevisionId: string,
    uses: readonly EnterpriseSourceUse[],
    at: string,
  ): Promise<EnterpriseSourceRightsRevision>
}
export interface EnterpriseEvidenceRepository extends EnterpriseCurrentRightsReader {
  insertSource(source: EnterpriseSourceIdentity): Promise<void>
  getSource(
    context: EnterpriseEvidenceContext,
    sourceId: string,
  ): Promise<EnterpriseSourceIdentity | null>
  getSourceRevision(
    context: EnterpriseEvidenceContext,
    revisionId: string,
  ): Promise<EnterpriseEvidenceSourceRevision | null>
  saveSourceRevision(
    context: EnterpriseEvidenceContext,
    input: {
      readonly revision: EnterpriseEvidenceSourceRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
  getSourceControl(
    context: EnterpriseEvidenceContext,
    sourceRevisionId: string,
  ): Promise<EnterpriseSourceControl | null>
  getRightsRevision(
    context: EnterpriseEvidenceContext,
    revisionId: string,
  ): Promise<EnterpriseSourceRightsRevision | null>
  saveRightsRevision(
    context: EnterpriseEvidenceContext,
    input: {
      readonly revision: EnterpriseSourceRightsRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
  getSourceState(
    context: EnterpriseEvidenceContext,
    revisionId: string,
  ): Promise<EnterpriseSourceStateRevision | null>
  saveSourceState(
    context: EnterpriseEvidenceContext,
    input: {
      readonly revision: EnterpriseSourceStateRevision
      readonly expectedRevisionId: string | null
      readonly expectedGeneration: number
    },
  ): Promise<boolean>
  insertCapture(
    revision: EnterpriseEvidenceCaptureRevision,
    rawBytes: Uint8Array | null,
  ): Promise<void>
  getCapture(
    context: EnterpriseEvidenceContext,
    revisionId: string,
  ): Promise<EnterpriseEvidenceCaptureRevision | null>
  insertEvidence(revision: EnterpriseEvidenceRevision): Promise<void>
  getEvidence(
    context: EnterpriseEvidenceContext,
    revisionId: string,
  ): Promise<EnterpriseEvidenceRevision | null>
  insertApplicability(revision: EnterpriseApplicabilityRevision): Promise<void>
  /** 과거 고정 자료를 읽는다. 현재 권리·철회 상태로 고정 내용을 바꾸지 않는다. */
  readFixedEvidenceBinding(
    context: EnterpriseEvidenceContext,
    evidenceRevisionId: string,
    applicabilityId: string,
    targetRevisionId: string,
  ): Promise<EnterpriseFixedEvidenceBinding | null>
  readCaptureBytes(
    context: EnterpriseEvidenceContext,
    captureRevisionId: string,
    at: string,
  ): Promise<Uint8Array | null>
}
