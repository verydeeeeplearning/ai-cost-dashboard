import type { Metadata } from 'next'
import { PageHeader } from '@/presentation/components/page-header'
import { COPY } from '@/presentation/copy'
import { CrossoverPage } from './crossover-page'

export const metadata: Metadata = {
  title: `${COPY.crossoverPage.title} · ${COPY.appTitle}`,
}

export default function Page() {
  return (
    <>
      <PageHeader title={COPY.crossoverPage.title} description={COPY.crossoverPage.description} />
      <CrossoverPage />
    </>
  )
}
