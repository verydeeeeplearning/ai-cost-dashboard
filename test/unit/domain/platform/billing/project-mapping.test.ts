import { describe, expect, it } from 'vitest'
import {
  mappedProjectOf,
  planProjectMapping,
  projectMappingIssues,
  type ProjectMappingRule,
} from '@/domain/platform/billing/project-mapping'

const rule = (overrides: Partial<ProjectMappingRule> = {}): ProjectMappingRule => ({
  id: 'm1',
  provider: 'openai',
  externalAccountId: 'org-acme',
  dimensionType: 'project',
  dimensionId: 'proj_alpha',
  projectId: 'P1',
  validFrom: '2026-07-01',
  validUntil: null,
  ...overrides,
})
const line = (overrides: Partial<Parameters<typeof mappedProjectOf>[0]> = {}) => ({
  provider: 'openai',
  externalAccountId: 'org-acme',
  periodStart: '2026-07-10',
  externalProjectId: 'proj_alpha',
  workspaceId: null,
  ...overrides,
})

describe('실적 행의 프로젝트 배분(2C 7-8, Test 7.22)', () => {
  it('공급업체·계정·차원 값이 정확히 같고 행의 시작일에 유효한 매핑만 적용하며, 외부 프로젝트 매핑이 workspace 매핑보다 우선한다', () => {
    // Arrange
    const rules = [
      rule({ validUntil: '2026-09-01' }),
      rule({ id: 'm2', projectId: 'P2', validFrom: '2026-09-01' }),
      rule({
        id: 'm3',
        provider: 'anthropic',
        externalAccountId: 'org-ant',
        dimensionType: 'workspace',
        dimensionId: 'wrkspc_A',
        projectId: 'P3',
      }),
      rule({ id: 'm4', dimensionType: 'workspace', dimensionId: 'default', projectId: 'P4' }),
    ]

    // Act
    const results = [
      mappedProjectOf(line(), rules),
      mappedProjectOf(line({ periodStart: '2026-08-31' }), rules),
      mappedProjectOf(line({ periodStart: '2026-09-01' }), rules),
      mappedProjectOf(line({ periodStart: '2026-06-30' }), rules),
      mappedProjectOf(line({ externalProjectId: 'PROJ_ALPHA' }), rules),
      mappedProjectOf(line({ externalProjectId: 'proj_alpha ' }), rules),
      mappedProjectOf(line({ externalAccountId: 'org-other' }), rules),
      mappedProjectOf(
        line({
          provider: 'anthropic',
          externalAccountId: 'org-ant',
          externalProjectId: null,
          workspaceId: 'wrkspc_A',
        }),
        rules,
      ),
      mappedProjectOf(line({ workspaceId: 'default' }), rules),
      mappedProjectOf(line({ externalProjectId: null, workspaceId: 'default' }), rules),
      mappedProjectOf(line({ externalProjectId: null }), rules),
    ]

    // Assert
    expect(results).toEqual(['P1', 'P1', 'P2', null, null, null, null, 'P3', 'P1', 'P4', null])
  })

  it('새 매핑은 정확한 차원 값·날짜 형식·시작일이 종료일보다 앞선 기간만 허용한다', () => {
    // Arrange
    const base = {
      provider: 'openai',
      externalAccountId: 'org-acme',
      dimensionType: 'project',
      dimensionId: 'proj_alpha',
      validFrom: '2026-07-01',
      validUntil: null,
    }

    // Act
    const results = [
      projectMappingIssues(base),
      projectMappingIssues({ ...base, dimensionId: ' proj_alpha' }),
      projectMappingIssues({ ...base, dimensionId: '*' }),
      projectMappingIssues({ ...base, dimensionId: 'sk-proj-abcdefghijklmnop' }),
      projectMappingIssues({ ...base, dimensionType: 'model' }),
      projectMappingIssues({ ...base, validFrom: '2026-02-30' }),
      projectMappingIssues({ ...base, validUntil: '2026-07-01' }),
      projectMappingIssues({ ...base, provider: 'Open AI' }),
    ]

    // Assert
    expect(results.map((issues) => issues.map(({ code }) => code))).toEqual([
      [],
      ['DIMENSION_NOT_EXACT'],
      ['DIMENSION_NOT_EXACT'],
      ['SECRET_VALUE'],
      ['DIMENSION_TYPE_INVALID'],
      ['DATE_INVALID'],
      ['PERIOD_INVALID'],
      ['PROVIDER_INVALID'],
    ])
  })

  it('열린 이전 매핑은 새 시작일에 종료하고, 이미 닫힌 매핑이나 뒤에 시작한 매핑과 겹치면 거부한다', () => {
    // Arrange
    const open = rule({ id: 'open', validFrom: '2026-07-01' })
    const closed = rule({ id: 'closed', validFrom: '2026-01-01', validUntil: '2026-03-01' })
    const later = rule({ id: 'later', validFrom: '2026-12-01' })
    const other = rule({ id: 'other', dimensionId: 'proj_beta' })

    // Act
    const replace = planProjectMapping([open, closed, other], {
      ...rule(),
      validFrom: '2026-09-01',
      validUntil: null,
    })
    const beforeOpen = planProjectMapping([open], { ...rule(), validFrom: '2026-07-01' })
    const intoClosed = planProjectMapping([closed], {
      ...rule(),
      validFrom: '2026-02-01',
      validUntil: '2026-04-01',
    })
    const bounded = planProjectMapping([later], {
      ...rule(),
      validFrom: '2026-10-01',
      validUntil: '2026-12-01',
    })
    const intoLater = planProjectMapping([later], { ...rule(), validFrom: '2026-10-01' })

    // Assert
    expect(replace).toEqual({ ok: true, close: { id: 'open', validUntil: '2026-09-01' } })
    expect(beforeOpen).toEqual({ ok: false, conflictingIds: ['open'] })
    expect(intoClosed).toEqual({ ok: false, conflictingIds: ['closed'] })
    expect(bounded).toEqual({ ok: true, close: null })
    expect(intoLater).toEqual({ ok: false, conflictingIds: ['later'] })
  })
})
