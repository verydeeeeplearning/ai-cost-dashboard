'use client'
import { useState } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import type {
  PresentationApiEdit,
  PresentationApiEditResult,
} from '@/application/enterprise/dtos/presentation-api-edit'
import type {
  PresentationHubDetail,
  PresentationHubBootstrap,
} from '@/application/enterprise/dtos/presentation-hub'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { DecisionWorkspaceApiClient } from '@/infrastructure/api-client/decision-workspace-api-client'
import { formatTcaCost } from '@/presentation/enterprise/tca-result-detail'
import {
  ScreenAction,
  ScreenPanel,
  ScreenTable,
  ScreenNotice,
} from '@/presentation/enterprise/screen-primitives'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import {
  serverWorkspaceApi,
  useServerCommand,
  useServerInitialLoad,
  serverRef,
  rememberServerRef,
} from '../server/server-workspace-session'
import styles from '@/presentation/enterprise/screens.module.css'
import { serverPersistentCommandKey } from '../server/server-persistent-command-key'
import pricing from '@/infrastructure/reference-data/public-economic/claude-api-2026-10-16.json'
import { usePresentationEditGuard } from '@/presentation/enterprise/presentation-edit-guard'

const decisions = new EnterpriseDecisionApiClient(serverWorkspaceApi),
  workspaces = new DecisionWorkspaceApiClient(serverWorkspaceApi)
const haiku = 'claude-haiku-4-5',
  sonnet = 'claude-sonnet-4-6'
