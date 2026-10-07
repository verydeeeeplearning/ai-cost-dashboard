import { describe, expect, it } from 'vitest'
import {
  enterpriseEvidenceContextSchema,
  enterpriseEvidenceRightsSchema,
  enterpriseEvidenceCaptureSchema,
} from '@/infrastructure/persistence/enterprise-evidence-schema'

describe('전사 근거 저장 형식의 공개·조직 구분', () => {
  it('공개 자료에 조직·mode를 섞거나 조직 자료에서 mode를 생략하지 않는다', () => {
    expect(() =>
      enterpriseEvidenceContextSchema.parse({
        scope: 'public',
        organizationId: '00000000-0000-4000-8000-000000000001',
        dataMode: 'customer',
      }),
    ).toThrow()
    expect(() =>
      enterpriseEvidenceContextSchema.parse({
        scope: 'organization',
        organizationId: '00000000-0000-4000-8000-000000000001',
      }),
    ).toThrow()
  })
  it('link_only에 원문 hash·본문 위치를 생성하거나 저장했다고 표시하지 않는다', () => {
    const capture = {
      mode: 'link_only',
      sourceLocation: 'document:fixture',
      bodyStored: false,
      rawBytesHash: null,
      capturedAt: null,
    }
    expect(enterpriseEvidenceCaptureSchema.parse(capture)).toEqual(capture)
    for (const change of [
      { rawBytesHash: 'a'.repeat(64) },
      { bodyStored: true },
      { storageLocation: 'native:fixture' },
    ])
      expect(() => enterpriseEvidenceCaptureSchema.parse({ ...capture, ...change })).toThrow()
  })
  it('확인 근거 없이 allowed 라벨을 붙인 권리를 저장 형식으로 채택하지 않는다', () => {
    expect(() =>
      enterpriseEvidenceRightsSchema.parse({ permissions: { read: 'allowed' } }),
    ).toThrow()
  })
})
