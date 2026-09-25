import { useRef, type KeyboardEvent } from 'react'
import type { DecisionQuestionTypeDto } from '@/application/dtos/decision-summary'
import { COPY } from '@/presentation/copy'
import styles from './question-tabs.module.css'

export const QUESTION_TYPES: readonly DecisionQuestionTypeDto[] = [
  'budget',
  'deployment_mix',
  'savings',
]

interface QuestionTabsProps {
  readonly value: DecisionQuestionTypeDto
  readonly onChange: (question: DecisionQuestionTypeDto) => void
  readonly tabId: (question: DecisionQuestionTypeDto) => string
  readonly panelId: string
}

/**
 * 결정 질문 탭이다. WAI-ARIA 탭 패턴을 따라 선택한 탭만 Tab 키로 들어가고,
 * 왼쪽·오른쪽 화살표, Home, End 키로 탭을 옮기면 바로 선택한다.
 */
export function QuestionTabs({ value, onChange, tabId, panelId }: QuestionTabsProps) {
  const tabs = useRef(new Map<DecisionQuestionTypeDto, HTMLButtonElement>())
  const move = (question: DecisionQuestionTypeDto) => {
    onChange(question)
    tabs.current.get(question)?.focus()
  }
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const index = QUESTION_TYPES.indexOf(value)
    const last = QUESTION_TYPES.length - 1
    const targets: Readonly<Record<string, number>> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }
    const target = targets[event.key]
    const question = target === undefined ? undefined : QUESTION_TYPES[target]
    if (question !== undefined) {
      event.preventDefault()
      move(question)
    }
  }
  return (
    <div role="tablist" aria-label={COPY.summaryPage.questionTabs} className={styles.tabs}>
      {QUESTION_TYPES.map((question) => (
        <button
          key={question}
          ref={(element) => {
            if (element === null) {
              tabs.current.delete(question)
            } else {
              tabs.current.set(question, element)
            }
          }}
          id={tabId(question)}
          type="button"
          role="tab"
          aria-selected={value === question}
          aria-controls={panelId}
          tabIndex={value === question ? 0 : -1}
          className={styles.tab}
          onClick={() => onChange(question)}
          onKeyDown={onKeyDown}
        >
          {COPY.summaryPage.questions[question]}
        </button>
      ))}
    </div>
  )
}
