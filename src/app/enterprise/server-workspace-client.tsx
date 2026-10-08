'use client'
import { useEffect, useState } from 'react'
import type { BusinessServiceListDto } from '@/application/enterprise/dtos/services'
import { EnterpriseApiClient } from '@/infrastructure/api-client/enterprise-api-client'
import { EnterpriseShell, enterpriseContextHref } from '@/presentation/enterprise/enterprise-shell'
import { workspaceShellContext } from '@/app/enterprise/server/server-workspace-shell-context'
import {
  ScreenAction,
  ScreenLink,
  ScreenNotice,
  ScreenPanel,
  ScreenTable,
} from '@/presentation/enterprise/screen-primitives'
import { ServerServicePanel } from '@/app/enterprise/server/server-service-panel'
import { ServerOperationsPanel } from '@/app/enterprise/server/server-operations-panel'
import { ServerWorkloadPanel } from '@/app/enterprise/server/server-workload-panel'
import { ServerInvestmentPanel } from '@/app/enterprise/server/server-investment-panel'
import { ServerReviewOutputClient } from '@/app/enterprise/server/server-review-output-client'
import { ServerDecisionPanel } from '@/app/enterprise/server/server-decision-panel'
import { ServerLedgerTcaPanel } from '@/app/enterprise/server/server-ledger-tca-panel'
import { ServerProductPanel } from '@/app/enterprise/server/server-product-panel'
import {
  serverScreenNames,
  type ServerScreenId,
  type ServerWorkspaceBootstrap,
} from '@/app/enterprise/server/server-workspace-types'
import {
  localSyntheticToken,
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
} from '@/app/enterprise/server/server-workspace-session'
import { ServerDemoClient } from './server-demo-client'
import styles from '@/presentation/enterprise/screens.module.css'
import workspaceStyles from '@/presentation/enterprise/server-workspace.module.css'
const services = new EnterpriseApiClient(serverWorkspaceApi)
function Overview({ bootstrap: b }: { bootstrap: ServerWorkspaceBootstrap }) {
  const [list, setList] = useState<BusinessServiceListDto | null>(null),
    command = useServerCommand(() => setList(null))
  const load = async (signal: AbortSignal) => {
    const v = await services.listServices(b.scenario.tca, { limit: 20, signal })
    signal.throwIfAborted()
    setList(v)
  }
  useServerInitialLoad(load, command.run)
  return (
    <ScreenPanel title="서버 업무 요약">
      {command.error && <p role="alert">{command.error}</p>}
      <ScreenAction unavailable={command.busy} onClick={() => void command.run(load)}>
        현재 서버 업무 목록 조회
      </ScreenAction>
      {list && (
        <ScreenTable label="실제 서버 업무 목록" headings={['업무', '상태', '고정 개정', '세대']}>
          {list.items.map((v) => (
            <tr key={v.service.id}>
              <th scope="row">{v.revision.name}</th>
              <td>{v.revision.lifecycleState}</td>
              <td>{v.revision.id}</td>
              <td>{v.service.generation}</td>
            </tr>
          ))}
        </ScreenTable>
      )}
    </ScreenPanel>
  )
}
export function ServerWorkspaceClient({ screenId }: { screenId: ServerScreenId }) {
  const [bootstrap, setBootstrap] = useState<ServerWorkspaceBootstrap | null>(null),
    [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    queueMicrotask(() => {
      if (!active) return
      void (async () => {
        try {
          if (!(await localSyntheticToken()))
            throw new Error('지정한 전용 localhost 합성 서버가 필요합니다.')
          const r = await fetch('/__ui-fixture/bootstrap', {
            signal: controller.signal,
            cache: 'no-store',
          })
          if (!r.ok) throw new Error('합성 고정 참조가 준비되지 않았습니다.')
          const b = (await r.json()) as ServerWorkspaceBootstrap
          controller.signal.throwIfAborted()
          setBootstrap(b)
        } catch (e) {
          if (!controller.signal.aborted)
            setError(e instanceof Error ? e.message : '서버 초기화 실패')
        }
      })()
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [])
  return (
    <EnterpriseShell
      context={bootstrap ? workspaceShellContext(bootstrap) : undefined}
      activeArea={
        screenId === 'overview'
          ? 'home'
          : screenId === 'service' || screenId === 'operations'
            ? 'case'
            : screenId === 'comparison' || screenId === 'economics'
              ? 'cost'
              : screenId === 'resources' || screenId === 'contracts'
                ? 'resource'
                : screenId === 'actuals' || screenId === 'product'
                  ? 'evidence'
                  : 'investment'
      }
      dto={{
        title: serverScreenNames[screenId],
        periodLabel: '합성 자료 · 로컬 서버 고정 개정',
        dataMode: 'demo',
        actions: { freeze: { reason: '화면별 서버 저장 버튼을 이용합니다.' } },
      }}
      navHrefs={{
        home: '/enterprise/synthetic-server/screens/overview',
        case: '/enterprise/synthetic-server/screens/service',
        cost: '/enterprise/synthetic-server/screens/comparison',
        resource: '/enterprise/synthetic-server/screens/resources',
        investment: '/enterprise/synthetic-server/screens/portfolio',
        evidence: '/enterprise/synthetic-server/screens/actuals',
      }}
      tabs={[]}
    >
      <div className={styles.stack}>
        <ScreenNotice title="전용 로컬 서버 저장">
          합성 자료를 실제 typed HTTP handler·격리 DB에 저장합니다. 고객 연동·실인증·운영 인수는
          별도입니다.
        </ScreenNotice>
        <nav aria-label="서버 11개 화면" className={workspaceStyles.screenNav}>
          {Object.entries(serverScreenNames).map(([id, label]) => (
            <ScreenLink
              key={id}
              href={enterpriseContextHref(
                `/enterprise/synthetic-server/screens/${id}`,
                bootstrap ? workspaceShellContext(bootstrap) : undefined,
              )}
            >
              {label}
            </ScreenLink>
          ))}
        </nav>
        {error && <p role="alert">{error}</p>}
        {!bootstrap && !error && <p role="status">서버 고정 참조 확인 중</p>}
        {bootstrap && (
          <>
            {screenId === 'overview' && <Overview bootstrap={bootstrap} />}
            {(screenId === 'comparison' || screenId === 'reviews') && (
              <ServerDecisionPanel bootstrap={bootstrap} review={screenId === 'reviews'} />
            )}
            {screenId === 'reviews' && <ServerReviewOutputClient />}
            {screenId === 'service' && (
              <>
                <ServerServicePanel bootstrap={bootstrap} />
                <ServerWorkloadPanel bootstrap={bootstrap} />
              </>
            )}
            {screenId === 'operations' && <ServerOperationsPanel bootstrap={bootstrap} />}
            {(screenId === 'resources' || screenId === 'contracts' || screenId === 'portfolio') && (
              <ServerInvestmentPanel
                bootstrap={bootstrap}
                kind={
                  screenId === 'resources'
                    ? 'resource'
                    : screenId === 'contracts'
                      ? 'contract'
                      : 'portfolio'
                }
              />
            )}
            {screenId === 'economics' && <ServerLedgerTcaPanel bootstrap={bootstrap} />}
            {screenId === 'actuals' && (
              <ServerDemoClient
                embedded
                initialScreen={screenId === 'actuals' ? '실적·경제성' : 'TC 고정'}
              />
            )}
            {screenId === 'product' && <ServerProductPanel bootstrap={bootstrap} />}
          </>
        )}
      </div>
    </EnterpriseShell>
  )
}
