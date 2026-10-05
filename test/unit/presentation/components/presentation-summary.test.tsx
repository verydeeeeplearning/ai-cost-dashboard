import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PresentationSummary } from '@/presentation/components/presentation-summary'
import { reportBrief } from '@/presentation/view-models/report-view'
import { reportFixture } from '../../../support/presentation'

describe('PresentationSummary', () => {
  it('예시 조직으로 계산한 발표 보기는 결론 위에 예시 조직 기준 표시를 둔다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const example = { ...report, summary: { ...report.summary, exampleOrganization: true } }

    // Act
    render(<PresentationSummary brief={reportBrief(example)} />)

    // Assert
    expect(screen.getByText('예시 조직 기준')).toBeInTheDocument()
  })

  it('예시 조직이 아니면 예시 조직 기준 표시를 두지 않는다', async () => {
    // Arrange
    const { report } = await reportFixture()
    const organization = { ...report, summary: { ...report.summary, exampleOrganization: false } }

    // Act
    render(<PresentationSummary brief={reportBrief(organization)} />)

    // Assert
    expect(screen.queryByText('예시 조직 기준')).not.toBeInTheDocument()
  })
})
