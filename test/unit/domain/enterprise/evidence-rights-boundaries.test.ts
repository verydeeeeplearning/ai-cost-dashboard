import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEvidenceContext,
  assertEvidenceLocation,
  assertEnterpriseApplicabilityRevision,
  assertEnterpriseEvidenceRevision,
  assertEnterpriseEvidenceSourceRevision,
  assertSameEvidenceContext,
  type EnterpriseApplicabilityRevision,
  type EnterpriseEvidenceContext,
} from '@/domain/enterprise/evidence-source'
import {
  assertEnterpriseCaptureSpec,
  assertEnterpriseSourceRightsRevision,
  assessEnterpriseCurrentEvidenceUse,
  decideEnterpriseSourceUse,
} from '@/domain/enterprise/source-rights'
import { resolveEnterpriseLineage, type EnterpriseLineageNode } from '@/domain/enterprise/lineage'
import {
  evidenceSource,
  evidenceRevision,
  evidenceCapture,
  evidenceRights,
  evidenceId,
  EVIDENCE_TIME,
} from '../../../support/enterprise-evidence'
import { ORG_ID, SECOND_ORG_ID, USER_ID } from '../../../support/platform-db'

const publicContext = { scope: 'public' as const }
const scope = { organizationId: ORG_ID, dataMode: 'customer' as const }
const organization: EnterpriseEvidenceContext = { scope: 'organization', ...scope }
const target = {
  type: 'commercial_contract' as const,
  entityId: evidenceId(7801),
  revisionId: evidenceId(7802),
}
const applicability: EnterpriseApplicabilityRevision = {
  id: evidenceId(7803),
  entityId: evidenceId(7804),
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: EVIDENCE_TIME,
  createdBy: USER_ID,
  context: organization,
  evidenceContext: publicContext,
  evidenceRevisionId: evidenceId(7805),
  target,
  status: 'exact',
  reviewedAs: 'executed_customer_contract',
  differences: [],
  reason: '로컬 합성 계약 적용 경계',
  reviewerId: USER_ID,
  reviewedAt: EVIDENCE_TIME,
}

