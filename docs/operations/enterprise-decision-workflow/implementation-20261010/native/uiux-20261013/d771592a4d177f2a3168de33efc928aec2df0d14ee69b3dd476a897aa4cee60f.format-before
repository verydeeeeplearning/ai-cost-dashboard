'use client'
import { useId, useRef, useState } from 'react'
import {
  TCA_CATEGORIES,
  TCA_LEGACY_COMPONENTS,
  type TcaCategory,
  type TcaServerLedgerDraft,
} from '@/application/enterprise/dtos/ui-editing'
import {
  MAX_DECIMAL_TEXT_LENGTH,
  editorAmountValid,
  editorQuantityAmount,
  editorAmountsEqual,
} from '@/application/enterprise/ui-number-input'
import { ScreenAction, ScreenNotice } from './screen-primitives'
import { ScreenDialog } from './screen-dialog'
import styles from './screens.module.css'
import editor from './enterprise-editor.module.css'

export const tcaCategoryNames: Record<TcaCategory, string> = {
  model_api: '월간 API',
  ai_seats: 'AI 좌석',
  compute: '컴퓨팅',
  facility_energy: '시설·전력',
  data_search: '데이터·검색',
  platform: '플랫폼',
  personnel: '인력',
  security_controls: '보안·통제',
  model_development: '모델 개발',
  change_management: '교육비',
  maintenance_support: '유지·지원',
}
type Line = TcaServerLedgerDraft['lines'][number]
const textAmount = (line: Line) =>
  line.originalAmount.status === 'calculated' ? line.originalAmount.value.amount : ''
