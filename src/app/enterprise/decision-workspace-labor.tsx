'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import type { DecisionLaborOptions } from '@/application/enterprise/dtos/decision-labor-options'
import type { FixDecisionAnalysisModelInput } from '@/domain/enterprise/decision-analysis-model'
import { DecisionAnalysisApiClient } from '@/infrastructure/api-client/decision-analysis-api-client'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { ScreenAction, formatScreenAmount } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import styles from '@/presentation/enterprise/decision-workspace.module.css'
import controls from '@/presentation/components/context-bar.module.css'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'

interface Props {
  readonly api: PlatformApiClient
  readonly view: DecisionWorkspaceDto
  readonly canEvaluate: boolean
  readonly onFixed: () => void
  readonly onDenied: (error: unknown) => void
}
const reasons: Record<string, string> = {
  MODEL_ALREADY_FIXED:
    '이 평가의 업무·가격 근거는 이미 고정했습니다. 대안 비용을 저장한 뒤 후속 평가에서 임금 통계를 검토할 수 있습니다.',
  MODEL_SOURCE_UNAVAILABLE: '먼저 저장된 업무·가격 조건으로 대안 비용을 검토하고 저장하세요.',
  MODEL_SOURCE_AMBIGUOUS:
    '서로 다른 업무·가격 근거가 연결되어 있습니다. 적용할 조건을 먼저 확인해야 합니다.',
  PUBLIC_LABOR_UNAVAILABLE:
    '현재 사용할 수 있는 임금 통계가 없습니다. 자료의 등록 상태와 사용 권리를 확인해야 합니다.',
  SINGLE_ROLE_UNAVAILABLE: '현재 연결은 사람 업무 역할이 하나인 대안에만 적용할 수 있습니다.',
  CURRENT_PROCESS_PERMISSION_REQUIRED: '근거 자료의 현재 계산 권한이 필요합니다.',
  WRITER_DISABLED: '임금 근거를 저장할 수 없는 상태입니다.',
  CASE_HEAD_CHANGED: '안건이 변경되었습니다. 현재 안건에서 다시 검토하세요.',
  PUBLIC_LABOR_CURRENCY_UNSUPPORTED:
    '현재 임금 통계는 원화로 비교하는 안건에만 적용할 수 있습니다.',
}
export function DecisionWorkspaceLabor(props: Props) {
  return (
    <LaborTarget
      key={`${props.view.context.organizationId}:${props.view.context.dataMode}:${props.view.context.caseId}:${props.view.context.evaluationRunId}`}
      {...props}
    />
  )
}
function LaborTarget({ api, view, canEvaluate, onFixed, onDenied }: Props) {
  const client = useMemo(() => new DecisionAnalysisApiClient(api), [api])
  const [options, setOptions] = useState<DecisionLaborOptions | null>(null)
  const [referenceIndex, setReferenceIndex] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [roleReferences, setRoleReferences] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [stale, setStale] = useState(false)
  const [saved, setSaved] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const request = useRef<AbortController | null>(null)
  const command = useRef<{ body: FixDecisionAnalysisModelInput; key: string } | null>(null)
  const phaseCommandKey = useRef<string | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const fail = (error: unknown) => {
    setMessage(platformScreenError(error).message)
    if (error instanceof PlatformApiError && [401, 403, 404].includes(error.status)) {
      setOptions(null)
      setSelected([])
      setReferenceIndex('')
      setReason('')
      command.current = null
      setUncertain(false)
      onDenied(error)
    }
  }
  const load = async () => {
    if (request.current || command.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setMessage('')
    try {
      const value = await client.laborOptions(
        view.context,
        view.context.caseId,
        view.context.evaluationRunId,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      if (
        value.format !== 'ai-cost-dashboard/decision-labor-options' ||
        value.context.organizationId !== view.context.organizationId ||
        value.context.dataMode !== view.context.dataMode ||
        value.context.caseId !== view.context.caseId ||
        value.context.caseRevisionId !== view.context.caseRevisionId ||
        value.context.evaluationRunId !== view.context.evaluationRunId
      )
        throw new Error('임금 근거의 대상이 다릅니다.')
      setOptions(value)
      setStale(false)
      setSelected((current) =>
        current.filter((id) =>
          value.alternatives.some(
            (a) => a.alternativeRevisionId === id && (a.roleId || a.roles?.length) && !a.isBaseline,
          ),
        ),
      )
      setReferenceIndex('')
    } catch (error) {
      if (!controller.signal.aborted) fail(error)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const reference =
    referenceIndex === '' ? null : (options?.references[Number(referenceIndex)] ?? null)
  const prepareRoles = async () => {
    if (request.current || stale || !canEvaluate) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    phaseCommandKey.current ??= crypto.randomUUID()
    try {
      const result = await client.prepareLaborRoles(
        { ...view.context, evaluationFingerprint: view.basis.fingerprint },
        phaseCommandKey.current,
        controller.signal,
      )
      const next = await client.laborOptions(
        view.context,
        view.context.caseId,
        view.context.evaluationRunId,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      if (
        next.context.organizationId !== view.context.organizationId ||
        next.context.dataMode !== view.context.dataMode ||
        next.context.caseId !== view.context.caseId ||
        next.context.evaluationRunId !== view.context.evaluationRunId ||
        next.context.caseRevisionId !== view.context.caseRevisionId
      )
        throw new Error('ROLE_PHASE_CONTEXT_CHANGED')
      setOptions(next)
      phaseCommandKey.current = null
      setMessage(
        result.unavailable
          ? '지원하지 않는 역할 구성은 미확인으로 남았습니다.'
          : '고정 운영 설정의 역할 대응 근거를 준비했습니다.',
      )
    } catch (error) {
      if (!controller.signal.aborted) fail(error)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const save = async () => {
    if (
      request.current ||
      stale ||
      !canEvaluate ||
      !options?.selection ||
      !reference ||
      !selected.length ||
      !reason.trim()
    )
      return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setMessage('')
    if (!command.current) {
      const laborSelections = selected.flatMap((id) => {
        const alternative = options.alternatives.find((a) => a.alternativeRevisionId === id)!
        const roles = alternative.roles?.length
          ? alternative.roles
          : [{ roleId: alternative.roleId!, phases: undefined }]
        return roles.map((role) => {
          const applied =
            options.references[Number(roleReferences[`${id}:${role.roleId}`] ?? referenceIndex)] ??
            reference
          return {
            alternativeRevisionId: id,
            roleId: role.roleId,
            ...(role.phases ? { phases: role.phases } : {}),
            reference: applied.reference,
            population: applied.population,
            timeBasis: 'worked' as const,
            reason: reason.trim(),
          }
        })
      })
      command.current = {
        key: crypto.randomUUID(),
        body: {
          ...options.selection,
          ...(options.alternatives.some(
            (a) => selected.includes(a.alternativeRevisionId) && a.rolePhaseBinding,
          )
            ? {
                rolePhaseBindings: options.alternatives
                  .filter((a) => selected.includes(a.alternativeRevisionId) && a.rolePhaseBinding)
                  .map((a) => a.rolePhaseBinding!),
              }
            : {}),
          laborSelections: [
            ...(options.selection.laborSelections ?? []).filter(
              (s) => !selected.includes(s.alternativeRevisionId),
            ),
            ...laborSelections,
          ],
        },
      }
    }
    try {
      const value = await client.fixModel(
        command.current.body,
        command.current.key,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      if (
        value.evaluationRunId !== view.context.evaluationRunId ||
        !/^[a-f0-9]{64}$/.test(value.sourceManifestHash)
      )
        throw new Error('저장한 임금 근거의 대상이 다릅니다.')
      const fixed = await client.laborOptions(
        view.context,
        view.context.caseId,
        view.context.evaluationRunId,
        controller.signal,
      )
      controller.signal.throwIfAborted()
      if (
        fixed.context.organizationId !== view.context.organizationId ||
        fixed.context.dataMode !== view.context.dataMode ||
        fixed.context.caseId !== view.context.caseId ||
        fixed.context.caseRevisionId !== view.context.caseRevisionId ||
        fixed.context.evaluationRunId !== view.context.evaluationRunId ||
        fixed.fixedModel?.id !== value.id ||
        fixed.fixedModel.sourceManifestHash !== value.sourceManifestHash
      )
        throw new Error('저장 응답과 현재 고정 근거가 다릅니다. 같은 요청으로 다시 확인하세요.')
      command.current = null
      setUncertain(false)
      setSaved(true)
      onFixed()
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error instanceof PlatformApiError && error.status < 500 && error.status !== 429) {
          command.current = null
          if (error.status === 409) setStale(true)
        }
        setUncertain(command.current !== null)
        fail(error)
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }
  const locked = busy || uncertain || saved || !canEvaluate
  return (
    <div className={editor.stack} aria-label="공개 임금으로 인건비 검토">
      <h3>공개 임금으로 인건비 검토</h3>
      <p>
        통계와 적용 대안을 선택하면 저장된 업무 시간으로 계산합니다. 사내 실측 급여가 아닌 추정이며,
        기업 부담금은 미확인으로 남습니다.
      </p>
      {!options && !saved && (
        <ScreenAction
          onClick={() => void load()}
          unavailable={busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
        >
          임금 통계 검토
        </ScreenAction>
      )}
      {options?.reasonCodes.map((code) => (
        <p key={code}>{reasons[code] ?? '임금 근거를 확인해야 합니다.'}</p>
      ))}
      {Boolean(options?.rolePhasePreparation?.length) && !saved && (
        <ScreenAction
          onClick={() => void prepareRoles()}
          unavailable={locked}
          unavailableReason={
            busy
              ? '요청을 처리하고 있습니다.'
              : uncertain
                ? '처리 결과를 확인하지 못했습니다. 같은 요청으로 다시 확인하세요.'
                : saved
                  ? '이미 고정한 기록입니다. 현재 기록을 다시 확인하세요.'
                  : '분석에 필요한 입력과 허용 조건를 먼저 확인하세요.'
          }
        >
          운영 역할 근거 준비
        </ScreenAction>
      )}
      {options?.selection && !saved && (
        <>
          <label className={styles.bars}>
            적용할 임금 통계
            <select
              className={controls.select}
              value={referenceIndex}
              disabled={locked}
              onChange={(e) => setReferenceIndex(e.target.value)}
            >
              <option value="">통계를 선택하세요</option>
              {options.references.map((ref, index) => (
                <option key={`${ref.reference.revisionId}:${ref.reference.itemId}`} value={index}>
                  {ref.publisher} · {ref.periodLabel}
                </option>
              ))}
            </select>
          </label>
          {reference && (
            <div>
              <p>
                <a href={reference.sourceLocation} target="_blank" rel="noreferrer">
                  {reference.publisher}
                </a>{' '}
                · {reference.periodLabel}
              </p>
              <p>
                월임금 {formatScreenAmount(reference.monthlyWage)}원 · 같은 모집단의 월 실근로시간{' '}
                {reference.monthlyHours}시간
              </p>
              <p>
                {reference.population.region} · {reference.population.occupation}.{' '}
                {reference.population.industry}. {reference.population.companySize}.
              </p>
              <p>근로자 집단: {reference.workerPopulation ?? '미확인'}</p>
              <p>
                {reference.payComponents.join('·')}를 포함합니다. 사회보험·퇴직·복리후생 등 기업
                부담금은 포함하지 않습니다.
              </p>
              {reference.attribution && <p>{reference.attribution}</p>}
            </div>
          )}
          <fieldset disabled={locked} className={editor.fieldset}>
            <legend>통계를 적용할 대안</legend>
            {options.alternatives
              .filter((a) => !a.isBaseline)
              .map((a) => (
                <label key={a.alternativeRevisionId}>
                  <input
                    type="checkbox"
                    disabled={!a.roleId && !a.roles?.length}
                    checked={selected.includes(a.alternativeRevisionId)}
                    onChange={(e) =>
                      setSelected((previous) =>
                        e.target.checked
                          ? [...previous, a.alternativeRevisionId]
                          : previous.filter((id) => id !== a.alternativeRevisionId),
                      )
                    }
                  />{' '}
                  {a.name} ·{' '}
                  {a.roles?.length
                    ? '고정 운영 설정의 역할별 공수'
                    : a.roleId
                      ? '단일 사람 업무 역할'
                      : '역할별 고정 근거가 미확인입니다'}
                </label>
              ))}
          </fieldset>
          {options.alternatives
            .filter((a) => selected.includes(a.alternativeRevisionId) && a.roles?.length)
            .map((a) => (
              <div key={a.alternativeRevisionId} className={editor.stack}>
                <p>
                  {a.name}의 역할 대응은 고정 운영 설정의 역할 가정입니다. 시간·임금 금액을 다시
                  입력하지 않습니다.
                </p>
                {a.roles!.map((role) => (
                  <label key={role.roleId} className={styles.bars}>
                    {role.roleId} ·{' '}
                    {role.phases
                      .map(
                        (phase) =>
                          ({
                            review: '검수',
                            accepted_adjustment: '수락 후 조정',
                            fallback: '대체 수행',
                            operations: '운영',
                          })[phase],
                      )
                      .join(' · ')}
                    <select
                      className={controls.select}
                      disabled={locked}
                      value={roleReferences[`${a.alternativeRevisionId}:${role.roleId}`] ?? ''}
                      onChange={(e) => {
                        command.current = null
                        setRoleReferences((v) => ({
                          ...v,
                          [`${a.alternativeRevisionId}:${role.roleId}`]: e.target.value,
                        }))
                      }}
                    >
                      <option value="">선택한 공통 임금 근거 적용</option>
                      {options.references.map((ref, index) => (
                        <option
                          key={`${ref.reference.revisionId}:${ref.reference.itemId}`}
                          value={String(index)}
                        >
                          {ref.publisher} · {ref.periodLabel} · {ref.population.occupation}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <p>
                  역할별 값은 참고 통계이며 실제 급여·기업 부담금이 아닙니다. 근거가 없는 구성은
                  미확인으로 유지합니다.
                </p>
              </div>
            ))}
          <label className={styles.bars}>
            통계 적용 이유
            <textarea
              className={controls.select}
              value={reason}
              maxLength={1000}
              disabled={locked}
              rows={3}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <ScreenAction
            onClick={() => void save()}
            unavailable={
              busy || stale || !canEvaluate || !reference || !selected.length || !reason.trim()
            }
            unavailableReason="통계·대안·적용 이유와 현재 저장 권한을 확인하세요."
          >
            {uncertain ? '동일 요청 다시 시도' : '임금 근거 고정'}
          </ScreenAction>
          {uncertain && (
            <p>응답을 확인하지 못했습니다. 같은 요청을 다시 보내 저장 여부를 확인하세요.</p>
          )}
        </>
      )}
      {saved && (
        <p role="status">
          임금 근거를 고정했습니다. 대안 비용을 다시 검토하고 후속 평가를 저장하세요.
        </p>
      )}
      {message && <p role="alert">{message}</p>}
      {stale && (
        <ScreenAction
          onClick={() => void load()}
          unavailable={busy}
          unavailableReason={'요청을 처리하고 있습니다.'}
        >
          현재 임금 근거 다시 조회
        </ScreenAction>
      )}
    </div>
  )
}