describe('E02 원천·권리 입력과 고정 적용 범위의 경계', () => {
  it('정의되지 않은 원천·용도는 현재 이용 허락을 생성하지 않는다', () => {
    expect(() =>
      assertEnterpriseSourceRightsRevision({ ...evidenceRights, sourceKind: 'free' } as never),
    ).toThrow(InvalidInputError)
    expect(() =>
      decideEnterpriseSourceUse(evidenceRights, 'purchase' as never, EVIDENCE_TIME),
    ).toThrow(InvalidInputError)
  })
  it.each([{ evidenceLocation: ' ' }, { attribution: '출'.repeat(4001) }, { restrictions: [''] }])(
    '빈 확인 위치 또는 표현 한도 위반은 권리 확인으로 승격되지 않는다: %j',
    (fields) => {
      expect(() => assertEnterpriseSourceRightsRevision({ ...evidenceRights, ...fields })).toThrow(
        InvalidInputError,
      )
    },
  )
  it('허용된 현재 접근에는 제한을 만들지 않고 명시적 process 거부만 전파한다', () => {
    expect(
      assessEnterpriseCurrentEvidenceUse(evidenceRights, 'read', EVIDENCE_TIME, {
        withdrawn: false,
        accessAllowed: true,
      }),
    ).toMatchObject({ allowed: true, constraints: [] })
    expect(
      assessEnterpriseCurrentEvidenceUse(
        {
          ...evidenceRights,
          permissions: { ...evidenceRights.permissions, process: 'denied' },
        },
        'process',
        EVIDENCE_TIME,
        { withdrawn: false, accessAllowed: true },
      ),
    ).toMatchObject({ allowed: false, constraints: ['denied'] })
  })
  it('알 수 없는 캡처 방식은 거부하고 encoding 미기록은 null로 보존한다', () => {
    expect(() =>
      assertEnterpriseCaptureSpec({ ...evidenceCapture.capture, mode: 'cached' } as never),
    ).toThrow(InvalidInputError)
    const capture = evidenceCapture.capture
    if (capture.mode !== 'stored') throw new Error('저장 fixture 필요')
    expect(() =>
      assertEnterpriseCaptureSpec(
        { ...capture, encoding: null },
        {
          hash: capture.rawBytesHash,
          byteLength: capture.byteLength,
        },
      ),
    ).not.toThrow()
  })
  it('공개 라벨과 다른 조직·자료 모드는 내부 원천 범위를 바꿀 수 없다', () => {
    expect(() => assertEvidenceContext({ scope: 'tenant' } as never)).toThrow(InvalidInputError)
    expect(() => assertEvidenceContext(publicContext, 'telemetry')).toThrow(InvalidInputError)
    expect(() => assertEvidenceContext(organization, 'free' as never)).toThrow(InvalidInputError)
    expect(() =>
      assertSameEvidenceContext(organization, { ...organization, organizationId: SECOND_ORG_ID }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertSameEvidenceContext(organization, { ...organization, dataMode: 'demo' }),
    ).toThrow(InvalidInputError)
  })
  it('불투명 document 위치는 허용하고 query·userinfo가 있는 원문 URL은 거부한다', () => {
    expect(() => assertEvidenceLocation('document:fixed-terms-2026')).not.toThrow()
    for (const location of [
      'https://example.org/evidence?token=synthetic',
      'https://user@example.org/evidence',
      'file:/private',
    ])
      expect(() => assertEvidenceLocation(location)).toThrow(InvalidInputError)
  })
  it('기존 등록부 연결은 공개 source와 existing_catalog 방식이 함께 있어야 한다', () => {
    const source = {
      ...evidenceSource,
      context: publicContext,
      sourceKind: 'official_price' as const,
      accessMethod: 'existing_catalog' as const,
      catalogSourceId: evidenceId(7810),
      sourceLocation: 'https://example.org/price',
    }
    expect(() => assertEnterpriseEvidenceSourceRevision(source)).not.toThrow()
    expect(() =>
      assertEnterpriseEvidenceSourceRevision({ ...source, accessMethod: 'link' }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseEvidenceSourceRevision({ ...source, catalogSourceId: null }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseEvidenceSourceRevision({
        ...evidenceSource,
        catalogSourceId: evidenceId(7810),
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseEvidenceSourceRevision({ ...evidenceSource, publisher: '' }),
    ).toThrow(InvalidInputError)
  })
  it('조직 내부 근거는 공개 reference 개정을 붙이지 못하고 공개 근거만 재사용한다', () => {
    expect(() =>
      assertEnterpriseEvidenceRevision({
        ...evidenceRevision,
        referenceRevisionId: evidenceId(7811),
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseEvidenceRevision({
        ...evidenceRevision,
        context: publicContext,
        provenance: { sourceKind: 'public_benchmark', syntheticDependency: true },
        referenceRevisionId: evidenceId(7811),
      }),
    ).not.toThrow()
  })
  it.each(['method', 'population', 'measurementBoundary'] as const)(
    'measured에는 %s가 빠지면 측정으로 표시할 수 없다',
    (missing) => {
      expect(() =>
        assertEnterpriseEvidenceRevision({
          ...evidenceRevision,
          obtainedBy: 'measured',
          method: '합성 방법',
          population: '합성 표본',
          measurementBoundary: '합성 경계',
          [missing]: null,
        }),
      ).toThrow(InvalidInputError)
    },
  )
  it('측정·부분 자료의 양성 경계는 방법·대상·경계·누락 범위를 유지한다', () => {
    const measured = {
      ...evidenceRevision,
      obtainedBy: 'measured' as const,
      method: '합성 방법',
      population: '합성 표본',
      measurementBoundary: '합성 경계',
      completeness: 'partial' as const,
      missingScope: '미확인 반환 항목',
    }
    expect(() => assertEnterpriseEvidenceRevision(measured)).not.toThrow()
    expect(() => assertEnterpriseEvidenceRevision({ ...measured, missingScope: null })).toThrow(
      InvalidInputError,
    )
    expect(() =>
      assertEnterpriseEvidenceRevision({
        ...measured,
        completeness: 'complete',
        missingScope: null,
      }),
    ).not.toThrow()
  })
  it('공개 참고의 적용 판단은 catalog_reference에만 공개로 저장한다', () => {
    const value = {
      ...applicability,
      context: publicContext,
      reviewedAs: 'general_reference' as const,
      target: { type: 'catalog_reference' as const, revisionId: evidenceId(7812) },
    }
    expect(() => assertEnterpriseApplicabilityRevision(value)).not.toThrow()
    expect(() => assertEnterpriseApplicabilityRevision({ ...value, target })).toThrow(
      InvalidInputError,
    )
  })
  it.each(['executed_customer_contract', 'observed_resource_usage'] as const)(
    '%s의 확정 표시는 고객·정확한 대상·exact 적용만 허용한다',
    (reviewedAs) => {
      const value = {
        ...applicability,
        reviewedAs,
        target: {
          ...target,
          type:
            reviewedAs === 'executed_customer_contract'
              ? ('commercial_contract' as const)
              : ('resource_pool' as const),
        },
      }
      expect(() => assertEnterpriseApplicabilityRevision(value)).not.toThrow()
      expect(() =>
        assertEnterpriseApplicabilityRevision({
          ...value,
          context: { ...organization, dataMode: 'demo' },
        }),
      ).toThrow(InvalidInputError)
      expect(() =>
        assertEnterpriseApplicabilityRevision({ ...value, status: 'approximate' }),
      ).toThrow(InvalidInputError)
      expect(() =>
        assertEnterpriseApplicabilityRevision({
          ...value,
          target: { ...target, type: 'business_service' },
        }),
      ).toThrow(InvalidInputError)
      expect(() =>
        assertEnterpriseApplicabilityRevision({
          ...value,
          context: publicContext,
          target: { type: 'catalog_reference', revisionId: evidenceId(7812) },
        }),
      ).toThrow(InvalidInputError)
    },
  )
})

const publicRef = {
  scope: 'public' as const,
  dataType: 'public_benchmark' as const,
  revisionId: evidenceId(7830),
  applicabilityRevisionId: evidenceId(7831),
}
const rootRef = {
  scope: 'organization' as const,
  ...scope,
  dataType: 'user_assumption' as const,
  revisionId: evidenceId(7832),
  applicabilityRevisionId: evidenceId(7833),
}
const baseNode: EnterpriseLineageNode = {
  ref: rootRef,
  stage: 'report',
  payloadHash: 'a'.repeat(64),
  applicabilityHash: 'b'.repeat(64),
  provenance: { sourceKind: 'user_assumption', syntheticDependency: false },
  rights: [
    { ...evidenceRights, sourceKind: 'user_assumption', sourceRevisionId: rootRef.revisionId },
  ],
  dependencies: [],
}
describe('E02 고정 계보 위조와 감사 관계', () => {
  it.each([
    ['비SHA256', { payloadHash: 'normalized-v1' }],
    ['알 수 없는 단계', { stage: 'current' }],
    [
      '원천 유형 불일치',
      { provenance: { sourceKind: 'public_benchmark', syntheticDependency: false } },
    ],
  ] as const)('%s는 고정 보고 계보를 생성하지 않는다', (_label, change) => {
    expect(() =>
      resolveEnterpriseLineage(
        scope,
        rootRef,
        [{ ...baseNode, ...change } as EnterpriseLineageNode],
        EVIDENCE_TIME,
      ),
    ).toThrow(InvalidInputError)
  })
  it('derived_from 공개 참고는 감사 관계만 남기고 계산 입력을 늘리지 않는다', () => {
    const relation = {
      ref: publicRef,
      payloadHash: 'c'.repeat(64),
      applicabilityHash: 'd'.repeat(64),
      relationship: 'derived_from' as const,
    }
    const result = resolveEnterpriseLineage(
      scope,
      rootRef,
      [{ ...baseNode, dependencies: [relation] }],
      EVIDENCE_TIME,
    )
    expect(result.inputs).toHaveLength(1)
    expect(result.auditRelations[0]?.derivedFrom).toEqual(relation)
  })
  it('타 조직 derived_from 및 정의되지 않은 관계는 보고 계보를 생성하지 않는다', () => {
    const relation = {
      ref: { ...rootRef, organizationId: SECOND_ORG_ID },
      payloadHash: 'c'.repeat(64),
      applicabilityHash: 'd'.repeat(64),
      relationship: 'derived_from' as const,
    }
    expect(() =>
      resolveEnterpriseLineage(
        scope,
        rootRef,
        [{ ...baseNode, dependencies: [relation] }],
        EVIDENCE_TIME,
      ),
    ).toThrow(InvalidInputError)
    expect(() =>
      resolveEnterpriseLineage(
        scope,
        rootRef,
        [
          {
            ...baseNode,
            dependencies: [{ ...relation, ref: publicRef, relationship: 'latest' } as never],
          },
        ],
        EVIDENCE_TIME,
      ),
    ).toThrow(InvalidInputError)
  })
})
