import { describe, expect, it } from 'vitest'
import {
  assertApprovable,
  assertRejectable,
  warningKeyOf,
  type ApprovalCheck,
} from '@/domain/platform/publication/change-set'

const HASH = 'a'.repeat(64)
const VALIDATION = 'b'.repeat(64)
const warnings = [
  { code: 'PRICE_JUMP', severity: 'warning' as const, logicalKey: 'input' },
  { code: 'IMPACT_INCOMPLETE', severity: 'warning' as const, logicalKey: null },
]
function check(overrides: Partial<ApprovalCheck> = {}): ApprovalCheck {
  return {
    status: 'in_review',
    revision: {
      contentHash: HASH,
      validationHash: VALIDATION,
      blockingCount: 0,
      warnings,
    },
    request: {
      contentHash: HASH,
      validationHash: VALIDATION,
      acknowledgedWarnings: warnings.map(warningKeyOf),
    },
    authorIds: ['author'],
    approverId: 'author',
    requireSeparateApprover: false,
    ...overrides,
  }
}
const codeOf = (action: () => void) => {
  try {
    action()
    return null
  } catch (error) {
    return (error as { code: string }).code
  }
}

describe('변경 세트 승인 규칙', () => {
  it('경고 식별자는 코드와 논리 키로 만들고, 전체 경고는 별표로 표시한다', () => {
    // Act and Assert
    expect(warnings.map(warningKeyOf)).toEqual(['PRICE_JUMP:input', 'IMPACT_INCOMPLETE:*'])
  })

  it('검토 중이고, 승인자가 본 내용·검증 해시가 현재 개정과 같으며, 모든 경고를 확인하면 승인한다', () => {
    // Act and Assert
    expect(codeOf(() => assertApprovable(check()))).toBeNull()
  })

  it('작성자 분리를 선택하지 않으면(D1) 작성자도 승인할 수 있고, 선택하면 작성자의 승인을 거부한다', () => {
    // Act and Assert
    expect(codeOf(() => assertApprovable(check({ requireSeparateApprover: true })))).toBe(
      'SEPARATE_APPROVER_REQUIRED',
    )
    expect(
      codeOf(() => assertApprovable(check({ requireSeparateApprover: true, approverId: 'other' }))),
    ).toBeNull()
  })

  it('승인자가 본 내용이나 검증 해시가 현재 개정과 다르면 충돌이다', () => {
    // Act and Assert
    const stale = (request: Partial<ApprovalCheck['request']>) =>
      codeOf(() => assertApprovable(check({ request: { ...check().request, ...request } })))
    expect(stale({ contentHash: 'c'.repeat(64) })).toBe('REVISION_CONFLICT')
    expect(stale({ validationHash: 'c'.repeat(64) })).toBe('REVISION_CONFLICT')
  })

  it('확인하지 않은 경고가 있으면 승인하지 않고, 차단 문제는 경고 확인으로 우회할 수 없다', () => {
    // Act and Assert
    expect(
      codeOf(() =>
        assertApprovable(
          check({
            request: { ...check().request, acknowledgedWarnings: ['PRICE_JUMP:input'] },
          }),
        ),
      ),
    ).toBe('WARNING_ACKNOWLEDGEMENT_REQUIRED')
    expect(
      codeOf(() =>
        assertApprovable(check({ revision: { ...check().revision, blockingCount: 1 } })),
      ),
    ).toBe('VALIDATION_BLOCKED')
  })

  it('검토 중이 아닌 변경 세트(초안·반려·승인·발행)는 승인하지 않는다', () => {
    // Act and Assert
    for (const status of ['draft', 'rejected', 'approved', 'published'] as const)
      expect(codeOf(() => assertApprovable(check({ status })))).toBe(
        'INVALID_CHANGE_SET_TRANSITION',
      )
  })
})

describe('변경 세트 반려 규칙', () => {
  it('검토 중이거나 승인한 변경 세트를 반려하고, 이미 반려한 변경 세트는 같은 결과로 본다', () => {
    // Act and Assert
    expect(assertRejectable('in_review')).toBe('reject')
    expect(assertRejectable('approved')).toBe('reject')
    expect(assertRejectable('rejected')).toBe('already_rejected')
    expect(codeOf(() => assertRejectable('draft'))).toBe('INVALID_CHANGE_SET_TRANSITION')
    expect(codeOf(() => assertRejectable('published'))).toBe('INVALID_CHANGE_SET_TRANSITION')
  })
})
