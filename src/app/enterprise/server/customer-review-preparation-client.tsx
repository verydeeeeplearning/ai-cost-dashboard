'use client'
import { ServerCommandErrorView } from '@/presentation/enterprise/server-command-error-view'
import { ServerCustomerReviewMaterialsPanel } from './server-customer-review-materials-panel'
import { ServerCustomerReviewInitialPanel } from './server-customer-review-initial-panel'
import { useState } from 'react'
import { CreateEnterpriseCustomerReview } from '@/application/enterprise/use-cases/create-customer-review'
import {
  ENTERPRISE_EVIDENCE_FIXTURE_IDS,
  type EnterpriseEvidenceFixtureId,
} from '@/application/enterprise/evidence-demo-fixtures'
import {
  BrowserCustomerReviewPreparationRepository,
  type CustomerReviewPreparation,
  type CustomerReviewPreparationState,
  type CustomerReviewMockInput,
} from '@/infrastructure/persistence/browser-customer-review-preparation-repository'
import {
  ScreenAction,
  ScreenNotice,
  ScreenPanel,
  ScreenLink,
} from '@/presentation/enterprise/screen-primitives'
import { ScreenDialog } from '@/presentation/enterprise/screen-dialog'
import { useServerCommand, useServerInitialLoad } from './server-workspace-session'
import styles from '@/presentation/enterprise/enterprise-editor.module.css'
const repository = new BrowserCustomerReviewPreparationRepository()
export function CustomerReviewPreparationClient() {
  const [state, setState] = useState<CustomerReviewPreparationState | null>(null),
    [fixture, setFixture] = useState<EnterpriseEvidenceFixtureId>('OPS-MONTH')
  const [prepared, setPrepared] = useState<CustomerReviewPreparation | null>(null),
    [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({}),
    [confirm, setConfirm] = useState<'prepare' | 'mock' | null>(null)
  const command = useServerCommand(() => {
    setPrepared(null)
    setConfirm(null)
  })
  const load = async (signal: AbortSignal) => {
    const current = await repository.read()
    signal.throwIfAborted()
    setState(current)
    const last = current.records.at(-1)
    setPrepared(last?.preparation ?? null)
    setDrafts(Object.fromEntries((last?.mockInputs ?? []).map((x) => [x.field, x.value])))
  }
  useServerInitialLoad(load, command.run)
  return (
    <main className={styles.stack}>
      <h1>합성 사례에서 빈 검토 입력서 준비</h1>
      <ScreenNotice title="입력서 준비 · 고객 연결 보류">
        기존 application prepare 계약으로 새 식별자와 미입수 목록을 준비합니다. 아래 기록은 이
        브라우저의 합성 준비서이며 서버 고객 공간·실적·승인·지급이 아닙니다. 서버 초기 입력서는 별도
        확인 버튼으로 저장합니다. 고정 typed 합성 자료의 교체·평가는 아래에서 확인하며 실제 고객
        연결은 보류합니다.
      </ScreenNotice>
      <ScreenLink href="/enterprise/synthetic-server/screens/overview">
        서버 업무 요약으로 돌아가기
      </ScreenLink>
      <ScreenPanel title="복제할 구조의 입력서">
        <ServerCommandErrorView error={command.error} details={command.errorDetails} />
        <label>
          합성 구조 선택
          <select
            aria-label="합성 구조 선택"
            disabled={command.busy}
            value={fixture}
            onChange={(e) => setFixture(e.target.value as EnterpriseEvidenceFixtureId)}
          >
            {ENTERPRISE_EVIDENCE_FIXTURE_IDS.map((id) => (
              <option key={id}>{id}</option>
            ))}
          </select>
        </label>
        <ScreenAction
          unavailable={command.busy || !state}
          unavailableReason={
            command.busy ? '요청을 처리하고 있습니다.' : '현재 준비 상태를 먼저 확인하세요.'
          }
          onClick={() => setConfirm('prepare')}
        >
          새 빈 검토 입력서 준비 확인
        </ScreenAction>
        <ScreenAction
          unavailable={command.busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => void command.run(load)}
        >
          브라우저 준비서 다시 조회
        </ScreenAction>
        <p>브라우저 초안은 서버 초기 입력서와 별도 기록 · CUSTOMER-01~05 보류</p>
        {prepared && (
          <div data-testid="customer-review-prepared" className={styles.stack}>
            <p>
              브라우저 준비서 {prepared.id} · 새 개정 {prepared.revisionId} · {prepared.dataMode} ·{' '}
              {prepared.status}
            </p>
            <p>
              감사 전용 원본 {prepared.derivedFrom.fixtureRevisionId} ·{' '}
              {prepared.derivedFrom.relationship} · 계산 입력/원문 조회 권한 없음
            </p>
            <p>
              내부 금액 미복제 · 관측 {prepared.observations.length}개 · 공개 참조{' '}
              {prepared.publicReferences.length}개 · 고객 성과 미산정
            </p>
            {prepared.requirements.map((need) => (
              <fieldset key={need.key} disabled={command.busy}>
                <legend>
                  {need.question} · {need.ownerRole} · {need.status}
                </legend>
                <p>{need.missingReason}</p>
                {need.requiredFields.map((field) => (
                  <label key={field}>
                    합성 대체자료 초안 · {field}
                    <input
                      value={drafts[field] ?? ''}
                      onChange={(e) => setDrafts({ ...drafts, [field]: e.target.value })}
                    />
                  </label>
                ))}
              </fieldset>
            ))}
            <ScreenAction
              unavailable={command.busy || !Object.values(drafts).some((x) => x.trim())}
              unavailableReason={
                command.busy ? '요청을 처리하고 있습니다.' : '준비할 자료 내용을 입력하세요.'
              }
              onClick={() => setConfirm('mock')}
            >
              일부 합성 입력서 기록 확인
            </ScreenAction>
            <p data-testid="customer-review-mock-scope">
              기록한 합성 초안:{' '}
              {(state?.records.at(-1)?.mockInputs ?? [])
                .map((x) => `${x.field}=${x.value} · ${x.sourceKind}`)
                .join(' / ') || '없음'}{' '}
              · 나머지 자료 미입수 · 실적 확정 없음
            </p>
          </div>
        )}
        <ScreenDialog
          open={!!confirm}
          title="브라우저 합성 입력서 기록 확인"
          onCancel={() => setConfirm(null)}
        >
          <p>
            합성 내부 값과 관측을 고객 실적으로 복제하지 않습니다. 서버 저장·고객 공간 생성은
            실행하지 않습니다.
          </p>
          <ScreenAction
            unavailable={command.busy}
            unavailableReason={'요청을 처리하고 있습니다.'}
            onClick={() => setConfirm(null)}
          >
            입력서 기록 취소
          </ScreenAction>
          <ScreenAction
            unavailable={command.busy || !state}
            unavailableReason={
              command.busy ? '요청을 처리하고 있습니다.' : '현재 준비 상태를 먼저 확인하세요.'
            }
            onClick={() =>
              void command.run(async (signal) => {
                if (!state) return
                const plan =
                  confirm === 'prepare'
                    ? new CreateEnterpriseCustomerReview({
                        next: () => crypto.randomUUID(),
                      }).prepare(fixture)
                    : prepared
                if (!plan) return
                const inputs: CustomerReviewMockInput[] =
                  confirm === 'prepare'
                    ? []
                    : Object.entries(drafts)
                        .filter(([, value]) => value.trim())
                        .map(([field, value]) => ({
                          field,
                          value: value.trim(),
                          sourceKind: 'synthetic_fixture',
                          status: 'mock_draft',
                        }))
                const record = {
                  id: crypto.randomUUID(),
                  preparation: plan,
                  mockInputs: inputs,
                  syntheticDependency: inputs.length > 0,
                  execution: 'browser_preparation_only' as const,
                  commandKey: crypto.randomUUID(),
                }
                const next = await repository.append(state.generation, record)
                signal.throwIfAborted()
                setState(next)
                setPrepared(plan)
                setDrafts(Object.fromEntries(inputs.map((x) => [x.field, x.value])))
                setConfirm(null)
              })
            }
          >
            브라우저 합성 준비서 기록
          </ScreenAction>
        </ScreenDialog>
      </ScreenPanel>
      <ServerCustomerReviewInitialPanel key={fixture} fixtureId={fixture} />
      <ServerCustomerReviewMaterialsPanel />
    </main>
  )
}
