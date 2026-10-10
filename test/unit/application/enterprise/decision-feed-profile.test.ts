import { describe, expect, it, vi } from 'vitest'
import {
  planDecisionFactFeeds,
  describeDecisionFactFeeds,
} from '@/application/enterprise/use-cases/plan-decision-fact-feeds'
import type { DecisionFeedCatalog } from '@/application/enterprise/dtos/decision-fact-feed'
import type { DecisionFactFeed } from '@/application/enterprise/ports/decision-fact-feed'
import { decisionScope as scope } from '../../domain/enterprise/decision-fixtures'

const connection = (id: string, setup = '0', preparation = '0', monthly = '0') => ({
  id,
  adapterKind: 'synthetic' as const,
  availability: 'available' as const,
  effort: {
    setupHours: setup,
    customerPreparationHours: preparation,
    monthlyMaintenanceHours: monthly,
  },
})
const source = (
  id: string,
  connectionId: string,
  factKinds: DecisionFeedCatalog['sources'][number]['factKinds'],
) => ({ id, connectionId, factKinds })

describe('필요한 사실에 맞춘 최소 자동 연동', () => {
  it('한 집계원이 사용량·청구·품질을 제공하면 별도 시스템을 요구하지 않는다', () => {
    const result = planDecisionFactFeeds(
      scope,
      {
        scope,
        connections: [connection('existing')],
        sources: [source('finops', 'existing', ['usage', 'billing', 'outcome', 'budget'])],
      },
      'quality_review',
    )
    expect(result.connectionIds).toEqual(['existing'])
    expect(result.missingFactKinds).toEqual([])
    expect(result.bindings).toEqual({ usage: 'finops', billing: 'finops', outcome: 'finops' })
    expect(result.bindings).not.toHaveProperty('budget')
    expect(result.publicEstimateInputs).toContain('korean_electricity')
  })
  it('같은 연결의 서로 다른 API는 연결 비용을 한 번만 계산한다', () => {
    const result = planDecisionFactFeeds(
      scope,
      {
        scope,
        connections: [connection('shared', '2', '3', '1')],
        sources: [source('usage', 'shared', ['usage']), source('billing', 'shared', ['billing'])],
      },
      'cost_review',
    )
    expect(result.connectionIds).toEqual(['shared'])
    expect(result.totalEstimatedHours).toBe('17')
  })
  it('고객의 새 DW 가공 비용을 숨겨 연결 수만 줄이지 않는다', () => {
    const result = planDecisionFactFeeds(
      scope,
      {
        scope,
        connections: [
          connection('dw', '0', '200', '10'),
          connection('gateway', '2'),
          connection('billing', '3'),
        ],
        sources: [
          source('warehouse', 'dw', ['usage', 'billing']),
          source('gateway', 'gateway', ['usage']),
          source('billing', 'billing', ['billing']),
        ],
      },
      'cost_review',
    )
    expect(result.connectionIds).toEqual(['billing', 'gateway'])
    expect(result.totalEstimatedHours).toBe('5')
  })
  it('품질이 없으면 미확인으로 남기며 반복 수동 입력을 해결책으로 만들지 않는다', () => {
    const result = planDecisionFactFeeds(
      scope,
      {
        scope,
        connections: [connection('finops')],
        sources: [source('finops', 'finops', ['usage', 'billing'])],
      },
      'quality_review',
    )
    expect(result.missingFactKinds).toEqual(['outcome'])
    expect(result.availableAnalyses).toContain('cost_comparison')
    expect(result.availableAnalyses).not.toContain('quality_verified')
    expect(JSON.stringify(result)).not.toMatch(/upload|manual|csv/i)
  })
  it('자료가 없는 계약·예산·매출은 공개 평균으로 채우지 않는다', () => {
    const catalog: DecisionFeedCatalog = { scope, connections: [], sources: [] }
    expect(planDecisionFactFeeds(scope, catalog, 'contract_review').missingFactKinds).toContain(
      'contract',
    )
    expect(planDecisionFactFeeds(scope, catalog, 'portfolio_review').missingFactKinds).toEqual(
      expect.arrayContaining(['budget', 'resource']),
    )
    expect(planDecisionFactFeeds(scope, catalog, 'commercial_review').missingFactKinds).toContain(
      'revenue',
    )
  })
  it('미확인 연동 공수는0 또는 검증된 최저 비용으로 표시하지 않는다', () => {
    const result = planDecisionFactFeeds(
      scope,
      {
        scope,
        connections: [{ ...connection('unknown'), effort: null }],
        sources: [source('combined', 'unknown', ['usage', 'billing'])],
      },
      'cost_review',
    )
    expect(result.totalEstimatedHours).toBeNull()
    expect(result.effortComparison).toBe('incomplete')
    expect(result.unpricedConnectionIds).toEqual(['unknown'])
  })
  it('현재 고객 연결 보류를 유지하며 사용 불가 원천을 선택하지 않는다', () => {
    const result = planDecisionFactFeeds(
      scope,
      {
        scope,
        connections: [
          { ...connection('customer'), adapterKind: 'customer' },
          { ...connection('offline'), availability: 'unavailable' },
        ],
        sources: [
          source('customer', 'customer', ['usage', 'billing']),
          source('offline', 'offline', ['usage']),
        ],
      },
      'cost_review',
    )
    expect(result.connectionIds).toEqual([])
    expect(result.customerConnectionsEnabled).toBe(false)
    expect(result.missingFactKinds).toEqual(['usage', 'billing'])
  })
  it('입력 순서가 달라도 같은 선택과 공수를 반환한다', () => {
    const catalog: DecisionFeedCatalog = {
      scope,
      connections: [connection('b', '1'), connection('a', '1')],
      sources: [source('b', 'b', ['usage', 'billing']), source('a', 'a', ['usage', 'billing'])],
    }
    expect(planDecisionFactFeeds(scope, catalog, 'cost_review')).toEqual(
      planDecisionFactFeeds(
        scope,
        {
          ...catalog,
          connections: [...catalog.connections].reverse(),
          sources: [...catalog.sources].reverse(),
        },
        'cost_review',
      ),
    )
  })
  it('조직·모드 혼합과 원천/연결의 중복 또는 누락을 거부한다', () => {
    expect(() =>
      planDecisionFactFeeds(
        scope,
        { scope: { ...scope, dataMode: 'customer' }, connections: [], sources: [] },
        'cost_review',
      ),
    ).toThrow()
    expect(() =>
      planDecisionFactFeeds(
        scope,
        { scope, connections: [connection('a'), connection('a')], sources: [] },
        'cost_review',
      ),
    ).toThrow()
    expect(() =>
      planDecisionFactFeeds(
        scope,
        { scope, connections: [], sources: [source('a', 'missing', ['usage'])] },
        'cost_review',
      ),
    ).toThrow()
    expect(() =>
      planDecisionFactFeeds(
        scope,
        { scope, connections: [connection('a', '-1')], sources: [] },
        'cost_review',
      ),
    ).toThrow()
  })
  it('같은 물리 연결의 여러 feed를 중복 과금하지 않고 정리한다', async () => {
    const feeds: DecisionFactFeed[] = ['usage', 'billing'].map((id) => ({
      adapterKind: 'synthetic',
      describe: async () => ({
        connection: connection('shared', '2', '3', '1'),
        source: source(id, 'shared', [id as 'usage' | 'billing']),
      }),
      readBatch: vi.fn(),
    }))
    const catalog = await describeDecisionFactFeeds(scope, feeds)
    expect(catalog.connections).toHaveLength(1)
    expect(planDecisionFactFeeds(scope, catalog, 'cost_review').totalEstimatedHours).toBe('17')
    expect(feeds[0]!.readBatch).not.toHaveBeenCalled()
  })
  it('고객 adapter는 describe 호출 전 차단한다', async () => {
    const customer: DecisionFactFeed = {
      adapterKind: 'customer',
      describe: vi.fn(),
      readBatch: vi.fn(),
    }
    await expect(describeDecisionFactFeeds(scope, [customer])).rejects.toThrow('보류')
    expect(customer.describe).not.toHaveBeenCalled()
    expect(customer.readBatch).not.toHaveBeenCalled()
  })
  it('같은 물리 연결의 공수 불일치와 잘못된 source 연결을 거부한다', async () => {
    const make = (id: string, setupHours: string, connectionId = 'shared'): DecisionFactFeed => ({
      adapterKind: 'synthetic',
      describe: async () => ({
        connection: connection('shared', setupHours),
        source: source(id, connectionId, ['usage']),
      }),
      readBatch: vi.fn(),
    })
    await expect(
      describeDecisionFactFeeds(scope, [make('a', '1'), make('b', '2')]),
    ).rejects.toThrow()
    await expect(describeDecisionFactFeeds(scope, [make('a', '1', 'different')])).rejects.toThrow()
  })
})
