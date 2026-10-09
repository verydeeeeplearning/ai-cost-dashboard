'use client'
import {
  type BillingCounterfactualDraft,
  billingFactorLabels,
  billingCounterfactualDraftIssue,
} from '@/application/enterprise/dtos/demo-billing-counterfactual'
import { ScreenNotice } from './screen-primitives'
import styles from './screens.module.css'

export function BillingCounterfactualEditor({
  draft,
  onChange,
  busy,
}: {
  readonly draft: BillingCounterfactualDraft
  readonly onChange: (value: BillingCounterfactualDraft) => void
  readonly busy: boolean
}) {
  const issue = billingCounterfactualDraftIssue(draft)
  return (
    <fieldset disabled={busy} className={styles.stack}>
      <legend>같은 엔진의 고정 TC 반사실 선택</legend>
      <label>
        <input
          type="checkbox"
          checked={draft.enabled}
          onChange={(event) => onChange({ ...draft, enabled: event.target.checked })}
        />
        고정 TC 반사실 연결
      </label>
      <ScreenNotice title="차이 설명 · 합성 고정 실행">
        미선택 단계는 미산정과 잔차를 유지합니다. 고정 실행의 비용 차이를 실현 절감이나 인과 효과로
        표시하지 않습니다.
      </ScreenNotice>
      {draft.enabled && (
        <>
          <label className={styles.form}>
            재현 고정 TC 실행 ID
            <input
              value={draft.reproducedRunId}
              onChange={(event) => onChange({ ...draft, reproducedRunId: event.target.value })}
            />
          </label>
          {draft.steps.map((step) => (
            <div className={styles.twoColumns} key={step.factor}>
              <label className={styles.form}>
                {billingFactorLabels[step.factor]} 단계 고정 TC 실행 ID
                <input
                  value={step.runId}
                  onChange={(event) =>
                    onChange({
                      ...draft,
                      steps: draft.steps.map((value) =>
                        value.factor === step.factor
                          ? { ...value, runId: event.target.value }
                          : value,
                      ),
                    })
                  }
                />
              </label>
              <label className={styles.form}>
                {billingFactorLabels[step.factor]} 단계 선택 비용행 개정 ID · 선택 입력
                <input
                  value={step.lineIds}
                  onChange={(event) =>
                    onChange({
                      ...draft,
                      steps: draft.steps.map((value) =>
                        value.factor === step.factor
                          ? { ...value, lineIds: event.target.value }
                          : value,
                      ),
                    })
                  }
                />
              </label>
            </div>
          ))}
          {issue && <p role="alert">{issue}</p>}
        </>
      )}
    </fieldset>
  )
}
