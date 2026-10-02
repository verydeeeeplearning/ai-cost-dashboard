import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DecisionPolicyEvidence } from '@/presentation/components/decision-policy-evidence'
import { prepareScenario } from '@/application/scenario/prepare-scenario'
import { reportOf } from '@/application/use-cases/build-report'
import { toResultDocument } from '@/application/mappers/result-document'
import { FakeReferenceDataRepository, syntheticScenario } from '../../../support/application'
import { Sha256Hasher } from '@/infrastructure/hashing/sha256-hasher'

describe('채택 규칙과 고정 처리 분기의 표시', () => {
  it('라우팅을 모델 하나로 요약하지 않고 실제 비중·비용과 최종 규칙을 표시한다', async () => {
    const raw = syntheticScenario()
    const input = {
      ...raw,
      schemaVersion: 6 as const,
      selection: raw.baselineSelection,
      adoptedImprovements: {
        modelRouting: {
          enabled: true,
          workloadIds: ['agent'],
          topShare: '0.5',
          routedOptionId: 'api-basic',
        },
      },
    }
    const report = reportOf(
      await prepareScenario(input, {
        referenceData: new FakeReferenceDataRepository(),
        hasher: new Sha256Hasher(),
      }),
    )
    render(
      <DecisionPolicyEvidence
        evidence={report.decisionEvidence}
        workloadName={(id) => `업무 ${id}`}
        optionName={(id) => report.overview.options.find((row) => row.optionId === id)?.name ?? id}
        periodLabel={(id) => id}
      />,
    )
    expect(screen.getByRole('heading', { name: '채택한 개선 규칙' })).toBeInTheDocument()
    expect(screen.getByRole('table', { name: '채택안의 처리 분기' })).toBeInTheDocument()
    expect(screen.getAllByText('50%').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('API api-flagship').length).toBeGreaterThan(0)
    expect(screen.getAllByText('API api-basic').length).toBeGreaterThan(0)
    expect(screen.getByText('$1,200')).toBeInTheDocument()
  })

  it('과거 처리 분기에 비용이 없으면 0이나 현재 계산값으로 보충하지 않는다', async () => {
    const input = syntheticScenario({
      schemaVersion: 6,
      adoptedImprovements: {
        contextReduction: { enabled: true, workloadIds: ['chat'], reduction: '0.2' },
      },
    })
    const report = reportOf(
      await prepareScenario(input, {
        referenceData: new FakeReferenceDataRepository(),
        hasher: new Sha256Hasher(),
      }),
    )
    const document = toResultDocument(report, input)
    if (document.version !== 2) throw new Error('결과 형식이 다르다')
    const evidence = {
      ...document.decisionEvidence,
      processingBranches: document.decisionEvidence.processingBranches.map(({ cost, ...row }) => {
        void cost
        return row
      }),
    }
    render(
      <DecisionPolicyEvidence
        evidence={evidence}
        workloadName={(id) => id}
        optionName={(id) => id}
        periodLabel={(id) => id}
      />,
    )
    expect(screen.getAllByText('당시 비용 근거 미보존').length).toBeGreaterThan(0)
    expect(screen.queryByText('$0')).not.toBeInTheDocument()
  })
})
