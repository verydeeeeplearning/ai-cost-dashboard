import { describe, expect, it } from 'vitest'
import {
  calculationHashAssumptions,
  prepareScenario,
} from '@/application/scenario/prepare-scenario'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'
import { JsonReferenceDataRepository } from '@/infrastructure/reference-data/json-reference-data-repository'
import workbookRelease from '@/infrastructure/reference-data/releases/2026-06-workbook.json'
import { PARITY_SCENARIOS } from '../../../support/scenarios'

describe('구형 기본 시나리오의 고정 해시와 2C 계산 엔진', () => {
  const dependencies = {
    referenceData: new JsonReferenceDataRepository([workbookRelease], workbookRelease.releaseId),
    hasher: new Sha256Hasher(),
  }

  it.each([
    ['전사 기본', 'run-963ec1fc0fe0b51f'],
    ['업무 단위 기본', 'run-6e7d3adef896d0c2'],
  ])(
    '%s의 1.1.0 고정 해시를 유지하고, 2C 계산 기록은 새 엔진으로 구분한다',
    async (name, expected) => {
      const input = PARITY_SCENARIOS.find(([label]) => label === name)?.[1]
      if (input === undefined) throw new Error('기본 시나리오를 찾을 수 없다.')
      const prepared = await prepareScenario(input, dependencies)
      const legacyHash = await dependencies.hasher.sha256Hex(
        canonicalJson({
          engineVersion: '1.1.0',
          releaseId: input.releaseId,
          ...calculationHashAssumptions(input, prepared.conversion),
        }),
      )
      expect(`run-${legacyHash.slice(0, 16)}`).toBe(expected)
      expect(prepared.record.engineVersion).toBe('1.3.0')
      expect(prepared.record.runId).not.toBe(expected)
    },
  )
})
