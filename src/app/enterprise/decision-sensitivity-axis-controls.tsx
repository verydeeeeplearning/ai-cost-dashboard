'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import type { DecisionSensitivityAxesView } from '@/application/enterprise/dtos/decision-sensitivity-axes'
import type { DecisionSensitivityAxis } from '@/domain/enterprise/decision-multi-axis-sensitivity'
import { DecisionAnalysisApiClient } from '@/infrastructure/api-client/decision-analysis-api-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { ScreenAction, ScreenPanel, ScreenTable } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import styles from '@/presentation/enterprise/screens.module.css'

export function DecisionSensitivityAxisControls({
  api,
  view,
  canEvaluate,
  onStart,
  onDenied,
}: {
  readonly api: PlatformApiClient
  readonly view: DecisionWorkspaceDto
  readonly canEvaluate: boolean
  readonly onStart: (fixed: DecisionSensitivityAxesView, axis: DecisionSensitivityAxis) => void
  readonly onDenied: (error: unknown) => void
}) {
  const client = useMemo(() => new DecisionAnalysisApiClient(api), [api])
  const [fixed, setFixed] = useState<DecisionSensitivityAxesView | null>(null),
    [axis, setAxis] = useState<DecisionSensitivityAxis | ''>(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null),
    key = useRef<string | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const input = {
    organizationId: view.context.organizationId,
    dataMode: view.context.dataMode,
    caseId: view.context.caseId,
    evaluationRunId: view.context.evaluationRunId,
    evaluationFingerprint: view.basis.fingerprint,
  }
  const run = async (prepare: boolean) => {
    if (request.current || (prepare && (!canEvaluate || !fixed?.actions.prepare.allowed))) return
    const previous = fixed,
      controller = new AbortController()
    request.current = controller
    setBusy(true)
    setMessage('')
    setFixed(null)
    try {
      if (prepare) key.current ??= crypto.randomUUID()
      const value = prepare
        ? await client.prepareSensitivityAxes(previous!.context, key.current!, controller.signal)
        : await client.sensitivityAxes(input, controller.signal)
      controller.signal.throwIfAborted()
      if (
        value.format !== 'ai-cost-dashboard/decision-sensitivity-axes' ||
        value.syntheticDependency !== true ||
        Object.entries(input).some(
          ([name, v]) => value.context[name as keyof typeof input] !== v,
        ) ||
        value.context.caseRevisionId !== view.context.caseRevisionId ||
        !/^[a-f0-9]{64}$/.test(value.context.modelSourceManifestHash) ||
        (prepare &&
          (!value.fixedPolicy ||
            value.context.modelSourceManifestHash !== previous?.context.modelSourceManifestHash))
      )
        throw new Error('변화 가정의 고정 평가와 모델을 확인하지 못했습니다.')
      if (prepare) key.current = null
      setFixed(value)
      setAxis(
        value.axes.find((v) => v.axis === axis && v.allowed)?.axis ??
          value.axes.find((v) => v.allowed)?.axis ??
          '',
      )
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessage(platformScreenError(error).message)
        if (!(error instanceof PlatformApiError) || [401, 403, 404].includes(error.status))
          onDenied(error)
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  if (view.context.dataMode !== 'demo') return null
  const selected = fixed?.axes.find((v) => v.axis === axis)
  return (
    <ScreenPanel title="가정 변화의 비용 영향" className={styles.form}>
      <p>
        회사가 선언한 낮음·기준·높음 범위를 비교합니다. 확률이나 신뢰구간이 아니며, 실제 품질 충족과
        투자 승인을 뜻하지 않습니다.
      </p>
      <div className={styles.actions}>
        <ScreenAction
          unavailable={busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
          onClick={() => void run(false)}
        >
          변화 가정 확인
        </ScreenAction>
        {fixed?.actions.prepare.allowed && (
          <ScreenAction
            unavailable={busy || !canEvaluate}
            unavailableReason={
              busy
                ? '요청을 처리하고 있습니다.'
                : '분석에 필요한 입력과 허용 조건를 먼저 확인하세요.'
            }
            onClick={() => void run(true)}
          >
            회사 변화 가정 고정
          </ScreenAction>
        )}
      </div>
      {busy && <p role="status">고정 평가와 변화 가정을 확인하고 있습니다.</p>}
      {message && <p role="alert">{message}</p>}
      {fixed && (
        <>
          {fixed.axes
            .filter((value) => !value.allowed)
            .map((value) => (
              <p key={value.axis}>
                {value.label}: 필요한 고정 근거가 없어 현재 범위에서 분석할 수 없습니다.
              </p>
            ))}
          <label>
            비교할 변화
            <select
              value={axis}
              disabled={busy}
              onChange={(e) => setAxis(e.target.value as DecisionSensitivityAxis)}
            >
              <option value="" disabled>
                분석 가능한 변화를 선택하세요
              </option>
              {fixed.axes.map((v) => (
                <option key={v.axis} value={v.axis} disabled={!v.allowed}>
                  {v.label}
                  {v.allowed ? '' : ' · 근거 필요'}
                </option>
              ))}
            </select>
          </label>
          {selected && (
            <>
              <p>{selected.reason}</p>
              {selected.axis === 'assumption_scenarios' ? (
                <ScreenTable
                  label="허용된 회사 가정 조합"
                  headings={['시나리오', '수요', '임금 배율', 'USD 환율', 'GPU 활용률']}
                >
                  {fixed.scenarios.map((s) => (
                    <tr key={s.id}>
                      <th scope="row">{s.label}</th>
                      <td>{s.demand}</td>
                      <td>{s.wageMultiplier}</td>
                      <td>{s.usdFxRate ?? '고정값 유지'}</td>
                      <td>{s.gpuUtilization ?? '고정값 유지'}</td>
                    </tr>
                  ))}
                </ScreenTable>
              ) : (
                <ScreenTable
                  label="고정할 시나리오 범위"
                  headings={['낮음', '기준', '높음', '단위', '유효 범위']}
                >
                  <tr>
                    <td>{selected.low ?? '미확인'}</td>
                    <td>{selected.base ?? '미확인'}</td>
                    <td>{selected.high ?? '미확인'}</td>
                    <td>{selected.unit}</td>
                    <td>
                      {selected.validDomain.min ?? '미확인'} ~{' '}
                      {selected.validDomain.max ?? '미확인'}
                    </td>
                  </tr>
                </ScreenTable>
              )}
              <ScreenAction
                unavailable={
                  busy ||
                  !canEvaluate ||
                  !fixed.fixedPolicy ||
                  !fixed.actions.enqueue.allowed ||
                  !selected.allowed
                }
                unavailableReason="고정한 회사 정책과 분석 권한이 필요합니다."
                onClick={() => {
                  if (
                    fixed.fixedPolicy &&
                    fixed.actions.enqueue.allowed &&
                    selected.allowed &&
                    canEvaluate &&
                    !busy
                  )
                    onStart(fixed, selected.axis)
                }}
              >
                선택한 변화 영향 분석
              </ScreenAction>
            </>
          )}
        </>
      )}
    </ScreenPanel>
  )
}
