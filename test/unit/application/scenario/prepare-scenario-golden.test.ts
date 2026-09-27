import { describe, expect, it } from 'vitest'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { PARITY_SCENARIOS } from '../../../support/scenarios'

describe('2A 기본 시나리오 계산 키 고정값', () => {
  const dependencies = {
    referenceData: new JsonReferenceDataRepository([workbookRelease], workbookRelease.releaseId),
    hasher: new Sha256Hasher(),
  }

  it.each([
    ['전사 기본', 'run-963ec1fc0fe0b51f'],
    ['업무 단위 기본', 'run-6e7d3adef896d0c2'],
  ])('%s의 계산 키를 유지한다', async (name, expected) => {
    const input = PARITY_SCENARIOS.find(([label]) => label === name)?.[1]
    if (input === undefined) throw new Error('기본 시나리오를 찾을 수 없다.')
    const prepared = await prepareScenario(input, dependencies)
    expect(prepared.record.runId).toBe(expected)
  })
})
