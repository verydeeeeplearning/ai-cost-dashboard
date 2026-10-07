import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertEnterpriseCaptureSpec,
  assertEnterpriseSourceCapture,
  assertEnterpriseSourcePublication,
  assertEnterpriseSourceRightsRevision,
  assessEnterpriseCurrentEvidenceUse,
  decideEnterpriseSourceUse,
  type EnterpriseSourceRightsRevision,
} from '@/domain/enterprise/source-rights'

const now = '2026-10-07T00:00:00Z'
const rights: EnterpriseSourceRightsRevision = {
  id: '11111111-1111-4111-8111-111111111111',
  entityId: '22222222-2222-4222-8222-222222222222',
  revisionNo: 1,
  parentRevisionId: null,
  schemaVersion: 1,
  payloadHash: 'a'.repeat(64),
  createdAt: now,
  createdBy: '33333333-3333-4333-8333-333333333333',
  sourceKind: 'public_benchmark',
  sourceRevisionId: 'benchmark-v1',
  checkedAt: now,
  evidenceLocation: 'https://example.org/terms',
  permissions: {
    read: 'allowed',
    store: 'denied',
    process: 'unconfirmed',
    internal_report: 'unconfirmed',
    external_report: 'denied',
    redistribute: 'denied',
  },
  validFrom: '2026-10-01T00:00:00Z',
  validUntil: '2026-11-01T00:00:00Z',
  attribution: '자료 출처 표기',
  restrictions: ['열람만 허용'],
}

