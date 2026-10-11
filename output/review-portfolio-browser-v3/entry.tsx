import { StrictMode, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@/presentation/styles/tokens.css'
import { DecisionWorkspaceReviewRequests } from '@/app/enterprise/decision-workspace-review-requests'
import { DecisionPortfolioClient } from '@/app/enterprise/decision-portfolio-client'
import { EnterpriseShell } from '@/presentation/enterprise/enterprise-shell'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { PortfolioEvaluationSelection } from '@/infrastructure/api-client/decision-portfolio-api-client'

type Bootstrap = {
  workspace: DecisionWorkspaceDto
  portfolio: { scope: EnterpriseScopeDto; portfolioId: string }
  source: string
}
const bootstrap: Bootstrap = await fetch('/__fixture/bootstrap').then((response) => response.json())
function App() {
  const [area, setArea] = useState(location.pathname.endsWith('/decision') ? 'portfolio' : 'review')
  const [session, setSession] = useState(1)
  const [denied, setDenied] = useState(false)
  const [message, setMessage] = useState('')
  const api = useMemo(
    () => new PlatformApiClient({ getToken: async () => 'synthetic-session' }),
    [],
  )
  const query = new URLSearchParams(location.search)
  const selected = (id: string, hash: string): PortfolioEvaluationSelection | undefined =>
    query.has(id) && query.has(hash)
      ? { id: query.get(id)!, fingerprint: query.get(hash)! }
      : undefined
  const command = async (path: string, body?: unknown) => {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    setMessage(
      response.ok
        ? '합성 서버 변경을 저장했습니다. 제품 화면에서 다시 조회하세요.'
        : '합성 서버 변경을 처리하지 못했습니다.',
    )
  }
  return (
    <>
      <header
        style={{
          padding: 16,
          color: 'var(--ink)',
          background: 'var(--surface)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <h1>검토 요청·투자 조합 SQL·HTTP 브라우저 검증</h1>
        <p>{bootstrap.source}</p>
        <button onClick={() => setArea('review')}>검토 요청 보기</button>
        <button onClick={() => setArea('portfolio')}>투자 조합 보기</button>
        <button
          onClick={() => {
            setSession((value) => value + 1)
            setDenied(false)
            history.replaceState(null, '', '/')
          }}
        >
          합성 세션 전환
        </button>
        <button onClick={() => void command('/__fixture/review-conflict')}>
          검토 서버 개정 변경 · 409 확인
        </button>
        <button onClick={() => void command('/__fixture/access', { area, revoke: true })}>
          현재 화면의 합성 권한 회수
        </button>
        <button onClick={() => void command('/__fixture/access', { area, revoke: false })}>
          현재 화면의 합성 권한 복원
        </button>
        <button onClick={() => void command('/__fixture/stop')}>검증 서버 종료</button>
        {message && <p role="status">{message}</p>}
      </header>
      {area === 'review' ? (
        <EnterpriseShell
          tabs={[]}
          activeArea="case"
          statusLabel="합성 SQL·HTTP 검증"
          dto={{
            title: '고정 평가 검토 요청',
            periodLabel: '합성 시연 · 고정 평가 조회',
            dataMode: bootstrap.workspace.context.dataMode,
            actions: { freeze: { reason: '검토 완료와 투자 승인은 별도입니다.' } },
          }}
        >
          {denied ? (
            <p role="alert">
              현재 읽기 검증에 실패하여 고정 평가와 검토 요청을 지웠습니다. 권한 복원 후 합성 세션을
              전환하세요.
            </p>
          ) : (
            <DecisionWorkspaceReviewRequests
              api={api}
              view={bootstrap.workspace}
              identityKey={`synthetic-session-${session}`}
              onDenied={() => setDenied(true)}
            />
          )}
        </EnterpriseShell>
      ) : (
        <DecisionPortfolioClient
          key={session}
          api={api}
          scope={bootstrap.portfolio.scope}
          portfolioId={bootstrap.portfolio.portfolioId}
          identityKey={`synthetic-session-${session}`}
          initialEvaluation={selected('evaluationId', 'fingerprint')}
          initialComparison={selected('comparisonEvaluationId', 'comparisonFingerprint')}
          onSelection={(evaluation, comparison) => {
            const next = new URLSearchParams({ dataMode: 'demo' })
            if (evaluation) {
              next.set('evaluationId', evaluation.id)
              next.set('fingerprint', evaluation.fingerprint)
            }
            if (comparison) {
              next.set('comparisonEvaluationId', comparison.id)
              next.set('comparisonFingerprint', comparison.fingerprint)
            }
            history.replaceState(null, '', `${location.pathname}?${next}`)
          }}
        />
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
