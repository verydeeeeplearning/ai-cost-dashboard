import { describe, expect, it } from 'vitest'
import {
  assertExpectedRevision,
  assertForkPurpose,
  assertScenarioWritable,
  ensureUniqueScenarioName,
  normalizeScenarioName,
  RevisionConflictError,
} from '@/domain/platform/projects/scenario'

describe('시나리오 규칙', () => {
  it('이름 길이, 같은 프로젝트의 활성 이름, 보관 상태를 확인한다', () => {
    expect(normalizeScenarioName('  기준안  ')).toBe('기준안')
    expect(() => normalizeScenarioName(' ')).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
    expect(() => normalizeScenarioName('x'.repeat(101))).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
    const scenarios = [
      { id: 'first', projectId: 'project-one', name: '기준안', status: 'active' as const },
      { id: 'second', projectId: 'project-one', name: '보관안', status: 'archived' as const },
    ]
    expect(() => ensureUniqueScenarioName(scenarios, 'project-one', '기준안')).toThrowError(
      expect.objectContaining({ code: 'SCENARIO_NAME_TAKEN' }),
    )
    expect(() => ensureUniqueScenarioName(scenarios, 'project-one', '보관안')).not.toThrow()
    expect(() => ensureUniqueScenarioName(scenarios, 'project-two', '기준안')).not.toThrow()
    expect(() => assertScenarioWritable({ status: 'archived' })).toThrowError(
      expect.objectContaining({ code: 'SCENARIO_ARCHIVED' }),
    )
  })

  it('예상 개정 ID가 최신 값과 다르면 충돌이고, 같은 값이면 저장을 허용한다', () => {
    const latest = {
      id: 'revision-two',
      number: 2,
      savedBy: 'user-two',
      savedAt: '2026-09-28T00:00:00.000Z',
    }
    expect(() => assertExpectedRevision('revision-one', latest)).toThrowError(
      expect.objectContaining({ code: 'REVISION_CONFLICT' }),
    )
    try {
      assertExpectedRevision('revision-one', latest)
    } catch (error) {
      expect(error).toBeInstanceOf(RevisionConflictError)
      expect((error as RevisionConflictError).latest).toEqual(latest)
    }
    expect(() => assertExpectedRevision('revision-two', latest)).not.toThrow()
  })

  it('가격 갱신 복제는 다른 기준정보 릴리스를 요구한다', () => {
    expect(() => assertForkPurpose('price_refresh', 'release-one', 'release-one')).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_FAILED' }),
    )
    expect(() => assertForkPurpose('price_refresh', 'release-one', 'release-two')).not.toThrow()
    expect(() => assertForkPurpose('copy', 'release-one', 'release-one')).not.toThrow()
    expect(() => assertForkPurpose('experiment', 'release-one', 'release-one')).not.toThrow()
  })
})