describe('근거 이용 조건', () => {
  it('원문 저장 권리가 없으면 바이트 해시가 일치해도 저장 캡처를 허용하지 않는다', () => {
    const capture = {
      mode: 'stored' as const,
      sourceLocation: 'https://example.org/data',
      storageLocation: 'private/capture-1',
      bodyStored: true as const,
      rawBytesHash: 'b'.repeat(64),
      capturedAt: now,
      mimeType: 'application/json',
      encoding: 'utf-8',
      byteLength: 12,
    }
    const observed = { hash: 'b'.repeat(64), byteLength: 12 }
    expect(() => assertEnterpriseSourceCapture(rights, capture, now, observed)).toThrow(
      InvalidInputError,
    )
    expect(() =>
      assertEnterpriseSourceCapture(
        { ...rights, permissions: { ...rights.permissions, store: 'allowed' } },
        capture,
        now,
        observed,
      ),
    ).not.toThrow()
  })

  it('열람 허용을 저장·가공·보고·재배포 허용으로 확대하지 않는다', () => {
    expect(() => assertEnterpriseSourceRightsRevision(rights)).not.toThrow()
    expect(decideEnterpriseSourceUse(rights, 'read', now)).toEqual({ allowed: true, reason: null })
    expect(decideEnterpriseSourceUse(rights, 'redistribute', now)).toEqual({
      allowed: false,
      reason: 'denied',
    })
    expect(decideEnterpriseSourceUse(rights, 'process', now)).toEqual({
      allowed: false,
      reason: 'unconfirmed',
    })
    expect(() => assertEnterpriseSourcePublication(rights, now)).toThrow(InvalidInputError)
  })

  it('권리 미확인은 명시적 수동 링크 참고만 남기며 신규 발행은 거부한다', () => {
    const unknown: EnterpriseSourceRightsRevision = {
      ...rights,
      checkedAt: null,
      evidenceLocation: null,
      permissions: {
        read: 'unconfirmed',
        store: 'unconfirmed',
        process: 'unconfirmed',
        internal_report: 'unconfirmed',
        external_report: 'unconfirmed',
        redistribute: 'unconfirmed',
      },
    }
    expect(() => assertEnterpriseSourceRightsRevision(unknown)).not.toThrow()
    expect(decideEnterpriseSourceUse(unknown, 'read', now).reason).toBe('unconfirmed')
    expect(() => assertEnterpriseSourcePublication(unknown, now)).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseCaptureSpec({
        mode: 'link_only',
        sourceLocation: 'https://example.org/data',
        bodyStored: false,
        rawBytesHash: null,
        capturedAt: null,
      }),
    ).not.toThrow()
  })

  it.each([
    { sourceRevisionId: 'latest' },
    { sourceRevisionId: '' },
    { checkedAt: null },
    { evidenceLocation: null },
    { checkedAt: '2026-02-30T00:00:00Z' },
    { validUntil: '2026-09-01T00:00:00Z' },
    { permissions: { ...rights.permissions, read: 'free' } },
  ])('확인·효력·권리 상태의 모순을 거부한다: %j', (change) => {
    expect(() =>
      assertEnterpriseSourceRightsRevision({
        ...rights,
        ...change,
      } as EnterpriseSourceRightsRevision),
    ).toThrow(InvalidInputError)
  })

  it('효력은 시작 포함·종료 제외로 검사하며 미래 확인을 현재 허락으로 사용하지 않는다', () => {
    expect(decideEnterpriseSourceUse(rights, 'read', '2026-09-30T23:59:59Z').reason).toBe(
      'not_effective',
    )
    expect(decideEnterpriseSourceUse(rights, 'read', '2026-11-01T00:00:00Z').reason).toBe('expired')
    expect(decideEnterpriseSourceUse(rights, 'read', '2026-10-01T00:00:00Z').reason).toBe(
      'not_checked',
    )
  })

  it('필요 권리를 모두 확인한 신규 발행만 허용한다', () => {
    const allowed: EnterpriseSourceRightsRevision = {
      ...rights,
      permissions: {
        read: 'allowed',
        store: 'allowed',
        process: 'allowed',
        internal_report: 'allowed',
        external_report: 'allowed',
        redistribute: 'allowed',
      },
    }
    expect(() => assertEnterpriseSourcePublication(allowed, now)).not.toThrow()
  })

  it('link_only는 원문 본문·원문 바이트 해시를 보존했다고 표시할 수 없다', () => {
    const link = {
      mode: 'link_only' as const,
      sourceLocation: 'https://example.org/data',
      bodyStored: false as const,
      rawBytesHash: null,
      capturedAt: null,
    }
    expect(() =>
      assertEnterpriseCaptureSpec({ ...link, rawBytesHash: 'b'.repeat(64) } as never),
    ).toThrow(InvalidInputError)
    expect(() => assertEnterpriseCaptureSpec({ ...link, bodyStored: true } as never)).toThrow(
      InvalidInputError,
    )
  })

  it('저장 원문은 실제 바이트의 해시·길이가 일치해야 하며 정규화 해시를 대신 사용하지 않는다', () => {
    const capture = {
      mode: 'stored' as const,
      sourceLocation: 'https://example.org/data',
      storageLocation: 'private/capture-1',
      bodyStored: true as const,
      rawBytesHash: 'b'.repeat(64),
      capturedAt: now,
      mimeType: 'application/json',
      encoding: 'utf-8',
      byteLength: 12,
    }
    expect(() => assertEnterpriseCaptureSpec(capture)).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseCaptureSpec(capture, { hash: 'b'.repeat(64), byteLength: 12 }),
    ).not.toThrow()
    expect(() =>
      assertEnterpriseCaptureSpec(capture, { hash: 'c'.repeat(64), byteLength: 12 }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertEnterpriseCaptureSpec(capture, { hash: 'b'.repeat(64), byteLength: 13 }),
    ).toThrow(InvalidInputError)
  })

  it('현재 철회·권한 제한은 저장한 과거 값과 해시를 변경하지 않는다', () => {
    const historical = Object.freeze({ value: '5000000', hash: 'd'.repeat(64) })
    const current = assessEnterpriseCurrentEvidenceUse(rights, 'read', now, {
      withdrawn: true,
      accessAllowed: false,
    })
    expect(current.allowed).toBe(false)
    expect(current.constraints).toEqual(['withdrawn', 'access_restricted'])
    expect(historical).toEqual({ value: '5000000', hash: 'd'.repeat(64) })
  })
})
