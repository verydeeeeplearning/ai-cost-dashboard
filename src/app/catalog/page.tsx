import type { Metadata } from 'next'
import { PageHeader } from '@/presentation/components/page-header'
import { COPY } from '@/presentation/copy'
import { CatalogPage } from './catalog-page'

export const metadata: Metadata = {
  title: `${COPY.catalogPage.title} · ${COPY.appTitle}`,
}

export default function Page() {
  return (
    <>
      <PageHeader title={COPY.catalogPage.title} description={COPY.catalogPage.description} />
      <CatalogPage />
    </>
  )
}
