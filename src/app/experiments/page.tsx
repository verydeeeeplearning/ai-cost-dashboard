import type { Metadata } from 'next'
import { PageHeader } from '@/presentation/components/page-header'
import { COPY } from '@/presentation/copy'
import { ExperimentsPage } from './experiments-page'

export const metadata: Metadata = {
  title: `${COPY.experimentsPage.title} · ${COPY.appTitle}`,
}

export default function Page() {
  return (
    <>
      <PageHeader
        title={COPY.experimentsPage.title}
        description={COPY.experimentsPage.description}
      />
      <ExperimentsPage
        authEnabled={Boolean(
          process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
        )}
      />
    </>
  )
}
