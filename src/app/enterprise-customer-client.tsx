'use client'

import { useCallback } from 'react'
import { useAuth } from '@clerk/nextjs'
import { useRouter } from 'next/navigation'
import type { EnterpriseCapabilities } from '@/application/enterprise/capabilities'
import {
  customerOverviewScreen,
  customerScreenContext,
  customerServiceScreen,
} from '@/application/enterprise/mappers/customer-screens'
import type { BusinessServiceViewDto } from '@/application/enterprise/dtos/services'
import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { OverviewScreen } from '@/presentation/enterprise/overview-screen'
import { ServiceScreen } from '@/presentation/enterprise/service-screen'
import { ScreenPanel, ScreenLink, ScreenNotice } from '@/presentation/enterprise/screen-primitives'
import { EnterpriseRequest } from './enterprise-request'
import { PlatformPageGate } from './platform-page-gate'
import { usePlatformOrganization, selectPlatformOrganization } from './use-platform-organization'
import { useEnterpriseApiClient, useEnterpriseDecisionApiClient } from './enterprise-services'
import type { EnterpriseCustomerPageProps } from './enterprise-customer-types'

async function readPages<T>(
  read: (
    cursor?: string,
  ) => Promise<{ readonly items: readonly T[]; readonly nextCursor: string | null }>,
  signal: AbortSignal,
): Promise<readonly T[]> {
  const values: T[] = []
  const seen = new Set<string>()
  let cursor: string | undefined
  for (let page = 0; page < 100; page++) {
    signal.throwIfAborted()
    const result = await read(cursor)
    signal.throwIfAborted()
    values.push(...result.items)
    if (result.nextCursor === null) return values
    if (seen.has(result.nextCursor)) throw new Error('목록의 조회 위치가 반복됐습니다.')
    seen.add(result.nextCursor)
    cursor = result.nextCursor
  }
  throw new Error('조회할 범위가 너무 큽니다.')
}

export function EnterpriseCustomerClient(
  props: EnterpriseCustomerPageProps & { readonly capabilities: EnterpriseCapabilities },
) {
  const session = useAuth()
  const identity = usePlatformOrganization()
  const organization = identity.me?.organizations.find((item) => item.id === props.organizationId)
  const root = `/enterprise/${props.organizationId}`
  const context = customerScreenContext('고객 검토 공간', organization?.name ?? '조직 확인 중')
  const authorized = Boolean(organization?.permissions.includes('enterprise.read'))
  const scopeKey = [
    session.sessionId,
    identity.me?.user?.id,
    props.organizationId,
    'customer',
    [...(organization?.permissions ?? [])].sort().join(','),
    props.screen,
    props.entityId ?? '',
  ].join(':')
  return (
    <EnterpriseShell
      dto={context}
      activeArea={props.screen === 'overview' ? 'home' : 'case'}
      statusLabel="고객 자료"
      tabs={[]}
      navHrefs={{ home: root }}
    >
      <PlatformPageGate
        title="고객 검토 공간"
        path={root}
        loaded={identity.isLoaded}
        signedIn={identity.isSignedIn}
        error={identity.error}
        loading={identity.me === null}
        onRetry={identity.reload}
      >
        {!authorized ? (
          <ScreenNotice title="이 조직의 조회 권한이 필요합니다" />
        ) : identity.organization?.id !== props.organizationId ? (
          <ScreenPanel title="조회할 조직을 확인해 주세요">
            <p>{organization?.name}의 업무와 안건을 엽니다.</p>
            <button type="button" onClick={() => selectPlatformOrganization(props.organizationId)}>
              이 조직으로 전환
            </button>
          </ScreenPanel>
        ) : (
          <CustomerTarget key={scopeKey} {...props} scopeKey={scopeKey} />
        )}
      </PlatformPageGate>
    </EnterpriseShell>
  )
}

function CustomerTarget(
  props: EnterpriseCustomerPageProps & {
    readonly capabilities: EnterpriseCapabilities
    readonly scopeKey: string
  },
) {
  const services = useEnterpriseApiClient()
  const decisions = useEnterpriseDecisionApiClient()
  const router = useRouter()
  const { organizationId, screen, entityId, scopeKey } = props
  const load = useCallback(
    async (signal: AbortSignal) => {
      const scope = { organizationId, dataMode: 'customer' as const }
      if (screen === 'overview') {
        const [serviceList, caseList] = await Promise.all([
          readPages<BusinessServiceViewDto>(
            (cursor) =>
              services.listServices(scope, { limit: 99, ...(cursor ? { cursor } : {}), signal }),
            signal,
          ),
          readPages<DecisionCaseViewDto>(
            (cursor) => decisions.list(scope, { limit: 99, ...(cursor ? { cursor } : {}), signal }),
            signal,
          ),
        ])
        return {
          kind: 'overview' as const,
          dto: customerOverviewScreen(organizationId, serviceList, caseList),
        }
      }
      if (screen === 'service' && entityId) {
        const [service, caseList] = await Promise.all([
          services.readService(scope, entityId, { signal }),
          readPages<DecisionCaseViewDto>(
            (cursor) => decisions.list(scope, { limit: 99, ...(cursor ? { cursor } : {}), signal }),
            signal,
          ),
        ])
        return { kind: 'service' as const, dto: customerServiceScreen(service, caseList) }
      }
      if ((screen === 'decision' || screen === 'economics') && entityId) {
        const view = await decisions.read(scope, entityId, { signal })
        return { kind: 'decision' as const, view }
      }
      return { kind: 'not_connected' as const }
    },
    [services, decisions, organizationId, screen, entityId],
  )
  return (
    <EnterpriseRequest requestKey={scopeKey} load={load}>
      {(data) => {
        if (data.kind === 'overview')
          return (
            <OverviewScreen
              dto={data.dto}
              onOpenItem={(id) => {
                const item = data.dto.items.find((candidate) => candidate.id === id)
                if (item) router.push(item.href)
              }}
            />
          )
        if (data.kind === 'service')
          return (
            <ServiceScreen
              dto={data.dto}
              onOpenCase={(id) => router.push(`/enterprise/${organizationId}/decision-cases/${id}`)}
            />
          )
        if (data.kind === 'decision')
          return (
            <ScreenPanel title={data.view.revision.name}>
              <p>{data.view.revision.purpose}</p>
              <ScreenNotice title="고정된 안건 개정">
                <span>
                  개정 {data.view.revision.revisionNo} · 대안 {data.view.alternatives.length}개 ·{' '}
                  {data.view.currentDecisionRecordId === null ? '선택 전' : '선택 기록 있음'}
                </span>
              </ScreenNotice>
              <ul>
                {data.view.alternatives.map((item) => (
                  <li key={item.id}>
                    {item.name} ·{' '}
                    {item.costCoverage === 'full_tca'
                      ? 'TCA 범위'
                      : item.costCoverage === 'direct_only'
                        ? '직접 비용 범위'
                        : '비용 범위 미확인'}
                  </li>
                ))}
              </ul>
            </ScreenPanel>
          )
        return (
          <ScreenPanel title="자료 연결을 준비 중입니다">
            <p>
              이 대상의 보호 API와 화면 연결이 아직 준비되지 않았습니다. 고객 자료를 합성 값으로
              대신 표시하지 않습니다.
            </p>
            <ScreenLink href={`/enterprise/${organizationId}`}>업무와 안건으로 돌아가기</ScreenLink>
          </ScreenPanel>
        )
      }}
    </EnterpriseRequest>
  )
}
