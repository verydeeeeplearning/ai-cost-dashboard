import { describe, expect, it } from 'vitest'
import {
  experimentIssueText,
  fieldOf,
  impactText,
  missingText,
  rateText,
  savingsOf,
  effectText,
  skipReasonText,
} from '@/presentation/view-models/experiment-text'

const workloadName = (workloadId: string) => `업무 ${workloadId}`
const optionName = (optionId: string) => `대안 ${optionId}`

describe('experiment-text', () => {
  it('실험 설정 경로의 마지막 항목을 입력 칸 이름으로 사용한다', () => {
    // Act & Assert
    expect(fieldOf('experiments.promptCaching.readShare')).toBe('readShare')
    expect(missingText(['experiments.promptCaching.readShare', 'experiments.x.workloadIds'])).toBe(
      '입력할 값: 캐시 읽기 비중(%), 적용 업무',
    )
  })

  it('범위 오류는 입력 칸의 허용 범위를, 다른 오류는 코드별 문구를 표시한다', () => {
    // Act & Assert
    expect(
      experimentIssueText({
        path: 'experiments.batchProcessing.share',
        code: 'OUT_OF_RANGE',
        message: '허용 범위를 벗어났다',
      }),
    ).toBe('0%보다 크고 100% 이하로 입력한다.')
    expect(
      experimentIssueText({
        path: 'experiments.promptCaching',
        code: 'SHARE_SUM_EXCEEDED',
        message: '합이 1을 넘는다',
      }),
    ).toBe('캐시 읽기 비중과 쓰기 비중의 합은 100% 이하여야 한다.')
    expect(experimentIssueText({ path: 'x', code: 'UNLISTED', message: '원문' })).toBe('원문')
  })

  it('적용하지 않은 사유에 하위 대안이 충족하지 않는 조건을 함께 표시한다', () => {
    // Act & Assert
    expect(skipReasonText({ reason: 'GPU_OPTION', violations: [] })).toBe('GPU 대안 선택')
    expect(
      skipReasonText({
        reason: 'ROUTED_OPTION_INELIGIBLE',
        violations: ['DATA_CONSTRAINT', 'RESPONSE_SPEED_INSUFFICIENT'],
      }),
    ).toBe('하위 대안이 업무 조건 미충족(자체 관리 환경 필요, 응답 속도 부족)')
  })

  it('비용 외에 확인할 영향을 문장으로 바꾼다', () => {
    // Act & Assert
    expect(
      impactText(
        {
          code: 'QUALITY_TIER_BELOW_REQUIRED',
          workloadId: 'agent',
          share: '0.7',
          required: 'flagship',
          offered: 'balanced',
        },
        workloadName,
        optionName,
      ),
    ).toBe(
      '업무 agent: 요청의 70%를 요구 품질 등급(Flagship)보다 낮은 Balanced 등급 대안으로 처리한다.',
    )
    expect(
      impactText(
        { code: 'COMMITMENT_MONTHS', optionId: 'gpu', months: '0' },
        workloadName,
        optionName,
      ),
    ).toBe('대안 gpu: 약정 없음')
    expect(
      impactText(
        { code: 'COMMITMENT_MONTHS', optionId: 'gpu', months: '12' },
        workloadName,
        optionName,
      ),
    ).toBe('대안 gpu: 약정 기간 12개월')
    expect(
      impactText(
        { code: 'UTILIZATION_INCREASED', from: '0.75', to: '0.9' },
        workloadName,
        optionName,
      ),
    ).toBe('GPU 가동률을 75%에서 90%로 높이면 요청 대기 시간이 늘 수 있다.')
  })

  it('변화율이 0이면 변화 없음으로, 그 외에는 증감 방향과 함께 표시한다', () => {
    // Act & Assert
    expect(rateText({ status: 'calculated', value: '0' })).toBe('변화 없음')
    expect(rateText({ status: 'calculated', value: '-0.043074' })).toBe('4.31% 낮음')
    expect(rateText({ status: 'calculated', value: '0.5' })).toBe('50% 높음')
  })

  it('차이 금액의 부호를 바꿔 절감액을 만들고, 환산 전 금액의 부호도 바꾼다', () => {
    // Act & Assert
    expect(
      savingsOf({
        amount: '-1530',
        currency: 'KRW',
        original: { amount: '-1.53', currency: 'USD' },
      }),
    ).toEqual({ amount: '1530', currency: 'KRW', original: { amount: '1.53', currency: 'USD' } })
    expect(savingsOf({ amount: '0', currency: 'USD' })).toEqual({ amount: '0', currency: 'USD' })
  })

  it.each<[string, string]>([
    ['-1530', '$1.53K 절감'],
    ['945000', '$945K 증가'],
    ['0', '변화 없음'],
  ])('기준 대비 차이 %s는 음수 절감액 대신 %s로 표기한다', (amount, expected) => {
    // Act & Assert
    expect(effectText({ status: 'calculated', value: { amount, currency: 'USD' } })).toBe(expected)
  })

  it('산정하지 못한 차이는 상태를 표기한다', () => {
    // Act & Assert
    expect(effectText({ status: 'unknown', reasonCode: 'X', missingFields: [] })).toBe('미산정')
  })
})
