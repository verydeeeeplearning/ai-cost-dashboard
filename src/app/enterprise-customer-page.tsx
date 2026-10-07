import { notFound } from 'next/navigation'
import { getEnterpriseCapabilities } from '@/infrastructure/config/server-container'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { ScreenLink, ScreenPanel } from '@/presentation/enterprise/screen-primitives'
import { EnterpriseCustomerClient } from './enterprise-customer-client'
import type { EnterpriseCustomerPageProps } from './enterprise-customer-types'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
// 사용자 지시에 따라 실제 고객 자료 연결은 계획상 보류합니다. 읽기 controller와 API는 보존합니다.
const customerConnectionOnHold = true

/** 조직 자료는 보호 API에서 읽습니다. 서버 HTML에는 조직의 비용·계약 본문을 직렬화하지 않습니다. */
export function EnterpriseCustomerPage(props: EnterpriseCustomerPageProps) {
  if (
    !uuid.test(props.organizationId) ||
    (props.entityId !== undefined && !uuid.test(props.entityId))
  )
    notFound()
  if (customerConnectionOnHold)
    return (
      <EnterpriseShell
        dto={{
          title: '고객 자료 연결 보류',
          periodLabel: '공개 참고·합성 시연 검증 범위',
          dataMode: 'customer',
          actions: { freeze: { reason: '실제 고객 자료의 조회·수집·쓰기는 연결하지 않습니다.' } },
        }}
        tabs={[]}
        statusLabel="연결 보류"
      >
        <ScreenPanel title="고객 자료 연결 보류">
          <p>
            실제 고객 데이터·계정·시스템 연결은 구현 계획상 보류했습니다. 기존 인터페이스를 보존하며
            고객 값을 합성 값으로 대신 채우지 않습니다.
          </p>
          <ScreenLink href="/enterprise/demo">합성 시연 계속 보기</ScreenLink>
        </ScreenPanel>
      </EnterpriseShell>
    )
  const authEnabled = Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY,
  )
  if (!authEnabled)
    return (
      <EnterpriseShell
        dto={{
          title: '고객 검토 공간',
          periodLabel: '조직 자료',
          dataMode: 'customer',
          actions: { freeze: { reason: '로그인 연결이 필요합니다.' } },
        }}
        tabs={[]}
        statusLabel="연결 대기"
      >
        <ScreenPanel title="로그인 연결이 필요합니다">
          <p>조직 자료를 조회하려면 이 환경의 로그인과 저장소를 연결해야 합니다.</p>
          <ScreenLink href="/enterprise/demo">합성 시연 열기</ScreenLink>
        </ScreenPanel>
      </EnterpriseShell>
    )
  return (
    <EnterpriseCustomerClient
      {...props}
      organizationId={props.organizationId.toLowerCase()}
      entityId={props.entityId?.toLowerCase()}
      capabilities={getEnterpriseCapabilities()}
    />
  )
}
