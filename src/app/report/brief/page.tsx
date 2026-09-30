import type { Metadata } from 'next'
import { COPY } from '@/presentation/copy'
import { ReportPage } from '../report-page'

export const metadata: Metadata = {
  title: `${COPY.reportPage.brief.title} · ${COPY.appTitle}`,
  description: COPY.reportPage.brief.description,
}

/** 임원 요약 1쪽이다. 보고서와 같이 문서 제목이 화면 제목이므로, 화면 제목 막대를 두지 않는다. */
export default function Page() {
  return <ReportPage variant="brief" />
}
