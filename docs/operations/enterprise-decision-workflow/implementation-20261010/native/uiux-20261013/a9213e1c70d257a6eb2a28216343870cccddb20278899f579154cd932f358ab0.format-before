'use client'
import { useState, type Dispatch, type SetStateAction } from 'react'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { serverWorkspaceApi } from './server-workspace-session'
import { usePortfolioChoiceOptions } from './use-portfolio-choice-options'
import { PortfolioChoiceSelector } from '@/presentation/enterprise/portfolio-choice-selector'
import {
  emptyPortfolioChoiceDraft,
  portfolioChoiceRemovalReason,
  type PortfolioChoiceDraft,
} from '@/presentation/enterprise/portfolio-choice-draft'
import { ScreenAction } from '@/presentation/enterprise/screen-primitives'
import styles from '@/presentation/enterprise/screens.module.css'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'
import {
  ServerCommandErrorView,
  type ServerCommandErrorDetails,
} from '@/presentation/enterprise/server-command-error-view'
const decisions = new EnterpriseDecisionApiClient(serverWorkspaceApi)
function ChoiceRow({
  scope,
  sessionKey,
  draft,
  index,
  choices,
  busy,
  onChange,
  onRemove,
  constraints,
  accessDenied,
  onAccessDenied,
}: {
  scope: EnterpriseScope
  sessionKey: string
  draft: PortfolioChoiceDraft
  index: number
  choices: readonly PortfolioChoiceDraft[]
  busy: boolean
  onChange: Dispatch<SetStateAction<PortfolioChoiceDraft>>
  onRemove: () => void
  constraints: readonly { readonly kind: string; readonly choiceId?: string }[]
  accessDenied: boolean
  onAccessDenied: (details: ServerCommandErrorDetails | null) => void
}) {
  const clearSelection = () => {
    onChange((current) => ({
      ...current,
      caseId: null,
      reference: null,
      original: null,
      originalAuthorized: false,
      alternativeRevisionId: null,
      frozenCaseName: undefined,
      frozenAlternativeName: undefined,
    }))
  }
  const options = usePortfolioChoiceOptions(
    scope,
    sessionKey,
    decisions,
    onAccessDenied,
    clearSelection,
  )
  const removalReason = portfolioChoiceRemovalReason(choices, draft.id, constraints)
  const loading = busy || accessDenied || options.cases.loading || options.evaluations.loading
  const loadingReason = accessDenied
    ? '현재 조회 권한을 다시 확인하세요.'
    : busy
      ? '조합 작업을 처리하고 있습니다.'
      : '후보 자료를 조회하고 있습니다.'
  const safeDraft =
    accessDenied || options.cases.error || options.evaluations.error
      ? {
          ...draft,
          caseId: null,
          reference: null,
          original: null,
          originalAuthorized: false,
          alternativeRevisionId: null,
          frozenCaseName: undefined,
          frozenAlternativeName: undefined,
        }
      : draft
  return (
    <fieldset className={editor.fieldset}>
      <legend>
        후보 {index + 1}
        {safeDraft.frozenAlternativeName || safeDraft.reference
          ? ` · ${safeDraft.frozenAlternativeName ?? safeDraft.reference?.alternatives.find((row) => row.alternativeRevisionId === safeDraft.alternativeRevisionId)?.alternativeName ?? '대안 미선택'}`
          : ''}
      </legend>
      <PortfolioChoiceSelector
        draft={safeDraft}
        index={index}
        cases={accessDenied ? [] : options.cases.items}
        evaluations={accessDenied ? [] : options.evaluations.items}
        busy={loading}
        onChange={onChange}
        onCaseChange={options.selectCase}
      />
      {!accessDenied && (options.cases.loading || options.evaluations.loading) ? (
        <p role="status">후보 자료를 조회하고 있습니다.</p>
      ) : null}
      {!accessDenied && (
        <ServerCommandErrorView
          error={options.cases.error ?? options.evaluations.error ?? ''}
          details={options.cases.errorDetails ?? options.evaluations.errorDetails}
        />
      )}
      {!options.cases.loading && !options.cases.error && options.cases.items.length === 0 && (
        <p>현재 권한으로 조회할 수 있는 안건이 없습니다.</p>
      )}
      {options.caseId &&
        !options.evaluations.loading &&
        !options.evaluations.error &&
        options.evaluations.items.length === 0 && (
          <p>이 안건에 조회할 수 있는 고정 평가가 없습니다.</p>
        )}
      <ScreenAction
        unavailable={loading}
        unavailableReason={loadingReason}
        onClick={() => void options.reloadCases()}
      >
        안건 다시 조회 · 후보 {index + 1}
      </ScreenAction>
      {draft.caseId && (
        <ScreenAction
          unavailable={loading}
          unavailableReason={loadingReason}
          onClick={() => void options.readEvaluations(draft.caseId!)}
        >
          고정 평가 다시 조회 · 후보 {index + 1}
        </ScreenAction>
      )}
      {!accessDenied && options.cases.nextCursor && (
        <>
          <p>안건은 현재 목록 일부입니다.</p>
          <ScreenAction
            unavailable={loading}
            unavailableReason={loadingReason}
            onClick={() => void options.nextCases()}
          >
            안건 다음 목록 · 후보 {index + 1}
          </ScreenAction>
        </>
      )}
      {!accessDenied && options.evaluations.nextCursor && (
        <>
          <p>고정 평가는 현재 목록 일부입니다.</p>
          <ScreenAction
            unavailable={loading}
            unavailableReason={loadingReason}
            onClick={() => void options.nextEvaluations()}
          >
            평가 다음 목록 · 후보 {index + 1}
          </ScreenAction>
        </>
      )}
      <label>
        <input
          type="checkbox"
          checked={draft.selected}
          disabled={busy}
          onChange={(event) => onChange({ ...draft, selected: event.target.checked })}
        />{' '}
        조합에 포함 · 후보 {index + 1}
      </label>
      {(['startsAt', 'readyAt', 'scale', 'laborRoleId', 'exclusiveGroupId'] as const).map(
        (field) => (
          <label className={styles.form} key={field}>
            {
              (
                {
                  startsAt: '시작 시각',
                  readyAt: '준비 시각',
                  scale: '적용 규모',
                  laborRoleId: '공수 역할',
                  exclusiveGroupId: '배타 그룹',
                } as const
              )[field]
            }{' '}
            · 후보 {index + 1}
            <input
              disabled={busy}
              value={draft[field] ?? ''}
              onChange={(event) =>
                onChange({
                  ...draft,
                  [field]:
                    (field === 'readyAt' || field === 'exclusiveGroupId') && !event.target.value
                      ? null
                      : event.target.value,
                })
              }
            />
          </label>
        ),
      )}
      <label>
        <input
          type="checkbox"
          disabled={busy}
          checked={draft.required}
          onChange={(event) => onChange({ ...draft, required: event.target.checked })}
        />{' '}
        필수 후보 · {index + 1}
      </label>
      <label className={styles.form}>
        선행 후보 · {index + 1}
        <select
          multiple
          disabled={busy}
          value={[...draft.dependsOnChoiceIds]}
          onChange={(event) =>
            onChange({
              ...draft,
              dependsOnChoiceIds: Array.from(
                event.target.selectedOptions,
                (option) => option.value,
              ),
            })
          }
        >
          {choices
            .filter((row) => row.id !== draft.id)
            .map((row) => (
              <option key={row.id} value={row.id}>
                후보 {choices.indexOf(row) + 1} ·{' '}
                {row.frozenAlternativeName ?? row.reference?.caseName ?? '대안 미선택'}
              </option>
            ))}
        </select>
      </label>
      {!draft.resourcesConfirmed && (
        <p role="alert">
          이전 대안에 연결한 자원 참조를 확인하지 못했습니다. 자원 참조를 해제한 뒤 다시 연결하세요.
        </p>
      )}
      {draft.resourceUsageRevisionIds.length > 0 && (
        <>
          <details>
            <summary>연결 자원 참조</summary>
            {draft.resourceUsageRevisionIds.map((id) => (
              <p key={id} style={{ overflowWrap: 'anywhere' }}>
                {id}
              </p>
            ))}
          </details>
          <ScreenAction
            unavailable={busy}
            unavailableReason="조합 작업을 처리하고 있습니다."
            onClick={() =>
              onChange({ ...draft, resourceUsageRevisionIds: [], resourcesConfirmed: true })
            }
          >
            이전 자원 참조 해제 · 후보 {index + 1}
          </ScreenAction>
        </>
      )}
      <ScreenAction
        unavailable={busy || !!removalReason}
        unavailableReason={removalReason ?? '조합 작업을 처리하고 있습니다.'}
        onClick={onRemove}
      >
        후보 제거 · {index + 1}
      </ScreenAction>
    </fieldset>
  )
}
export function PortfolioChoiceEditor({
  scope,
  sessionKey,
  choices,
  startsAt,
  busy,
  onChange,
  constraints = [],
  onAccessDenied,
}: {
  scope: EnterpriseScope
  sessionKey: string
  choices: readonly PortfolioChoiceDraft[]
  startsAt: string
  busy: boolean
  onChange: Dispatch<SetStateAction<readonly PortfolioChoiceDraft[]>>
  constraints?: readonly { readonly kind: string; readonly choiceId?: string }[]
  onAccessDenied?: (details: ServerCommandErrorDetails | null) => void
}) {
  const [accessDenied, setAccessDenied] = useState(false)
  const deny = (details: ServerCommandErrorDetails | null) => {
    setAccessDenied(true)
    onChange((rows) =>
      rows.map((row) => ({
        ...row,
        caseId: null,
        reference: null,
        original: null,
        originalAuthorized: false,
        alternativeRevisionId: null,
        frozenCaseName: undefined,
        frozenAlternativeName: undefined,
        resourceUsageRevisionIds: [],
        resourcesConfirmed: true,
      })),
    )
    onAccessDenied?.(details)
  }
  return (
    <div className={editor.stack}>
      {accessDenied && (
        <p role="alert">
          현재 권한으로 후보 자료를 확인할 수 없습니다. 조합의 현재 조회 권한을 다시 확인하세요.
        </p>
      )}
      {choices.map((draft, index) => (
        <ChoiceRow
          key={`${sessionKey}:${draft.id}`}
          scope={scope}
          sessionKey={sessionKey}
          draft={draft}
          index={index}
          choices={choices}
          constraints={constraints}
          accessDenied={accessDenied}
          onAccessDenied={deny}
          busy={busy}
          onChange={(next) =>
            onChange((rows) =>
              rows.map((row) =>
                row.id === draft.id ? (typeof next === 'function' ? next(row) : next) : row,
              ),
            )
          }
          onRemove={() => {
            if (!portfolioChoiceRemovalReason(choices, draft.id, constraints))
              onChange((rows) => rows.filter((row) => row.id !== draft.id))
          }}
        />
      ))}
      <ScreenAction
        unavailable={busy || accessDenied}
        unavailableReason={
          accessDenied ? '현재 조회 권한을 다시 확인하세요.' : '조합 작업을 처리하고 있습니다.'
        }
        onClick={() => {
          const id = crypto.randomUUID()
          onChange((rows) => [
            ...rows,
            { ...emptyPortfolioChoiceDraft(id, startsAt), persistedId: id },
          ])
        }}
      >
        후보 추가
      </ScreenAction>
      <p>
        후보는 안건, 고정 평가, 해당 평가의 대안 순서로 선택합니다. 후보 선택은 승인·예산
        배정·지급과 별도입니다.
      </p>
    </div>
  )
}
