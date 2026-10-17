import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import { evaluateArchivedPortfolioReview } from '@/infrastructure/enterprise/archives/enterprise-portfolio-e5787.mjs'
import { evaluatePortfolioAtArtifact } from '@/infrastructure/enterprise/portfolio-engine-registry'
import { sensitivityHasher } from '../../../support/decision-sensitivity'
import { portfolioFixture } from '../../domain/enterprise/portfolio-fixtures'

vi.mock('@/application/enterprise/use-cases/evaluate-portfolio', () => ({
  evaluatePortfolioReview: vi.fn(() => {
    throw new Error('과거 고정 portfolio를 현재 엔진으로 읽으면 안 됩니다.')
  }),
}))
it('e5787 portfolio의 지문을 현재 계산과 분리해 재현하고 미등록 아티팩트를 거부합니다', async () => {
  const original = portfolioFixture([]),
    input = {
      portfolio: { ...original, constraints: [] },
      alternatives: [],
      resources: [],
      usages: [],
      decisionDocuments: [],
    }
  const document = await evaluateArchivedPortfolioReview(input, sensitivityHasher)
  if (document.version !== 2) throw new Error('보관 v2 문서가 필요합니다.')
  expect(document.engineArtifactHash).toBe(
    'e5787ac1f7995ee00a66dc0f06d98aaa21d11931fbb7b88bbea3636179dc4293',
  )
  expect(await evaluatePortfolioAtArtifact(document, input, sensitivityHasher)).toEqual(document)
  expect(() =>
    evaluatePortfolioAtArtifact(
      { ...document, engineArtifactHash: '0'.repeat(64) },
      input,
      sensitivityHasher,
    ),
  ).toThrow()
})
it('e5787의 20개 원문과 생성기·bundle을 보존하고 변조를 거부합니다', async () => {
  const { verifyPortfolioE5787Archive } =
    await import('../../../../scripts/archive-enterprise-portfolio-e5787-engine.mjs')
  const archive = JSON.parse(
    await readFile(
      'src/infrastructure/enterprise/archives/enterprise-portfolio-e5787.json',
      'utf8',
    ),
  )
  const bundle = await readFile(
    'src/infrastructure/enterprise/archives/enterprise-portfolio-e5787.mjs',
    'utf8',
  )
  expect(verifyPortfolioE5787Archive(archive, bundle)).toBe(20)
  expect(() => verifyPortfolioE5787Archive(archive, bundle + ' ')).toThrow()
})
