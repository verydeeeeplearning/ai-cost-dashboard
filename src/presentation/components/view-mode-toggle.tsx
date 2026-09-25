import type { ViewMode } from '@/application/ports/share-state-codec'
import { COPY } from '@/presentation/copy'
import styles from './view-mode-toggle.module.css'

const MODES: readonly ViewMode[] = ['review', 'presentation']

interface ViewModeToggleProps {
  readonly value: ViewMode
  readonly onChange: (mode: ViewMode) => void
}

/** 검토 보기와 발표 보기를 전환한다. 발표 보기는 결론 영역만, 검토 보기는 근거 영역까지 표시한다. */
export function ViewModeToggle({ value, onChange }: ViewModeToggleProps) {
  return (
    <div role="group" aria-label={COPY.summaryPage.viewModeGroup} className={styles.group}>
      {MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          className={styles.button}
          aria-pressed={value === mode}
          onClick={() => onChange(mode)}
        >
          {COPY.summaryPage.viewModes[mode]}
        </button>
      ))}
    </div>
  )
}
