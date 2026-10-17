import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import { createArchivedDecisionCostGraphs } from '@/infrastructure/enterprise/archives/decision-analysis-e6ea.mjs'
import { reproduceDecisionCostGraphs } from '@/infrastructure/enterprise/decision-analysis-engine-registry'
import { sensitivityHasher } from '../../../support/decision-sensitivity'
import { decisionScope, decisionPeriod, uid } from '../../domain/enterprise/decision-fixtures'

vi.mock('@/application/enterprise/decision-cost-graphs', () => ({
  createDecisionCostGraphs: vi.fn(() => {
    throw new Error('현재 엔진으로 과거 문서를 재현하면 안 됩니다.')
  }),
}))

it('e6ea 고정 문서는 현재 엔진을 호출하지 않고 보관 원문으로 재현하고 변조를 거부합니다', async () => {
  const basis = {
    ...decisionScope,
    serviceId: uid(1),
    period: decisionPeriod,
    currency: 'KRW',
    recognitionBasis: 'period_cost' as const,
    scopeKey: 'direct_api',
  }
  const pin = { kind: 'tca_evaluation' as const, id: 'run-1', payloadHash: 'a'.repeat(64) }
  const document = await createArchivedDecisionCostGraphs(
    {
      before: basis,
      after: basis,
      periodPolicy: 'same_period',
      openingPins: [pin],
      closingPins: [pin],
      reconciliationPolicy: null,
      syntheticDependency: true,
      trend: [],
      waterfall: {
        currency: 'KRW',
        opening: { amount: '9', complete: true },
        closing: { amount: '11', complete: true },
        groups: [],
      },
    },
    sensitivityHasher,
  )
  expect(document.engineArtifactHash).toBe(
    'e6ea0e49351a83f61d8662b6ae8bf51d32184a25bc0ad54cba30cd414644bc83',
  )
  expect(await reproduceDecisionCostGraphs(document, sensitivityHasher)).toEqual(document)
  await expect(
    reproduceDecisionCostGraphs({ ...document, resultHash: '0'.repeat(64) }, sensitivityHasher),
  ).rejects.toMatchObject({ code: 'INTEGRITY_VIOLATION' })
})

it('e6ea 원문과 실행 묶음의 해시를 고정하여 보관 파일의 변경을 거부합니다', async () => {
  const { verifyDecisionAnalysisArchive } =
    await import('../../../../scripts/archive-decision-analysis-e6ea-engine.mjs')
  const metadata = JSON.parse(
    await readFile('src/infrastructure/enterprise/archives/decision-analysis-e6ea.json', 'utf8'),
  )
  const bundle = await readFile(
    'src/infrastructure/enterprise/archives/decision-analysis-e6ea.mjs',
    'utf8',
  )
  expect(verifyDecisionAnalysisArchive(metadata, bundle)).toBe(61)
  expect(() => verifyDecisionAnalysisArchive(metadata, bundle + ' ')).toThrow()
})
