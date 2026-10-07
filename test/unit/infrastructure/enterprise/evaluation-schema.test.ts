import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { evaluateDecision } from '@/application/enterprise/use-cases/evaluate-decision'
import { parseEnterpriseDecisionEvaluationDocument } from '@/infrastructure/persistence/enterprise-evaluation-schema'
import { caseRevision, makeAlternative } from '../../domain/enterprise/decision-fixtures'

const hasher = {
  sha256Hex: async (text: string) => createHash('sha256').update(text).digest('hex'),
}
describe('고정 전사 평가 문서 검증', () => {
  it('현재 format·engine의 정확한 문서만 읽는다', async () => {
    const document = await evaluateDecision(
      { caseRevision, alternatives: [makeAlternative(6), makeAlternative(8)] },
      hasher,
    )
    expect(parseEnterpriseDecisionEvaluationDocument(document)).toEqual(document)
    expect(() => parseEnterpriseDecisionEvaluationDocument({ ...document, version: 2 })).toThrow()
    expect(() =>
      parseEnterpriseDecisionEvaluationDocument({ ...document, engineVersion: '3.0.0' }),
    ).toThrow()
    expect(() =>
      parseEnterpriseDecisionEvaluationDocument({ ...document, arbitrary: 'field' }),
    ).toThrow()
  })
  it('문서 내용·입력 hash·fingerprint 변조를 거부한다', async () => {
    const document = await evaluateDecision(
      { caseRevision, alternatives: [makeAlternative(6), makeAlternative(8)] },
      hasher,
    )
    expect(() =>
      parseEnterpriseDecisionEvaluationDocument({ ...document, fingerprint: 'f'.repeat(64) }),
    ).toThrow()
    expect(() =>
      parseEnterpriseDecisionEvaluationDocument({ ...document, inputManifestHash: 'f'.repeat(64) }),
    ).toThrow()
    const changed = { ...document, result: { ...document.result, completeness: 'partial' } }
    expect(() => parseEnterpriseDecisionEvaluationDocument(changed)).toThrow()
  })
})
