import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import { evaluateArchivedDecisionWorkflow } from '@/infrastructure/enterprise/archives/decision-workflow-f22c.mjs'
import { reproduceDecisionWorkflow } from '@/infrastructure/enterprise/decision-workflow-engine-registry'
import { sensitivityHasher } from '../../../support/decision-sensitivity'
import { caseRevision, makeAlternative } from '../../domain/enterprise/decision-fixtures'

vi.mock('@/application/enterprise/use-cases/evaluate-decision-workflow', () => ({
  evaluateFixedDecisionWorkflow: vi.fn(() => {
    throw new Error('현재 workflow로 보존 문서를 실행하면 안 됩니다.')
  }),
}))
it('f22c 고정 workflow는 live Money를 보관 엔진으로 읽고 원본 fingerprint를 재현합니다', async () => {
  const input = {
    caseRevision,
    alternatives: [makeAlternative(6), makeAlternative(8)],
    tcaInputs: [],
  }
  const before = JSON.stringify(input)
  const document = await evaluateArchivedDecisionWorkflow(input, sensitivityHasher)
  expect(document.engineArtifactHash).toBe(
    'f22c72c21c7a7b1e5ef1d14667b62f1af87a1b820cd348722a869b8a4f24d2d6',
  )
  expect(await reproduceDecisionWorkflow(document, input, sensitivityHasher)).toEqual(document)
  expect(JSON.stringify(input)).toBe(before)
  await expect(
    reproduceDecisionWorkflow(
      { ...document, engineArtifactHash: '0'.repeat(64) },
      input,
      sensitivityHasher,
    ),
  ).rejects.toMatchObject({ code: 'ENGINE_VERSION_UNAVAILABLE' })
})
it('f22c의 원문·생성기·실행 묶음을 해시로 확인하고 변조를 거부합니다', async () => {
  const { verifyDecisionWorkflowArchive } =
    await import('../../../../scripts/archive-decision-workflow-f22c-engine.mjs')
  const metadata = JSON.parse(
    await readFile('src/infrastructure/enterprise/archives/decision-workflow-f22c.json', 'utf8'),
  )
  const bundle = await readFile(
    'src/infrastructure/enterprise/archives/decision-workflow-f22c.mjs',
    'utf8',
  )
  expect(verifyDecisionWorkflowArchive(metadata, bundle)).toBe(18)
  expect(() => verifyDecisionWorkflowArchive(metadata, bundle + ' ')).toThrow()
})
