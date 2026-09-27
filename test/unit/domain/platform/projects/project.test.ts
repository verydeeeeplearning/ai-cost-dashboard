import { describe, expect, it } from 'vitest'
import {
  archiveProject,
  assertProjectWritable,
  normalizeProjectFields,
  restoreProject,
} from '@/domain/platform/projects/project'

describe('프로젝트 규칙', () => {
  it('이름, 목적, 고객·부서의 길이를 확인하고 공백을 정리한다', () => {
    expect(normalizeProjectFields('  계획  ', '  검토  ', '  부서  ')).toEqual({
      name: '계획',
      purpose: '검토',
      client: '부서',
    })
    for (const [name, purpose, client] of [
      ['', '', ''],
      ['x'.repeat(101), '', ''],
      ['계획', 'x'.repeat(501), ''],
      ['계획', '', 'x'.repeat(101)],
    ] as const) {
      expect(() => normalizeProjectFields(name, purpose, client)).toThrowError(
        expect.objectContaining({ code: 'VALIDATION_FAILED' }),
      )
    }
  })

  it('보관한 프로젝트는 저장을 거부하고, 보관 해제하면 허용한다', () => {
    const project = { id: 'project-one', status: 'active' as const }
    const archived = archiveProject(project)
    expect(archived.status).toBe('archived')
    expect(() => assertProjectWritable(archived)).toThrowError(
      expect.objectContaining({ code: 'PROJECT_ARCHIVED' }),
    )
    expect(() => assertProjectWritable(restoreProject(archived))).not.toThrow()
  })
})
