import { notFound } from 'next/navigation'
import { EnterpriseCustomerPage } from '@/app/enterprise-customer-page'
import { DecisionHomePageClient } from '@/app/enterprise/decision-home-page-client'
import {
  getEnterpriseCapabilities,
  getServerContainer,
} from '@/infrastructure/config/server-container'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { ScreenLink, ScreenPanel } from '@/presentation/enterprise/screen-primitives'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ organizationId: string }>
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { organizationId } = await params,
    query = await searchParams
  if (
    !uuid.test(organizationId) ||
    (query.dataMode !== undefined && query.dataMode !== 'demo' && query.dataMode !== 'customer')
  )
    notFound()
  if (query.dataMode === 'customer')
    return <EnterpriseCustomerPage organizationId={organizationId} screen="overview" />
  if (!getServerContainer().config.auth)
    return (
      <EnterpriseShell
        dto={{
          title: '검토 홈',
          periodLabel: '고정 검토 자료',
          dataMode: 'demo',
          actions: { freeze: { reason: '저장 공간에 로그인한 뒤 담당 작업을 엽니다.' } },
        }}
        tabs={[]}
        activeArea="home"
        statusLabel="연결 대기"
      >
        <ScreenPanel title="저장 공간 연결이 필요합니다">
          <p>
            고정 근거와 담당 작업을 보려면 로그인과 저장 공간이 연결된 환경에서 검토 홈을 여세요.
          </p>
          <ScreenLink href="/enterprise/demo">검토 공간으로 돌아가기</ScreenLink>
        </ScreenPanel>
      </EnterpriseShell>
    )
  return (
    <DecisionHomePageClient
      organizationId={organizationId.toLowerCase()}
      writerEnabled={getEnterpriseCapabilities().decisions}
    />
  )
}
