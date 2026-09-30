import type { Metadata } from 'next'
import { PageHeader } from '@/presentation/components/page-header'
import { COPY } from '@/presentation/copy'
import { ModelsPage } from './models-page'

export const metadata: Metadata = {
  title: `${COPY.modelsPage.title} · ${COPY.appTitle}`,
}

export default function Page() {
  return (
    <>
      <PageHeader title={COPY.modelsPage.title} description={COPY.modelsPage.description} />
      <ModelsPage />
    </>
  )
}
