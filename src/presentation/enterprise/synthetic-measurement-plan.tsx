'use client'
import { useEffect, useState } from 'react'
import { editorNonNegative, editorUnitInterval } from '@/application/enterprise/ui-number-input'
import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import { ScreenAction, ScreenNotice, ScreenPanel } from './screen-primitives'
import styles from './screens.module.css'

interface BrowserPlan {
  readonly firstCheck: string
  readonly ownerRole: string
  readonly minimumQuality: string
  readonly maximumUnitCost: string
  readonly synthetic: true
}
/** 합성 측정 계획의 브라우저 저장이며 HTTP/DB 관측·승인 기록으로 승격하지 않는다. */
export function SyntheticMeasurementPlan({
  scope,
  serviceId,
}: {
  readonly scope: EnterpriseScopeDto
  readonly serviceId: string
}) {
  const [firstCheck, setFirstCheck] = useState(''),
    [ownerRole, setOwnerRole] = useState(''),
    [minimumQuality, setMinimumQuality] = useState(''),
    [maximumUnitCost, setMaximumUnitCost] = useState(''),
    [saved, setSaved] = useState<BrowserPlan | null>(null),
    [error, setError] = useState('')
  const key = `enterprise-synthetic-measurement-plan:${scope.organizationId}:${scope.dataMode}:${serviceId}`
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (!active) return
      try {
        const text = localStorage.getItem(key)
        if (!text) return
        const value: unknown = JSON.parse(text)
        if (
          typeof value === 'object' &&
          value !== null &&
          'synthetic' in value &&
          value.synthetic === true &&
          'firstCheck' in value &&
          typeof value.firstCheck === 'string' &&
          'ownerRole' in value &&
          typeof value.ownerRole === 'string' &&
          'minimumQuality' in value &&
          typeof value.minimumQuality === 'string' &&
          'maximumUnitCost' in value &&
          typeof value.maximumUnitCost === 'string'
        ) {
          const plan = value as BrowserPlan
          setSaved(plan)
          setFirstCheck(plan.firstCheck)
          setOwnerRole(plan.ownerRole)
          setMinimumQuality(plan.minimumQuality)
          setMaximumUnitCost(plan.maximumUnitCost)
        }
      } catch {
        setError('브라우저 측정 계획을 읽지 못했습니다. 입력은 유지합니다.')
      }
    })
    return () => {
      active = false
    }
  }, [key])
  let thresholdsValid = true
  try {
    if (minimumQuality.trim()) {
      thresholdsValid = editorUnitInterval(minimumQuality)
    }
    if (maximumUnitCost.trim()) thresholdsValid &&= editorNonNegative(maximumUnitCost)
  } catch {
    thresholdsValid = false
  }
  return (
    <ScreenPanel title="측정 계획">
      <ScreenNotice title="브라우저 측정 계획">
        내부 실적이 없어도 담당·첫 확인일·확인 임계값을 기록합니다. 서버 관측·승인·실현 ROI가
        아닙니다.
      </ScreenNotice>
      <label className={styles.form}>
        첫 확인일
        <input
          type="date"
          value={firstCheck}
          onChange={(event) => setFirstCheck(event.target.value)}
        />
      </label>
      <label className={styles.form}>
        자료 담당 역할
        <input
          maxLength={200}
          value={ownerRole}
          onChange={(event) => setOwnerRole(event.target.value)}
        />
      </label>
      <label className={styles.form}>
        필수 품질 확인 임계값
        <input
          aria-invalid={!thresholdsValid}
          value={minimumQuality}
          onChange={(event) => setMinimumQuality(event.target.value)}
        />
      </label>
      <label className={styles.form}>
        유효 결과당 최대 비용 임계값
        <input
          value={maximumUnitCost}
          onChange={(event) => setMaximumUnitCost(event.target.value)}
        />
      </label>
      <ScreenAction
        unavailable={!firstCheck || !ownerRole.trim() || !thresholdsValid}
        unavailableReason={
          !firstCheck
            ? '첫 확인 시점를 먼저 확인하세요.'
            : !ownerRole.trim()
              ? '확인 담당 역할를 먼저 확인하세요.'
              : '유효한 측정 기준를 먼저 확인하세요.'
        }
        onClick={() => {
          try {
            const plan: BrowserPlan = {
              firstCheck,
              ownerRole,
              minimumQuality,
              maximumUnitCost,
              synthetic: true,
            }
            localStorage.setItem(key, JSON.stringify(plan))
            setSaved(plan)
            setError('')
          } catch {
            setError('브라우저 저장을 완료하지 못했습니다. 입력을 보존했습니다.')
          }
        }}
      >
        측정 계획 저장
      </ScreenAction>
      {!thresholdsValid && (
        <p role="alert">품질 임계값은 0~1, 최대 비용은 0 이상의 10진수여야 합니다.</p>
      )}
      {error && <p role="alert">{error}</p>}
      {saved && (
        <p>
          저장된 브라우저 측정 계획: {saved.firstCheck} · {saved.ownerRole} · 품질{' '}
          {saved.minimumQuality || '미확인'} · 단가 {saved.maximumUnitCost || '미확인'} · 서버 실적
          없음
        </p>
      )}
    </ScreenPanel>
  )
}
