import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createDecisionDraft } from '@/application/scenario/decision-draft'
import { CompareModelPerformance } from '@/application/use-cases/compare-model-performance'
import { ModelPerformanceScreen } from '@/presentation/components/model-performance-screen'
import { FakeReferenceDataRepository, FakeHasher } from '../../../support/application'
import { catalogRelease, FakeModelCatalogRepository } from '../../../support/catalog'
import { FakeModelPerformanceRepository } from '../../../support/model-performance'

describe('공개 분석의 업무 조건 링크와 Main 호환성', () => {
  it.each([undefined, '/enterprise/demo/analysis?tab=models#public-reference-assumptions'])(
    '업무 입력 링크를 지정한 공간 안에 유지한다: %s',
    async (workloadsHref) => {
      const service = new CompareModelPerformance({
        referenceData: new FakeReferenceDataRepository(catalogRelease()),
        hasher: new FakeHasher(),
        catalogs: new FakeModelCatalogRepository(),
        performance: new FakeModelPerformanceRepository(),
      })
      render(
        <ModelPerformanceScreen
          initialScenario={createDecisionDraft('synthetic-release')}
          services={{
            compareModelPerformance: (input, settings) => service.executeDraft(input, settings),
          }}
          workloadsHref={workloadsHref}
        />,
      )
      expect(await screen.findByRole('link', { name: '업무·조건 입력' })).toHaveAttribute(
        'href',
        workloadsHref ?? '/workloads',
      )
      expect(screen.getByRole('link', { name: '업무 수요 입력' })).toHaveAttribute(
        'href',
        workloadsHref ?? '/workloads',
      )
    },
  )
})