function initialInputs(key: string): PresentationApiEdit {
  return {
    baselineModel: key === 'CS-A03' ? sonnet : haiku,
    comparisonModel: key === 'CS-A01' || key === 'CS-A03' ? sonnet : haiku,
    requests:
      key === 'CS-A03' ? '5000' : key === 'CS-A04' ? '30000' : key === 'CS-A05' ? '12000' : '2000',
    baselineInputTokens: key === 'CS-A04' ? '10000' : '3000',
    comparisonInputTokens: key === 'CS-A03' ? '30000' : key === 'CS-A04' ? '10000' : '3000',
    outputTokens: key === 'CS-A03' || key === 'CS-A04' ? '1000' : '500',
    cache: key === 'CS-A04',
    batch: key === 'CS-A05',
  }
}
export function PresentationApiEditor({
  scope,
  detail,
  bootstrap,
}: {
  readonly scope: EnterpriseScope
  readonly detail: PresentationHubDetail
  readonly bootstrap: PresentationHubBootstrap
}) {
  const [inputs, setInputs] = useState(() => initialInputs(detail.item.key)),
    [view, setView] = useState<DecisionWorkspaceDto | null>(null),
    [saved, setSaved] = useState<PresentationApiEditResult | null>(null),
    [ready, setReady] = useState(false),
    [dirty, setDirty] = useState(false)
  const command = useServerCommand(() => {
    setView(null)
  })
  usePresentationEditGuard(dirty, command.busy)
  const readSaved = async (
    refs: Omit<PresentationApiEditResult, 'inputs'>,
    signal: AbortSignal,
  ) => {
    const record = await decisions.read(scope, refs.caseId, { signal })
    const metadata = Object.fromEntries(
      record.alternatives[0]!.assumptions.filter((a) => a.field.startsWith('apiInput.')).map(
        (a) => [a.field.slice(9), a.statement],
      ),
    )
    if (
      metadata.catalogKey !== detail.item.key ||
      metadata.sessionId !== bootstrap.sessionId ||
      !record.revision.targets.some(
        (t) => t.type === 'service' && t.serviceId === detail.editing?.serviceId,
      )
    )
      throw new Error('현재 사례와 다른 비교 참조입니다.')
    const fields: PresentationApiEdit = {
      baselineModel: metadata.baselineModel as PresentationApiEdit['baselineModel'],
      comparisonModel: metadata.comparisonModel as PresentationApiEdit['comparisonModel'],
      requests: metadata.requests!,
      baselineInputTokens: metadata.baselineInputTokens!,
      comparisonInputTokens: metadata.comparisonInputTokens!,
      outputTokens: metadata.outputTokens!,
      cache: metadata.cache === 'true',
      batch: metadata.batch === 'true',
    }
    const fixed = await workspaces.read(scope, refs.caseId, refs.evaluationRunId, signal)
    signal.throwIfAborted()
    if (fixed.basis.fingerprint !== refs.fingerprint)
      throw new Error('저장한 비교 지문이 다릅니다.')
    setInputs(fields)
    setSaved({ ...refs, inputs: fields })
    setView(fixed)
    setDirty(false)
  }
  const load = async (signal: AbortSignal) => {
    const caseId = serverRef('apiEditedCase'),
      evaluationRunId = serverRef('apiEditedEvaluation'),
      fingerprint = serverRef('apiEditedFingerprint')
    if (caseId || evaluationRunId || fingerprint) {
      if (!caseId || !evaluationRunId || !fingerprint)
        throw new Error('저장한 비교 참조를 모두 확인해 주세요.')
      await readSaved({ caseId, evaluationRunId, fingerprint }, signal)
    }
    signal.throwIfAborted()
    setReady(true)
  }
  useServerInitialLoad(load, command.run)
  const edit = (patch: Partial<PresentationApiEdit>) => {
    setInputs({ ...inputs, ...patch })
    setDirty(true)
    setView(null)
  }
  const quantities = [
    ['requests', '요청 건수'],
    ['baselineInputTokens', '기준 요청당 입력 토큰'],
    ['comparisonInputTokens', '변경 요청당 입력 토큰'],
    ['outputTokens', '요청당 출력 토큰'],
  ] as const
  if ([401, 403, 404].includes(command.errorDetails?.status ?? 0))
    return (
      <>
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <ScreenAction onClick={() => void command.run(load)}>
          현재 권한으로 비교 다시 조회
        </ScreenAction>
      </>
    )
  return (
    <ScreenPanel title="모델·입력 길이 비교">
      <p>
        <a href={pricing.sourceLocation} target="_blank" rel="noreferrer">
          {pricing.publisher} 공식 가격
        </a>{' '}
        · 확인 시각 {pricing.observedAt} · 고정 시점 단가를 계획 가정으로 적용합니다.
      </p>
      <ScreenNotice title="계획 토큰 비용">
        고정한 공개 단가와 입력 조건으로 새 비교를 저장합니다. 원래 사례의 평가와 근거는 유지됩니다.
        구축·공수·전체 원가·품질·응답시간은 별도로 확인합니다.
      </ScreenNotice>
      <ServerCommandErrorView error={command.error} details={command.errorDetails} />
      <fieldset disabled={command.busy || !ready} className={styles.form}>
        {(['baselineModel', 'comparisonModel'] as const).map((key, index) => (
          <label className={styles.form} key={key}>
            {index ? '비교 모델' : '기준 모델'}
            <select value={inputs[key]} onChange={(e) => edit({ [key]: e.target.value })}>
              <option value={haiku}>Claude Haiku 4.5</option>
              <option value={sonnet}>Claude Sonnet 4.6</option>
            </select>
          </label>
        ))}
        {quantities.map(([key, label]) => (
          <label className={styles.form} key={key}>
            {label}
            <input
              inputMode="numeric"
              value={inputs[key]}
              onChange={(e) => edit({ [key]: e.target.value })}
            />
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={inputs.cache}
            onChange={(e) => edit({ cache: e.target.checked })}
          />
          비교 모델에 캐시 읽기 60%·쓰기 10% 적용
        </label>
        <label>
          <input
            type="checkbox"
            checked={inputs.batch}
            onChange={(e) => edit({ batch: e.target.checked })}
          />
          비교 모델을 배치 과금 조건으로 검토
        </label>
      </fieldset>
      <ScreenAction
        unavailable={command.busy || !ready}
        unavailableReason="입력 근거와 고정 평가를 저장하고 있습니다."
        onClick={() =>
          void command.run(async (signal) => {
            const query = new URLSearchParams({
              organizationId: scope.organizationId,
              dataMode: 'demo',
              presentationSession: bootstrap.sessionId,
              dataset: bootstrap.datasetVersion,
              case: detail.item.key,
              action: 'api-edit',
            })
            const intent = await serverPersistentCommandKey(
              `presentation-api:${scope.organizationId}:${scope.dataMode}:${bootstrap.sessionId}:${bootstrap.datasetVersion}:${detail.item.key}`,
              inputs,
            )
            signal.throwIfAborted()
            const result = await serverWorkspaceApi.request<PresentationApiEditResult>(
              '/api/enterprise/presentation?' + query,
              {
                method: 'POST',
                body: inputs,
                idempotencyKey: intent,
                signal,
              },
            )
            signal.throwIfAborted()
            rememberServerRef('apiEditedCase', result.caseId)
            rememberServerRef('apiEditedEvaluation', result.evaluationRunId)
            rememberServerRef('apiEditedFingerprint', result.fingerprint)
            await readSaved(result, signal)
          })
        }
      >
        변경 조건을 새 비교로 저장
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy || dirty}
        unavailableReason="저장하지 않은 조건은 먼저 저장하거나 취소해 주세요."
        onClick={() => void command.run(load)}
      >
        저장한 비교 다시 열기
      </ScreenAction>
      <ScreenAction
        unavailable={command.busy || !dirty}
        unavailableReason="취소할 변경이 없습니다."
        onClick={() => {
          setInputs(saved?.inputs ?? initialInputs(detail.item.key))
          setDirty(false)
          setView(null)
        }}
      >
        입력 변경 취소
      </ScreenAction>
      {command.busy && <p role="status">입력 근거·비용 원장·고정 평가를 확인하고 있습니다…</p>}
      {view && (
        <section aria-label="저장한 조건의 비교 결과">
          <ScreenTable label="저장한 모델 비교" headings={['후보', '계획 토큰 비용', '비용 범위']}>
            {view.table.map((row) => (
              <tr key={row.alternativeRevisionId}>
                <th scope="row">
                  {view.decisionCase.alternatives.find((a) => a.id === row.alternativeRevisionId)
                    ?.name ?? '모델 후보'}
                </th>
                <td>{formatTcaCost(row.cost)}</td>
                <td>직접 API 비용 범위</td>
              </tr>
            ))}
          </ScreenTable>
          <p>
            고정 비교 지문{' '}
            <span data-testid="presentation-api-fingerprint">{view.basis.fingerprint}</span>
          </p>
        </section>
      )}
    </ScreenPanel>
  )
}