const validAmount = (text: string, line: Line) => editorAmountValid(text, line.chargeType)
/** 초안만 변경한다. 저장·고정 결과와 서버 revision 식별자는 부모 명령이 관리한다. */
export function TcaLedgerEditor({
  draft,
  initial,
  busy,
  onChange,
  onSave,
}: {
  readonly draft: TcaServerLedgerDraft
  readonly initial: TcaServerLedgerDraft
  readonly busy: boolean
  readonly onChange: (draft: TcaServerLedgerDraft) => void
  readonly onSave: (draft: TcaServerLedgerDraft) => void
}) {
  const prefix = useId(),
    history = useRef<TcaServerLedgerDraft[]>([])
  const lastValid = useRef(
    new Map(draft.lines.map((line) => [line.sourceLineKey, textAmount(line)])),
  )
  const [errors, setErrors] = useState<Record<string, string>>({}),
    [reset, setReset] = useState(false)
  const [nextCategory, setNextCategory] = useState<TcaCategory>('personnel')
  const [undoAvailable, setUndoAvailable] = useState(false)
  const update = (next: TcaServerLedgerDraft) => {
    history.current = [...history.current.slice(-19), draft]
    setUndoAvailable(true)
    setErrors({})
    onChange(next)
  }
  const edit = (index: number, fields: Partial<Line>) =>
    update({
      ...draft,
      lines: draft.lines.map((line, i) => (i === index ? { ...line, ...fields } : line)),
    })
  const editRate = (index: number, fields: Partial<Line>) => {
    const line = { ...draft.lines[index]!, ...fields }
    let originalAmount = line.originalAmount
    try {
      if (line.quantity && line.rate && line.rateUnitQuantity) {
        originalAmount = {
          status: 'calculated',
          value: {
            amount: editorQuantityAmount(
              line.quantity.value,
              line.rate.amount,
              line.rateUnitQuantity,
            ),
            currency: line.rate.currency,
          },
        }
      }
    } catch {
      /* 미완성 입력은 초안으로 유지하고 저장 시 검증합니다. */
    }
    edit(index, { ...fields, originalAmount })
  }
  const known = draft.lines.filter(
    (line) => line.originalAmount.status === 'calculated' && line.inclusion !== 'excluded',
  ).length
  const missing = draft.boundary.categoryScope.filter(
    (category) =>
      category.status === 'included' &&
      !draft.lines.some(
        (line) =>
          line.categoryId === category.categoryId &&
          line.originalAmount.status === 'calculated' &&
          line.inclusion !== 'excluded',
      ),
  ).length
  const focusAmount = (index = 0) => document.getElementById(`${prefix}-amount-${index}`)?.focus()
  const save = () => {
    const failures: Record<string, string> = {}
    const allocationPolicy = draft.boundary.allocationPolicyRevisionId
    if (
      allocationPolicy !== null &&
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(allocationPolicy)
    )
      failures.allocationPolicy = '배부 정책 고정 개정 ID를 UUID 형식으로 입력해 주세요.'
    let first = -1
    const lines = draft.lines.map((line, index) => {
      if (
        line.originalAmount.status === 'calculated' &&
        !validAmount(line.originalAmount.value.amount, line)
      ) {
        failures[line.sourceLineKey] =
          '비용 금액은 부호 정책에 맞는 10진수여야 합니다. 마지막 유효값으로 복원했습니다.'
        if (first === -1) first = index
        const prior = lastValid.current.get(line.sourceLineKey)
        return {
          ...line,
          originalAmount: prior
            ? {
                status: 'calculated' as const,
                value: { amount: prior, currency: draft.boundary.reportingCurrency },
              }
            : {
                status: 'unknown' as const,
                reasonCode: 'AMOUNT_UNCONFIRMED',
                missingFields: ['amount'],
              },
        }
      }
      if (line.quantity) {
        try {
          if (
            !line.quantity.unit.trim() ||
            line.originalAmount.status !== 'calculated' ||
            !editorAmountsEqual(
              editorQuantityAmount(line.quantity.value, line.rate!.amount, line.rateUnitQuantity!),
              line.originalAmount.value.amount,
            )
          )
            throw new Error('수량·단가 불일치')
        } catch {
          failures[line.sourceLineKey] =
            '수량은 0 이상, 단가 분모는 양수이며 계산된 원금과 일치해야 합니다.'
          if (first === -1) first = index
        }
      }
      if (!line.assumptions.some((text) => text.trim()) || !line.ownerRole.trim()) {
        failures[line.sourceLineKey] = '비용 가정 설명과 담당 역할을 입력해 주세요.'
        if (first === -1) first = index
      }
      return line
    })
    for (const category of draft.boundary.categoryScope)
      if (['excluded', 'not_applicable'].includes(category.status) && !category.reason?.trim())
        failures[`category.${category.categoryId}`] = '제외·적용 불가 사유를 입력해 주세요.'
    if (Object.keys(failures).length) {
      setErrors(failures)
      onChange({ ...draft, lines })
      focusAmount(first)
      return
    }
    for (const line of lines)
      if (line.originalAmount.status === 'calculated')
        lastValid.current.set(line.sourceLineKey, textAmount(line))
    setErrors({})
    onSave({ ...draft, lines })
  }
  return (
    <div className={editor.stack}>
      <ScreenNotice
        title={known === 0 ? '비용 입력 전' : missing ? '일부 비용 확인' : '포함 범위 비용 확인'}
      >
        확인 비용 {known}행 · 남은 포함 분류 {missing}개. 미확인과 적용 불가를 0원으로 바꾸지
        않습니다.
      </ScreenNotice>
      <div className={styles.actions}>
        <ScreenAction
          unavailable={known > 0}
          unavailableReason="현재 확인 비용이 있습니다. 남은 입력 또는 수정을 선택해 주세요."
          onClick={() => focusAmount()}
        >
          비용 가정 입력
        </ScreenAction>
        <ScreenAction
          unavailable={!known || !missing}
          unavailableReason="부분 비용이 있을 때 남은 포함 분류를 입력합니다."
          onClick={() =>
            focusAmount(
              Math.max(
                0,
                draft.lines.findIndex((line) => line.originalAmount.status !== 'calculated'),
              ),
            )
          }
        >
          남은 비용 가정 입력
        </ScreenAction>
        <ScreenAction
          unavailable={!known || !!missing}
          unavailableReason="포함 범위 비용을 모두 확인한 뒤 수정합니다."
          onClick={() => focusAmount()}
        >
          비용 가정 수정
        </ScreenAction>
      </div>
      {errors.allocationPolicy && <p role="alert">{errors.allocationPolicy}</p>}
      <details>
        <summary>비용 포함 분류와 기간 편집</summary>
        <div className={editor.stack}>
          <p>제외·적용 불가 사유를 확인합니다. 편집한 범위는 새 원장 개정에만 적용합니다.</p>
          {(['start', 'end'] as const).map((key) => (
            <label key={key} className={styles.form}>
              비용 경계 {key === 'start' ? '시작' : '종료'} 시각
              <input
                value={draft.boundary.period[key]}
                onChange={(event) =>
                  update({
                    ...draft,
                    boundary: {
                      ...draft.boundary,
                      period: { ...draft.boundary.period, [key]: event.target.value },
                    },
                  })
                }
              />
            </label>
          ))}
          <label className={styles.form}>
            배부 정책 고정 개정 ID
            <input
              value={draft.boundary.allocationPolicyRevisionId ?? ''}
              disabled={busy}
              onChange={(event) =>
                update({
                  ...draft,
                  boundary: {
                    ...draft.boundary,
                    allocationPolicyRevisionId: event.target.value || null,
                  },
                })
              }
            />
          </label>
          <p>
            공유 배부를 연결할 때 선택 배부의 고정 개정 ID를 입력하고 원장을 저장합니다.
            기간·통화·업무 범위의 일치는 서버가 확인합니다.
          </p>
          {draft.boundary.categoryScope.map((category, index) => (
            <fieldset key={category.categoryId} className={editor.fieldset}>
              <legend>{tcaCategoryNames[category.categoryId]} 포함 경계</legend>
              <label className={styles.form}>
                포함 분류 · {tcaCategoryNames[category.categoryId]}
                <select
                  value={category.status}
                  onChange={(event) => {
                    const status = event.target.value as typeof category.status
                    update({
                      ...draft,
                      boundary: {
                        ...draft.boundary,
                        categoryScope: draft.boundary.categoryScope.map((item, i) =>
                          i === index ? { ...item, status } : item,
                        ),
                        expectedInputs: draft.boundary.expectedInputs.filter(
                          (input) =>
                            input.categoryId !== category.categoryId || status === 'included',
                        ),
                      },
                    })
                  }}
                >
                  <option value="included">포함</option>
                  <option value="unknown">미확인</option>
                  <option value="excluded">제외</option>
                  <option value="not_applicable">적용 불가</option>
                </select>
              </label>
              <label className={styles.form}>
                경계 사유 · {tcaCategoryNames[category.categoryId]}
                <input
                  value={category.reason ?? ''}
                  onChange={(event) =>
                    update({
                      ...draft,
                      boundary: {
                        ...draft.boundary,
                        categoryScope: draft.boundary.categoryScope.map((item, i) =>
                          i === index ? { ...item, reason: event.target.value || null } : item,
                        ),
                      },
                    })
                  }
                />
              </label>
              {errors[`category.${category.categoryId}`] && (
                <p role="alert">{errors[`category.${category.categoryId}`]}</p>
              )}
            </fieldset>
          ))}
        </div>
      </details>
      {draft.lines.map((line, index) => (
        <fieldset key={line.sourceLineKey} className={editor.fieldset}>
          <legend>
            {tcaCategoryNames[line.categoryId]} · {line.sourceLineKey}
          </legend>
          <label className={styles.form}>
            비용 상태 · {tcaCategoryNames[line.categoryId]}
            <select
              value={line.originalAmount.status}
              onChange={(event) =>
                edit(index, {
                  originalAmount:
                    event.target.value === 'calculated'
                      ? {
                          status: 'calculated',
                          value: {
                            amount: lastValid.current.get(line.sourceLineKey) || '0',
                            currency: draft.boundary.reportingCurrency,
                          },
                        }
                      : event.target.value === 'not_applicable'
                        ? { status: 'not_applicable', reasonCode: 'USER_NOT_APPLICABLE' }
                        : {
                            status: 'unknown',
                            reasonCode: 'AMOUNT_UNCONFIRMED',
                            missingFields: ['amount'],
                          },
                })
              }
            >
              <option value="calculated">금액 확인 · 비용 가정</option>
              <option value="unknown">미확인</option>
              <option value="not_applicable">적용 불가</option>
            </select>
          </label>
          <label className={styles.form}>
            {line.categoryId === 'change_management'
              ? '교육비 가정'
              : `${tcaCategoryNames[line.categoryId]} 비용 가정`}
            <input
              id={`${prefix}-amount-${index}`}
              inputMode="decimal"
              maxLength={MAX_DECIMAL_TEXT_LENGTH}
              value={textAmount(line)}
              aria-invalid={!!errors[line.sourceLineKey]}
              aria-describedby={errors[line.sourceLineKey] ? `${prefix}-error-${index}` : undefined}
              onChange={(event) => {
                const value = event.target.value
                edit(index, {
                  originalAmount: value.trim()
                    ? {
                        status: 'calculated',
                        value: { amount: value, currency: draft.boundary.reportingCurrency },
                      }
                    : {
                        status: 'unknown',
                        reasonCode: 'AMOUNT_UNCONFIRMED',
                        missingFields: ['amount'],
                      },
                })
                if (value && validAmount(value, line))
                  lastValid.current.set(line.sourceLineKey, value)
              }}
            />
          </label>
          {errors[line.sourceLineKey] && (
            <p role="alert" id={`${prefix}-error-${index}`}>
              {errors[line.sourceLineKey]}
            </p>
          )}
          <label>
            <input
              type="checkbox"
              checked={line.quantity !== null}
              onChange={(event) =>
                editRate(
                  index,
                  event.target.checked
                    ? {
                        quantity: { value: '1', unit: 'month' },
                        rate: {
                          amount: textAmount(line) || '0',
                          currency: draft.boundary.reportingCurrency,
                        },
                        rateUnitQuantity: '1',
                      }
                    : { quantity: null, rate: null, rateUnitQuantity: null },
                )
              }
            />{' '}
            수량·단가 입력 · {tcaCategoryNames[line.categoryId]}
          </label>
          {line.quantity && (
            <>
              <label className={styles.form}>
                수량 · {tcaCategoryNames[line.categoryId]}
                <input
                  inputMode="decimal"
                  value={line.quantity.value}
                  onChange={(event) =>
                    editRate(index, { quantity: { ...line.quantity!, value: event.target.value } })
                  }
                />
              </label>
              <label className={styles.form}>
                수량 단위 · {tcaCategoryNames[line.categoryId]}
                <input
                  value={line.quantity.unit}
                  onChange={(event) =>
                    editRate(index, { quantity: { ...line.quantity!, unit: event.target.value } })
                  }
                />
              </label>
              <label className={styles.form}>
                단가 · {tcaCategoryNames[line.categoryId]}
                <input
                  inputMode="decimal"
                  value={line.rate?.amount ?? ''}
                  onChange={(event) =>
                    editRate(index, {
                      rate: {
                        amount: event.target.value,
                        currency: draft.boundary.reportingCurrency,
                      },
                    })
                  }
                />
              </label>
              <label className={styles.form}>
                단가 분모 · {tcaCategoryNames[line.categoryId]}
                <input
                  inputMode="decimal"
                  value={line.rateUnitQuantity ?? ''}
                  onChange={(event) => editRate(index, { rateUnitQuantity: event.target.value })}
                />
              </label>
            </>
          )}
          {(['start', 'end'] as const).map((key) => (
            <label key={key} className={styles.form}>
              서비스 {key === 'start' ? '시작' : '종료'} · {tcaCategoryNames[line.categoryId]}
              <input
                value={line.servicePeriod[key]}
                onChange={(event) =>
                  edit(index, {
                    servicePeriod: { ...line.servicePeriod, [key]: event.target.value },
                  })
                }
              />
            </label>
          ))}
          <label className={styles.form}>
            인식 정책 · {tcaCategoryNames[line.categoryId]}
            <select
              value={line.recognitionPolicy}
              onChange={(event) =>
                edit(index, { recognitionPolicy: event.target.value as Line['recognitionPolicy'] })
              }
            >
              <option value="as_reported">명시한 서비스 기간 원금</option>
              <option value="equal_months">월 균등 배분</option>
              <option value="calendar_days">일 균등 배분</option>
            </select>
          </label>
          <label className={styles.form}>
            {index === 0 ? '비용 가정 설명' : `${tcaCategoryNames[line.categoryId]} 가정 설명`}
            <textarea
              value={line.assumptions.join('\n')}
              onChange={(event) =>
                edit(index, {
                  assumptions: event.target.value.split('\n').filter((text) => text.trim()),
                })
              }
            />
          </label>
          <label className={styles.form}>
            담당 역할 · {tcaCategoryNames[line.categoryId]}
            <input
              value={line.ownerRole}
              onChange={(event) => edit(index, { ownerRole: event.target.value })}
            />
          </label>
          <label className={styles.form}>
            총비용 포함 · {tcaCategoryNames[line.categoryId]}
            <select
              value={line.inclusion}
              onChange={(event) =>
                edit(index, {
                  inclusion: event.target.value as Line['inclusion'],
                  includedInLineKey: null,
                  ...(event.target.value === 'included_in_other'
                    ? {
                        originalAmount: {
                          status: 'not_applicable',
                          reasonCode: 'INCLUDED_IN_OTHER',
                        },
                        quantity: null,
                        rate: null,
                        rateUnitQuantity: null,
                      }
                    : {}),
                })
              }
            >
              <option value="separate">별도 합산</option>
              <option value="excluded">제외</option>
              <option value="unresolved">포함 미확인</option>
              <option value="included_in_other">다른 행에 포함</option>
              <option value="allocation_decomposition">배부 분해</option>
            </select>
          </label>
          {['included_in_other', 'allocation_decomposition'].includes(line.inclusion) && (
            <label className={styles.form}>
              부모 비용 행 · {tcaCategoryNames[line.categoryId]}
              <select
                value={line.includedInLineKey ?? ''}
                onChange={(event) => edit(index, { includedInLineKey: event.target.value || null })}
              >
                <option value="">부모 행 선택</option>
                {draft.lines
                  .filter((item) => item.sourceLineKey !== line.sourceLineKey)
                  .map((item) => (
                    <option key={item.sourceLineKey} value={item.sourceLineKey}>
                      {tcaCategoryNames[item.categoryId]} · {item.sourceLineKey}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <p>
            원통화 {draft.boundary.reportingCurrency} · 담당 {line.ownerRole} ·{' '}
            {draft.boundary.recognitionBasis} · 비용 가정 · {line.scope.kind}
          </p>
          {draft.lines.length > 1 && (
            <ScreenAction
              unavailable={busy}
              unavailableReason={'요청을 처리하고 있습니다.'}
              onClick={() => update({ ...draft, lines: draft.lines.filter((_, i) => i !== index) })}
            >
              이 비용 행 삭제 · {tcaCategoryNames[line.categoryId]}
            </ScreenAction>
          )}
        </fieldset>
      ))}
      <label className={styles.form}>
        추가 비용 분류
        <select
          value={nextCategory}
          onChange={(event) => setNextCategory(event.target.value as TcaCategory)}
        >
          {TCA_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {tcaCategoryNames[category]}
            </option>
          ))}
        </select>
      </label>
      <ScreenAction
        unavailable={busy || !draft.lines.length}
        unavailableReason={
          busy ? '요청을 처리하고 있습니다.' : '원장 비용 항목을 하나 이상 추가하세요.'
        }
        onClick={() => {
          const template = draft.lines[0]!
          const line: Line = {
            ...template,
            sourceLineKey: `${nextCategory}-${crypto.randomUUID()}`,
            categoryId: nextCategory,
            legacyComponent: TCA_LEGACY_COMPONENTS[nextCategory][0],
            tags: [],
            originalAmount: {
              status: 'unknown',
              reasonCode: 'AMOUNT_UNCONFIRMED',
              missingFields: ['amount'],
            },
            quantity: null,
            rate: null,
            rateUnitQuantity: null,
            fx: null,
            evidence: [],
            includedInLineKey: null,
            inclusion: 'separate',
            assumptions: [`${tcaCategoryNames[nextCategory]} 비용 · 합성 사용자 가정`],
          }
          const categories = draft.boundary.categoryScope.some(
            (category) => category.categoryId === nextCategory,
          )
            ? draft.boundary.categoryScope.map((category) =>
                category.categoryId === nextCategory
                  ? { ...category, status: 'included' as const, reason: null }
                  : category,
              )
            : [
                ...draft.boundary.categoryScope,
                {
                  categoryId: nextCategory,
                  status: 'included' as const,
                  reason: null,
                  ownerRole: line.ownerRole,
                },
              ]
          update({
            ...draft,
            boundary: { ...draft.boundary, categoryScope: categories },
            lines: [...draft.lines, line],
          })
        }}
      >
        비용 행 추가
      </ScreenAction>
      <div className={styles.actions}>
        <ScreenAction
          unavailable={busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={save}
        >
          비용 가정 원장 개정 저장
        </ScreenAction>
        <ScreenAction
          unavailable={busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => setReset(true)}
        >
          비용 초안 초기화
        </ScreenAction>
        <ScreenAction
          unavailable={busy || !undoAvailable}
          unavailableReason={
            busy ? '요청을 처리하고 있습니다.' : '되돌릴 이전 변경를 먼저 확인하세요.'
          }
          onClick={() => {
            const previous = history.current.pop()
            if (previous) {
              onChange(previous)
              setErrors({})
              setUndoAvailable(history.current.length > 0)
            }
          }}
        >
          초안 되돌리기
        </ScreenAction>
      </div>
      <ScreenDialog open={reset} title="비용 초안 초기화 확인" onCancel={() => setReset(false)}>
        <p>편집 초안을 시작 가정으로 되돌립니다. 저장 원장과 과거 고정 결과는 그대로 유지합니다.</p>
        <ScreenAction onClick={() => setReset(false)}>초기화 취소</ScreenAction>
        <ScreenAction
          onClick={() => {
            update(initial)
            setReset(false)
          }}
        >
          초안 초기화 확인
        </ScreenAction>
      </ScreenDialog>
    </div>
  )
}
