import type { DecisionCaseViewDto } from '@/application/enterprise/dtos/decisions'
import { ScreenNotice } from './screen-primitives'
/** 현재 고정 DTO의 null만 안내한다. 후보 순서로 기준안을 추정하거나 저장하지 않는다. */
export function DecisionBaselineNotice({
  revision,
}: {
  readonly revision: Pick<
    DecisionCaseViewDto['revision'],
    'baselineAlternativeRevisionId' | 'alternativeRevisionIds'
  >
}) {
  if (revision.baselineAlternativeRevisionId !== null) return null
  const hasCandidates = revision.alternativeRevisionIds.length > 0
  return (
    <ScreenNotice warning title="비교 기준안 미지정 · BASELINE_MISSING">
      <p>
        {hasCandidates
          ? '비교 기준안으로 사용할 대안을 선택한다.'
          : '비교 기준안 대안을 먼저 추가한다.'}
      </p>
      <p>
        현재 입력과 이전 고정 평가는 보존합니다. 기준안이 명시될 때까지 새 평가 고정을 차단합니다.
      </p>
      <p>
        필요 입력: baselineAlternativeRevisionId ·{' '}
        {hasCandidates ? 'select_baseline_alternative' : 'add_baseline_alternative'}
      </p>
      <p>기준안 선택·저장 조작은 준비도 API/DTO 연결 후 제공합니다.</p>
    </ScreenNotice>
  )
}
