import { COPY } from '@/presentation/copy'
import styles from './evidence-button.module.css'

interface EvidenceButtonProps {
  /** 화면 낭독기가 읽는 버튼 이름이다. 어떤 금액의 근거인지 밝히고, 보이는 표기를 포함해야 한다. */
  readonly label: string
  /** 보이는 표기다. 한 카드에 근거 버튼이 여럿이면 구분하는 표기를 지정한다. 기본값은 '근거'다. */
  readonly text?: string
  readonly onClick: () => void
  /** 배치(여백, 정렬)만 지정하는 클래스다. 모양은 바꾸지 않는다. */
  readonly className?: string
}

/** 금액 옆에 두는 근거 보기 버튼이다. 모든 화면이 같은 표기와 모양을 사용한다. */
export function EvidenceButton({ label, text, onClick, className }: EvidenceButtonProps) {
  return (
    <button
      type="button"
      className={className === undefined ? styles.button : `${styles.button} ${className}`}
      aria-label={label}
      onClick={onClick}
    >
      {text ?? COPY.evidence.open}
    </button>
  )
}
