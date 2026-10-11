import { StrictMode, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@/presentation/styles/tokens.css'
import { DecisionReviewClient } from '@/app/enterprise/decision-review-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import type { EnterpriseScope } from '@/domain/enterprise/context'

const bootstrap: { scope: EnterpriseScope; caseId: string; evaluationRunId: string; fingerprint: string } = await fetch('/__fixture/bootstrap').then((r) => r.json())
function App() {
  const api = useMemo(() => new PlatformApiClient({ getToken: async () => 'synthetic-session' }), [])
  const [message, setMessage] = useState('')
  const command = async (path: string) => {
    const response = await fetch(path, { method: 'POST' })
    setMessage(response.ok ? '합성 서버 변경 완료' : '합성 서버 변경 실패')
  }
  return <><header style={{ padding: 16, background: 'var(--surface)', color: 'var(--ink)' }}><h1>D03 SQL·HTTP 브라우저 검증</h1><p>실제 제품 React와 로컬 PGlite·HTTP를 사용합니다. 합성 회원이며 Next·Clerk 검증은 별도입니다.</p><button onClick={() => { document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' }}>밝은·어두운 테마 전환</button><button onClick={() => void command('/__fixture/revoke')}>합성 권한 회수</button><button onClick={() => void command('/__fixture/stop')}>검증 서버 종료</button><p role="status">{message}</p></header><DecisionReviewClient {...bootstrap} api={api} identityKey="synthetic-browser" writerEnabled /></>
}
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
