import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { FrozenServerReviewReport } from '@/presentation/enterprise/frozen-server-review-report'
import { supplyChainReviewFixture } from '../../../support/supply-chain-review'
import { enterpriseReviewReportValue } from '@/application/enterprise/use-cases/export-portfolio-review'

describe('기존 고정 검토 화면의 공급망 문서', () => {
  it('새 문서 요약에서 원가기준·제공범위·joint 미확인과 원값을 표시한다', async () => {
    const f = await supplyChainReviewFixture()
    render(<FrozenServerReviewReport report={f.report} receipt={null} humanHoursByRole={{}} />)
    const values = within(screen.getByTestId('supply-chain-report-values'))
    expect(values.getAllByText('10000000 KRW')).toHaveLength(2)
    expect(values.getByText('기간 원가')).toBeInTheDocument()
    expect(values.getAllByText(/미확인/).length).toBeGreaterThan(0)
    expect(screen.getByText(/실제 고객 계약/)).toBeInTheDocument()
  })
  it('제한 projection에서는 새 표·금액·원문을 렌더하지 않고 서버 원본은 그대로 둔다', async () => {
    const f = await supplyChainReviewFixture()
    const before = JSON.stringify(f.stored.document)
    const report = {
      ...enterpriseReviewReportValue(f.scope, f.packet, 'restricted', f.report.returnPosition),
      projectionHash: '1'.repeat(64),
    }
    render(<FrozenServerReviewReport report={report} receipt={null} humanHoursByRole={{}} />)
    expect(screen.queryByTestId('supply-chain-report-values')).not.toBeInTheDocument()
    expect(screen.getByTestId('restricted-report')).toBeInTheDocument()
    expect(screen.queryByText(/10000000/)).not.toBeInTheDocument()
    expect(JSON.stringify(f.stored.document)).toBe(before)
  })
})
