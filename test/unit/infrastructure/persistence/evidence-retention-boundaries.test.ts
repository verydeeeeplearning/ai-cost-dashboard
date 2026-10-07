import { describe, expect, it } from 'vitest'
import {
  enterpriseEvidenceSourceIdentitySchema,
  enterpriseEvidenceCaptureRevisionSchema,
  enterpriseSourceStateSchema,
  enterpriseEvidenceRevisionSchema,
} from '@/infrastructure/persistence/enterprise-evidence-schema'
import {
  evidenceIdentity,
  evidenceCapture,
  evidenceAvailable,
  evidenceRevision,
  evidenceId,
} from '../../../support/enterprise-evidence'

describe('E02 저장 경계의 head·시각·원문 보존 주장', () => {
  it('generation과 currentRevisionId가 어긋나면 최신 포인터로 저장하지 않는다', () => {
    expect(
      enterpriseEvidenceSourceIdentitySchema.safeParse({ ...evidenceIdentity, generation: 1 })
        .success,
    ).toBe(false)
    expect(
      enterpriseEvidenceSourceIdentitySchema.safeParse({
        ...evidenceIdentity,
        currentRevisionId: evidenceId(7890),
      }).success,
    ).toBe(false)
  })
  it('source의 갱신일이 생성일보다 이르면 저장하지 않는다', () => {
    expect(
      enterpriseEvidenceSourceIdentitySchema.safeParse({
        ...evidenceIdentity,
        updatedAt: '2026-10-06T23:59:59Z',
      }).success,
    ).toBe(false)
  })
  it.each(['stored_without_storage', 'link_with_storage', 'private_catalog'] as const)(
    '%s 원문 보존 주장은 고정 저장 형식에서 거부한다',
    (claim) => {
      const value =
        claim === 'stored_without_storage'
          ? { ...evidenceCapture, storage: { kind: 'none' } }
          : claim === 'link_with_storage'
            ? {
                ...evidenceCapture,
                capture: {
                  mode: 'link_only',
                  sourceLocation: evidenceCapture.capture.sourceLocation,
                  bodyStored: false,
                  rawBytesHash: null,
                  capturedAt: null,
                },
              }
            : { ...evidenceCapture, storage: { kind: 'catalog', evidenceId: evidenceId(7891) } }
      expect(enterpriseEvidenceCaptureRevisionSchema.safeParse(value).success).toBe(false)
    },
  )
  it('정정 상태는 별도 후속 개정을 요구하며 자기 개정 또는 available의 replacement를 거부한다', () => {
    expect(
      enterpriseSourceStateSchema.safeParse({
        ...evidenceAvailable,
        state: 'superseded',
        replacementRevisionId: evidenceAvailable.sourceRevisionId,
      }).success,
    ).toBe(false)
    expect(
      enterpriseSourceStateSchema.safeParse({
        ...evidenceAvailable,
        replacementRevisionId: evidenceId(7892),
      }).success,
    ).toBe(false)
    expect(
      enterpriseSourceStateSchema.safeParse({
        ...evidenceAvailable,
        state: 'superseded',
        replacementRevisionId: evidenceId(7892),
      }).success,
    ).toBe(true)
  })
  it('근거 payload에 클라이언트 permissions를 넣어 고정 권리 사슬을 대체하지 못한다', () => {
    expect(
      enterpriseEvidenceRevisionSchema.safeParse({
        ...evidenceRevision,
        permissions: { read: 'allowed' },
      }).success,
    ).toBe(false)
    expect(enterpriseEvidenceRevisionSchema.parse(evidenceRevision)).toEqual(evidenceRevision)
  })
})
