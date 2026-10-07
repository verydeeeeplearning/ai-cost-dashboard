import { describe, expect, it, vi } from 'vitest'
import { ListEnterpriseRequiredEvidence } from '@/application/enterprise/use-cases/list-required-evidence'
import type { ReadEnterpriseEvidenceState } from '@/application/enterprise/use-cases/read-evidence-state'
import type { EnterpriseFixedEvidenceView } from '@/application/enterprise/dtos/evidence'
import { PlatformError } from '@/application/platform/platform-errors'
import { ENTERPRISE_SOURCE_USES } from '@/domain/enterprise/source-rights'
import { ReviewEnterprisePublicReference } from '@/application/enterprise/use-cases/review-public-reference'
import type {
  EnterprisePublicEvidenceReader,
  EnterprisePublicReference,
} from '@/application/enterprise/ports/public-evidence-reader'
import { ReviewEnterpriseDocumentExtraction } from '@/application/enterprise/use-cases/review-document-extraction'
import type { EnterpriseDocumentExtraction } from '@/application/enterprise/ports/document-extraction'
import { requireEnterpriseAccess } from '@/application/enterprise/access'
import { enterpriseEvidenceDataReference } from '@/application/enterprise/evidence-access'
import { gapActor, gapScope, gapNode } from '../../../support/enterprise-evidence-gap'
import {
  evidenceSource,
  evidenceRevision,
  evidenceCapture,
  evidenceRights,
  evidenceId,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'

function setup() {
  const query = {
    ref: gapNode().ref,
    targetRevisionId: evidenceId(16000),
    applicabilityScope: 'organization' as const,
  }
  const view: EnterpriseFixedEvidenceView = {
    fixed: {
      source: evidenceSource,
      evidence: { ...evidenceRevision, completeness: 'complete' },
      capture: evidenceCapture,
      rights: evidenceRights,
      applicability: {
        id: query.ref.applicabilityRevisionId,
        entityId: evidenceId(16001),
        revisionNo: 1,
        parentRevisionId: null,
        schemaVersion: 1,
        payloadHash: 'b'.repeat(64),
        createdAt: EVIDENCE_TIME,
        createdBy: gapActor.userId,
        context: evidenceSource.context,
        evidenceContext: evidenceSource.context,
        evidenceRevisionId: evidenceRevision.id,
        target: {
          type: 'business_service',
          entityId: evidenceId(16002),
          revisionId: query.targetRevisionId,
        },
        status: 'exact',
        reviewedAs: 'general_reference',
        differences: [],
        reason: '합성 고정 근거',
        reviewerId: gapActor.userId,
        reviewedAt: EVIDENCE_TIME,
      },
    },
    current: {
      state: 'available',
      rightsRevisionId: evidenceRights.id,
      uses: Object.fromEntries(
        ENTERPRISE_SOURCE_USES.map((use) => [use, { allowed: true as const, reason: null }]),
      ) as EnterpriseFixedEvidenceView['current']['uses'],
      newAdoptionAllowed: true,
      reproduction: 'stored',
      reasonCode: null,
      replacementRevisionId: null,
      checkedAt: EVIDENCE_TIME,
    },
    syntheticDependency: true,
  }
  const execute = vi.fn<ReadEnterpriseEvidenceState['execute']>(async () => view)
  const currentAccess = { requireReadAccess: vi.fn(async () => gapActor) }
  const needs = new ListEnterpriseRequiredEvidence({
    evidence: { execute } as unknown as ReadEnterpriseEvidenceState,
    currentAccess,
  })
  const requirement = {
    key: 'quality',
    question: '모집단은 확인됐나요?',
    ownerRole: '검토자',
    missingReason: '근거 미입수',
    requiredFields: ['population'],
    fixed: query,
    disposition: 'required' as const,
    supportedZero: true,
  }
  return { view, execute, currentAccess, needs, requirement }
}
describe('evidence-gap: 필요 근거의 현재 제한과 공개·추출 권한', () => {
  it.each(['unavailable', 'withdrawn', 'superseded', 'access_restricted'] as const)(
    '%s를 금액이나 근거 있는 0으로 승격하지 않는다',
    async (state) => {
      const f = setup()
      f.execute.mockResolvedValue({
        ...f.view,
        current: { ...f.view.current, state, newAdoptionAllowed: false },
      })
      const [row] = await f.needs.execute(gapActor, gapScope, [f.requirement])
      expect(row).toMatchObject({
        status:
          state === 'unavailable'
            ? 'unknown'
            : state === 'access_restricted'
              ? 'restricted'
              : 'withdrawn',
        supportedZero: false,
      })
      expect(row).not.toHaveProperty('amount')
      if (state === 'access_restricted') expect(row?.reference).toBeNull()
    },
  )
  it.each(['denied', 'unconfirmed'] as const)(
    'read %s는 원천 식별자 노출과 미확정을 구분한다',
    async (reason) => {
      const f = setup()
      f.execute.mockResolvedValue({
        ...f.view,
        current: {
          ...f.view.current,
          newAdoptionAllowed: false,
          uses: {
            ...f.view.current.uses,
            read: { allowed: false, reason },
          },
        },
      })
      const [row] = await f.needs.execute(gapActor, gapScope, [f.requirement])
      expect(row?.status).toBe(reason === 'denied' ? 'restricted' : 'unknown')
      expect(row?.reference === null).toBe(reason === 'denied')
      expect(row?.supportedZero).toBe(false)
    },
  )
  it.each([new Error('reader failed'), new PlatformError('INTEGRITY_VIOLATION')])(
    '예상 밖 오류는 제한된 정상 응답으로 숨기지 않는다: %s',
    async (error) => {
      const f = setup()
      f.execute.mockRejectedValue(error)
      await expect(f.needs.execute(gapActor, gapScope, [f.requirement])).rejects.toBe(error)
    },
  )
  it('응답 직전 현재 접근 회수는 근거 있는 0 표시도 반환하지 않는다', async () => {
    const f = setup()
    f.currentAccess.requireReadAccess
      .mockResolvedValueOnce(gapActor)
      .mockRejectedValueOnce(new PlatformError('FORBIDDEN'))
    await expect(f.needs.execute(gapActor, gapScope, [f.requirement])).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })
  it('사용 가능한 고정 근거만 supportedZero를 표시하며 계산값을 만들지 않는다', async () => {
    const f = setup(),
      [row] = await f.needs.execute(gapActor, gapScope, [f.requirement])
    expect(row).toMatchObject({
      status: 'available',
      supportedZero: true,
      reference: { publisher: evidenceSource.publisher },
    })
    expect(row).not.toHaveProperty('amount')
  })
  it.each(['latest', 'CURRENT', 'head'])(
    '공개 포인터 %s는 고정 참고로 읽지 않는다',
    async (revisionId) => {
      const reader = { readFixed: vi.fn<EnterprisePublicEvidenceReader['readFixed']>() }
      await expect(
        new ReviewEnterprisePublicReference(reader).execute(
          { kind: 'exchange_rate', revisionId, currency: 'USD' },
          'exchange_reference',
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
      expect(reader.readFixed).not.toHaveBeenCalled()
    },
  )
  it('공개 환율 참고는 미확정 이용권을 유지하고 불일치 목적·미등록 개정을 거부한다', async () => {
    const reference: EnterprisePublicReference = {
      kind: 'exchange_rate',
      revisionId: 'fx-fixed-synthetic',
      itemId: 'USD',
      sourceKind: 'public_statistics',
      sourceLocation: 'document:synthetic-fx',
      asOf: EVIDENCE_TIME,
      timestamps: {
        retrievedAt: null,
        measuredAt: null,
        effectiveAt: EVIDENCE_TIME,
        publishedAt: null,
      },
      normalizedHash: 'a'.repeat(64),
      parserVersion: 'fixture/1',
      rawBytesHash: null,
      syntheticDependency: false,
      rights: 'unconfirmed',
      coverage: 'partial',
      missingScope: '권한 시험용 합성 port 응답',
      conditions: {},
      values: { USD: '1400' },
    }
    const reader = {
      readFixed: vi.fn<EnterprisePublicEvidenceReader['readFixed']>(async () => reference),
    }
    const review = new ReviewEnterprisePublicReference(reader),
      request = {
        kind: 'exchange_rate' as const,
        revisionId: reference.revisionId,
        currency: 'USD',
      }
    expect(await review.execute(request, 'exchange_reference')).toMatchObject({
      reference,
      publicationAllowed: false,
      adoption: 'manual_reference_only',
    })
    await expect(review.execute(request, 'cost_reference')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    })
    reader.readFixed.mockResolvedValue(null)
    await expect(review.execute(request, 'exchange_reference')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    })
  })
  it('문서 배치 미확정은 수동 검토를 요구하고 process 거부 때 extractor를 호출하지 않는다', async () => {
    const extraction: EnterpriseDocumentExtraction = {
      status: 'manual_review_required',
      rawBytesHash: 'a'.repeat(64),
      normalizationHash: null,
      parserVersion: 'fixture/1',
      mappingVersion: 'fixture/1',
      columns: [],
      rows: [],
      completeness: 'unknown',
      rejectedRows: [],
      reasonCode: 'LAYOUT_UNCONFIRMED',
    }
    const currentRights = { requireCurrentRights: vi.fn(async () => evidenceRights) },
      extractor = { extract: vi.fn(async () => extraction) }
    const review = new ReviewEnterpriseDocumentExtraction({
      currentRights,
      extractor,
      clock: { now: () => EVIDENCE_TIME },
    })
    const input = {
      bytes: new Uint8Array([1]),
      mimeType: 'application/pdf',
      expectedColumns: ['cost'],
      mappingVersion: 'fixture/1',
      coverage: { capturedPages: 1, totalPages: null },
    }
    expect(await review.execute(evidenceSource.context, evidenceSource.id, input)).toMatchObject({
      requiredAction: 'review_layout',
      automaticAdoptionAllowed: false,
    })
    extractor.extract.mockClear()
    currentRights.requireCurrentRights.mockRejectedValue(new PlatformError('VALIDATION_BLOCKED'))
    await expect(
      review.execute(evidenceSource.context, evidenceSource.id, input),
    ).rejects.toMatchObject({ code: 'VALIDATION_BLOCKED' })
    expect(extractor.extract).not.toHaveBeenCalled()
  })
  it('any_permission 행동은 조직 권한으로 검사하고 verified_email 행동은 전사 읽기로 대신 허용하지 않는다', () => {
    expect(() =>
      requireEnterpriseAccess(gapActor, gapScope.organizationId, 'public_link.revoke'),
    ).not.toThrow()
    expect(() =>
      requireEnterpriseAccess(
        { ...gapActor, verifiedEmail: 'synthetic@example.invalid' },
        gapScope.organizationId,
        'invitation.accept',
      ),
    ).toThrow(PlatformError)
    expect(
      enterpriseEvidenceDataReference(evidenceSource.context, 'user_assumption'),
    ).toMatchObject({ kind: 'organization', dataKind: 'organization_reference' })
  })
})
