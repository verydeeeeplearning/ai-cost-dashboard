'use client'
import type {
  ResourceFields,
  ContractFields,
  PortfolioFields,
} from '@/application/enterprise/use-cases/investments'
import type { UiWire } from '@/application/enterprise/dtos/ui-editing'
import { ScreenAction } from './screen-primitives'
import styles from './screens.module.css'
import editor from './enterprise-editor.module.css'

export type InvestmentDraft = UiWire<ResourceFields | ContractFields | PortfolioFields>
export function InvestmentFieldsEditor({
  draft,
  onChange,
  busy,
}: {
  readonly draft: InvestmentDraft
  readonly onChange: (draft: InvestmentDraft) => void
  readonly busy: boolean
}) {
  if ('capacity' in draft)
    return (
      <div className={editor.stack}>
        <label className={styles.form}>
          자원 가용량 가정
          <input
            value={draft.capacity?.value ?? ''}
            onChange={(event) =>
              onChange({
                ...draft,
                capacity: event.target.value.trim()
                  ? {
                      value: event.target.value,
                      unit: draft.unit,
                      period: draft.period,
                      populationId: draft.populationId,
                    }
                  : null,
              })
            }
          />
        </label>
        <p>
          기간 {draft.period.start} ~ {draft.period.end} · {draft.unit} · {draft.currency} · 모집단{' '}
          {draft.populationId} · 가용량 미입력은 미확인입니다.
        </p>
        {draft.costLines.map((line, index) => (
          <fieldset className={editor.fieldset} key={line.id}>
            <legend>공유 원천 비용 {index + 1}</legend>
            <label className={styles.form}>
              공유 원천 금액 · {index + 1}
              <input
                value={line.cost.status === 'calculated' ? line.cost.value.amount : ''}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    costLines: draft.costLines.map((row, i) =>
                      i === index
                        ? {
                            ...row,
                            cost: event.target.value.trim()
                              ? {
                                  status: 'calculated',
                                  value: { amount: event.target.value, currency: draft.currency },
                                }
                              : {
                                  status: 'unknown',
                                  reasonCode: 'RESOURCE_COST_UNKNOWN',
                                  missingFields: ['cost'],
                                },
                          }
                        : row,
                    ),
                  })
                }
              />
            </label>
            <label className={styles.form}>
              원천 비용 기준 · {index + 1}
              <select
                value={line.recognitionBasis}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    costLines: draft.costLines.map((row, i) =>
                      i === index
                        ? {
                            ...row,
                            recognitionBasis: event.target.value as typeof line.recognitionBasis,
                          }
                        : row,
                    ),
                  })
                }
              >
                <option value="cash">현금</option>
                <option value="period_cost">기간 비용</option>
                <option value="commitment">확정 지급 가정</option>
                <option value="incremental">증분</option>
                <option value="avoidable">회피 가능 가정</option>
              </select>
            </label>
            <p>
              원천 사건 {line.economicEventId} · 합성 가정. 배부 변화는 원천 전체 비용을 제거하지
              않습니다.
            </p>
          </fieldset>
        ))}
        <ScreenAction
          unavailable={busy}
          onClick={() =>
            onChange({
              ...draft,
              costLines: [
                ...draft.costLines,
                {
                  id: crypto.randomUUID(),
                  economicEventId: crypto.randomUUID(),
                  sourceLineKey: `synthetic-shared-cost-${draft.costLines.length + 1}`,
                  recognitionBasis: 'period_cost',
                  period: draft.period,
                  inclusion: 'included',
                  exclusionReason: null,
                  includedInEconomicEventId: null,
                  cost: {
                    status: 'unknown',
                    reasonCode: 'RESOURCE_COST_UNKNOWN',
                    missingFields: ['cost'],
                  },
                  provenance: { sourceKind: 'user_assumption', syntheticDependency: true },
                },
              ],
            })
          }
        >
          공유 원천 비용 행 추가
        </ScreenAction>
      </div>
    )
  if ('termination' in draft)
    return (
      <div className={editor.stack}>
        <label className={styles.form}>
          계약 상대 가정
          <input
            value={draft.counterparty}
            onChange={(event) => onChange({ ...draft, counterparty: event.target.value })}
          />
        </label>
        <label className={styles.form}>
          해지 조건
          <select
            value={draft.termination}
            onChange={(event) =>
              onChange({ ...draft, termination: event.target.value as typeof draft.termination })
            }
          >
            <option value="unknown">미확인</option>
            <option value="non_cancellable">해지 불가 가정</option>
            <option value="cancellable">해지 가능 가정</option>
          </select>
        </label>
        <label className={styles.form}>
          갱신 통지 시각 (ISO)
          <input
            value={draft.renewalNoticeAt ?? ''}
            onChange={(event) =>
              onChange({
                ...draft,
                renewalNoticeAt: event.target.value || null,
                renewalNoticeTimeZone: event.target.value ? 'UTC' : null,
              })
            }
          />
        </label>
        {(['start', 'end'] as const).map((key) => (
          <label key={key} className={styles.form}>
            계약 {key === 'start' ? '시작' : '종료'} 시각
            <input
              value={draft.effectivePeriod[key]}
              onChange={(event) =>
                onChange({
                  ...draft,
                  effectivePeriod: { ...draft.effectivePeriod, [key]: event.target.value },
                })
              }
            />
          </label>
        ))}
        <p>
          상태 {draft.status} · {draft.currency} · {draft.effectivePeriod.start} ~{' '}
          {draft.effectivePeriod.end}. 가정 계약은 실제 체결·지급이 아닙니다.
        </p>
        {draft.paymentEvents.map((event, index) => (
          <fieldset className={editor.fieldset} key={event.id}>
            <legend>가정 지급 일정 {index + 1}</legend>
            <label className={styles.form}>
              지급 시각 · {index + 1}
              <input
                value={event.at}
                onChange={(change) =>
                  onChange({
                    ...draft,
                    paymentEvents: draft.paymentEvents.map((row, i) =>
                      i === index ? { ...row, at: change.target.value } : row,
                    ),
                  })
                }
              />
            </label>
            <label className={styles.form}>
              현금 유출 금액 (음수) · {index + 1}
              <input
                value={event.amount.amount}
                onChange={(change) =>
                  onChange({
                    ...draft,
                    paymentEvents: draft.paymentEvents.map((row, i) =>
                      i === index
                        ? {
                            ...row,
                            amount: { amount: change.target.value, currency: draft.currency },
                          }
                        : row,
                    ),
                  })
                }
              />
            </label>
            <ScreenAction
              unavailable={busy}
              onClick={() =>
                onChange({
                  ...draft,
                  paymentEvents: draft.paymentEvents.filter((_, i) => i !== index),
                })
              }
            >
              가정 지급 일정 삭제 · {index + 1}
            </ScreenAction>
            <p>
              상태 {event.paymentStatus} · 신뢰 {event.confidence} · 합성 계약 가정
            </p>
          </fieldset>
        ))}
        <ScreenAction
          unavailable={busy}
          onClick={() =>
            onChange({
              ...draft,
              paymentEvents: [
                ...draft.paymentEvents,
                {
                  id: crypto.randomUUID(),
                  at: draft.effectivePeriod.start,
                  amount: { amount: '0', currency: draft.currency },
                  kind: 'payment',
                  paymentStatus: 'due',
                  confidence: 'hypothesis',
                  evidence: draft.evidence,
                },
              ],
            })
          }
        >
          가정 지급 일정 추가
        </ScreenAction>
      </div>
    )
  return (
    <div className={editor.stack}>
      <label className={styles.form}>
        조합 목적
        <textarea
          value={draft.purpose}
          onChange={(event) => onChange({ ...draft, purpose: event.target.value })}
        />
      </label>
      {draft.choices.map((choice, index) => (
        <fieldset className={editor.fieldset} key={choice.id}>
          <legend>
            고정 후보 {index + 1} · {choice.id}
          </legend>
          <label>
            <input
              type="checkbox"
              checked={draft.selectedChoiceIds.includes(choice.id)}
              onChange={(event) =>
                onChange({
                  ...draft,
                  selectedChoiceIds: event.target.checked
                    ? [...draft.selectedChoiceIds, choice.id]
                    : draft.selectedChoiceIds.filter((id) => id !== choice.id),
                })
              }
            />{' '}
            선택 안건 · 후보 {index + 1}
          </label>
          {(
            [
              'caseRevisionId',
              'alternativeRevisionId',
              'evaluationRunId',
              'evaluationFingerprint',
              'startsAt',
              'readyAt',
              'scale',
              'laborRoleId',
            ] as const
          ).map((field) => (
            <label className={styles.form} key={field}>
              {
                (
                  {
                    caseRevisionId: '검토 고정 개정',
                    alternativeRevisionId: '대안 고정 개정',
                    evaluationRunId: '평가 실행',
                    evaluationFingerprint: '평가 지문',
                    startsAt: '시작 시각',
                    readyAt: '준비 시각',
                    scale: '적용 규모',
                    laborRoleId: '공수 역할',
                  } as const
                )[field]
              }{' '}
              · 후보 {index + 1}
              <input
                value={choice[field] ?? ''}
                onChange={(event) =>
                  onChange({
                    ...draft,
                    choices: draft.choices.map((row, i) =>
                      i === index
                        ? {
                            ...row,
                            [field]:
                              field === 'readyAt' && !event.target.value
                                ? null
                                : event.target.value,
                          }
                        : row,
                    ),
                  })
                }
              />
            </label>
          ))}
          <label className={styles.form}>
            선행 후보 · {index + 1}
            <select
              multiple
              value={[...choice.dependsOnChoiceIds]}
              onChange={(event) =>
                onChange({
                  ...draft,
                  choices: draft.choices.map((row, i) =>
                    i === index
                      ? {
                          ...row,
                          dependsOnChoiceIds: Array.from(
                            event.target.selectedOptions,
                            (option) => option.value,
                          ),
                        }
                      : row,
                  ),
                })
              }
            >
              {draft.choices
                .filter((row) => row.id !== choice.id)
                .map((row) => (
                  <option key={row.id} value={row.id}>
                    후보 {draft.choices.indexOf(row) + 1} · {row.id}
                  </option>
                ))}
            </select>
          </label>
        </fieldset>
      ))}
      <ScreenAction
        unavailable={busy || !draft.choices.length}
        onClick={() =>
          onChange({
            ...draft,
            choices: [
              ...draft.choices,
              {
                ...draft.choices[0]!,
                id: crypto.randomUUID(),
                dependsOnChoiceIds: [],
                required: false,
              },
            ],
          })
        }
      >
        새 고정 후보 입력
      </ScreenAction>
      <p>
        선행 후보는 미리보기·명시적 포함을 거쳐 새 조합 개정에 반영합니다. 누락 후보를 자동
        구매·승인하지 않습니다.
      </p>
      {draft.constraints.map((constraint, index) =>
        constraint.kind === 'cash' ||
        constraint.kind === 'period_cost' ||
        constraint.kind === 'commitment' ? (
          <label className={styles.form} key={constraint.id}>
            {constraint.kind} 예산 가정 한도 · {index + 1}
            <input
              value={constraint.limit?.amount ?? ''}
              onChange={(event) =>
                onChange({
                  ...draft,
                  constraints: draft.constraints.map((row, i) =>
                    i === index
                      ? {
                          ...constraint,
                          limit: event.target.value.trim()
                            ? { amount: event.target.value, currency: draft.currency }
                            : null,
                        }
                      : row,
                  ),
                })
              }
            />
          </label>
        ) : constraint.kind === 'human_minutes' ? (
          <label className={styles.form} key={constraint.id}>
            공수 한도 분 · {constraint.roleId}
            <input
              value={constraint.limit ?? ''}
              onChange={(event) =>
                onChange({
                  ...draft,
                  constraints: draft.constraints.map((row, i) =>
                    i === index ? { ...constraint, limit: event.target.value || null } : row,
                  ),
                })
              }
            />
          </label>
        ) : null,
      )}
    </div>
  )
}
