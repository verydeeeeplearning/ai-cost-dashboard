import { PageHeader } from '@/presentation/components/page-header'
import { COPY } from '@/presentation/copy'
import { SummaryPage } from './summary-page'

export default function HomePage() {
  return (
    <>
      <PageHeader title={COPY.summaryPage.title} description={COPY.summaryPage.description} />
      <SummaryPage />
    </>
  )
}
