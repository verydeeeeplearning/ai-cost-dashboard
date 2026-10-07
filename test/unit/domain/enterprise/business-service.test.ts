import { describe, expect, it } from 'vitest'
import { InvalidInputError } from '@/domain/errors/domain-error'
import {
  assertBusinessService,
  assertBusinessServiceRevision,
} from '@/domain/enterprise/business-service'
import { decisionScope, serviceRevision, uid } from './decision-fixtures'

describe('지속 업무의 식별과 개정', () => {
  it('서비스 UUID는 이름 변경 뒤에도 유지한다', () => {
    const service = {
      ...decisionScope,
      id: uid(1),
      currentRevisionId: uid(2),
      generation: 1,
      createdAt: '2026-10-07T00:00:00Z',
      updatedAt: '2026-10-07T00:00:00Z',
      createdBy: uid(101),
      archivedAt: null,
    }
    expect(() => assertBusinessService(service)).not.toThrow()
    expect(() =>
      assertBusinessServiceRevision({ ...serviceRevision, name: '이름 변경' }),
    ).not.toThrow()
    expect(serviceRevision.entityId).toBe(service.id)
  })

  it('갱신 시각은 생성 시각보다 앞설 수 없다', () => {
    expect(() =>
      assertBusinessService({
        ...decisionScope,
        id: uid(1),
        currentRevisionId: uid(2),
        generation: 1,
        createdAt: '2026-10-07T00:00:00Z',
        updatedAt: '2026-10-06T00:00:00Z',
        createdBy: uid(101),
        archivedAt: null,
      }),
    ).toThrow(InvalidInputError)
  })
  it('템플릿 문자열 식별·빈 책임·중복 결과 정의를 거부한다', () => {
    expect(() =>
      assertBusinessServiceRevision({ ...serviceRevision, entityId: 'chatbot' }),
    ).toThrow(InvalidInputError)
    expect(() => assertBusinessServiceRevision({ ...serviceRevision, ownerRole: '' })).toThrow(
      InvalidInputError,
    )
    expect(() =>
      assertBusinessServiceRevision({
        ...serviceRevision,
        outcomeDefinitionRevisionIds: [uid(20), uid(20)],
      }),
    ).toThrow(InvalidInputError)
    expect(() =>
      assertBusinessServiceRevision({ ...serviceRevision, requirementRevisionId: null }),
    ).toThrow(InvalidInputError)
  })
})
