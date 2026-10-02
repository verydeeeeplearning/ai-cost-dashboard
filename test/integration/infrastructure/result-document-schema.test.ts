import { describe, expect, it } from 'vitest'
import type { ResultDecisionEvidenceDto } from '@/application/dtos/result-document'
import { valueOrThrow } from '@/application/errors'
import { BuildReport } from '@/application/use-cases/build-report'
import { toResultDocument } from '@/application/mappers/result-document'
import {
  parseResultDocument,
  resultDocumentSchema,
} from '@/infrastructure/persistence/result-document-schema'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { FakeReferenceDataRepository, syntheticScenario } from '../../support/application'
import { input, releaseWithPrices } from '../../support/concrete-api'

async function document(version: 1 | 2) {
  const scenario = version === 1 ? syntheticScenario() : input()
  const report = valueOrThrow(
    await new BuildReport({
      referenceData: new FakeReferenceDataRepository(releaseWithPrices()),
      hasher: new Sha256Hasher(),
    }).execute(scenario),
  )
  return toResultDocument(report, scenario)
}

describe('저장 결과 문서의 형식·금액·근거 검사', () => {
  it.each([1, 2] as const)(
    '결과 %i를 같은 원문 객체로 읽고 입력·금액을 재정규화하지 않는다',
    async (version) => {
      const source = JSON.parse(JSON.stringify(await document(version)))
      expect(resultDocumentSchema.safeParse(source).error?.issues).toBeUndefined()
      expect(parseResultDocument(source)).toBe(source)
    },
  )
  it.each([
    (source: Record<string, unknown>) => {
      const current = source.decisionEvidence as ResultDecisionEvidenceDto
      return {
        ...source,
        decisionEvidence: {
          ...current,
          priceApplications: current.priceApplications.map((row) =>
            row.optionId === 'api-balanced'
              ? {
                  ...row,
                  sourceOptionId: 'api-basic',
                  resolvedPrices: row.resolvedPrices.map((price) => ({
                    ...price,
                    optionId: 'api-basic',
                  })),
                }
              : row,
          ),
        },
      }
    },
    (source: Record<string, unknown>) => {
      const current = source.decisionEvidence as ResultDecisionEvidenceDto
      return {
        ...source,
        decisionEvidence: {
          ...current,
          priceApplications: current.priceApplications.map((row, index) =>
            index === 0
              ? {
                  ...row,
                  resolvedPrices: row.resolvedPrices.map((price, priceIndex) =>
                    priceIndex === 0 ? { ...price, modelId: 'other-model' } : price,
                  ),
                }
              : row,
          ),
        },
      }
    },
    (source: Record<string, unknown>) => ({ ...source, version: 3 }),
    (source: Record<string, unknown>) => ({ ...source, format: 'other-format' }),
    (source: Record<string, unknown>) => ({
      ...source,
      selected: { cumulative: { status: 'calculated', amount: null } },
    }),
    (source: Record<string, unknown>) => ({
      ...source,
      record: { ...(source.record as object), engineVersion: '1.3.0' },
    }),
    (source: Record<string, unknown>) => {
      const { decisionEvidence: _evidence, ...rest } = source
      void _evidence
      return rest
    },
  ])(
    '미지원 형식·금액 손상·엔진 불일치·근거 누락은 저장 결과 성공으로 읽지 않는다: %#',
    async (change) => {
      const source = JSON.parse(JSON.stringify(await document(2)))
      expect(() => parseResultDocument(change(source))).toThrow()
    },
  )
})
