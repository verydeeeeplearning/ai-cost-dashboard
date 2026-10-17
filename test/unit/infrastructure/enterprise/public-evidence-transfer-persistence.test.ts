import { describe, expect, it } from 'vitest'
import {
  alternativeRevisionSchema,
  computeAlternativeRevisionHash,
  serializeAlternativeRevision,
} from '@/infrastructure/persistence/decision-case-schema'
import { makeAlternative } from '../../domain/enterprise/decision-fixtures'

describe('공개 전달 refs의 optional 저장 계약', () => {
  it('새 고정 refs를 보존하고 구형 대안에는 새 필드나 hash를 주입하지 않습니다', () => {
    const old = makeAlternative(6),
      originalHash = computeAlternativeRevisionHash(old)
    const publicEvidenceTransfer = {
      format: 'token-supply-chain-evidence-transfer' as const,
      version: 1 as const,
      selection: {
        kind: 'gpu_recipe' as const,
        benchmark: {
          snapshotId: 'fixed',
          contentHash: 'a'.repeat(64),
          modelKey: 'qwen',
          scenarioId: '8k/1k',
          precision: 'FP8',
          hardwareId: 'h100',
          curveId: 'fixed-curve',
        },
        price: null,
      },
      selectionHash: 'b'.repeat(64),
      previewHash: 'c'.repeat(64),
      referenceManifestHash: 'd'.repeat(64),
    }
    const parsed = alternativeRevisionSchema.parse(
      serializeAlternativeRevision({ ...old, publicEvidenceTransfer } as never),
    )
    expect(parsed).toMatchObject({ publicEvidenceTransfer })
    expect(alternativeRevisionSchema.parse(serializeAlternativeRevision(old))).not.toHaveProperty(
      'publicEvidenceTransfer',
    )
    expect(computeAlternativeRevisionHash(old)).toBe(originalHash)
    expect(
      alternativeRevisionSchema.safeParse({
        ...serializeAlternativeRevision(old),
        publicEvidenceTransfer: {
          ...publicEvidenceTransfer,
          selection: { ...publicEvidenceTransfer.selection, price: 1 },
        },
      }).success,
    ).toBe(false)
  })
})
