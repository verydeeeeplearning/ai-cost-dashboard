import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@/presentation/styles/tokens.css'
import { DecisionWorkspaceClient } from '@/app/enterprise/decision-workspace-client'
import { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'

const bootstrap = await fetch('/__fixture/bootstrap', { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('합성 시연 초기화 실패'); return r.json() })
const api = new PlatformApiClient({ getToken: async () => bootstrap.sessionToken })
function App() {
  const [evaluation, setEvaluation] = useState(new URLSearchParams(location.search).get('evaluationRunId') ?? bootstrap.evaluationRunId)
  useEffect(() => { const pop = () => setEvaluation(new URLSearchParams(location.search).get('evaluationRunId') ?? bootstrap.evaluationRunId); window.addEventListener('popstate', pop); return () => window.removeEventListener('popstate', pop) }, [])
  return <DecisionWorkspaceClient api={api} scope={bootstrap.scope} caseId={bootstrap.caseId} evaluationRunId={evaluation} identityKey="isolated-browser-fixture" canEvaluate onEvaluation={(id) => { history.pushState({}, '', `?evaluationRunId=${id}`); setEvaluation(id) }} />
}
createRoot(document.getElementById('root')!).render(<App />)
