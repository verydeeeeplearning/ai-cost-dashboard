'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { DecisionWorkspaceDto } from '@/application/enterprise/dtos/decision-workspace'
import type { PublicGpuPreviewDto } from '@/application/enterprise/dtos/public-gpu-profile'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { PublicGpuApiClient } from '@/infrastructure/api-client/public-gpu-api-client'
import { enterpriseId } from '@/infrastructure/api-client/enterprise-path'
import { CostValueCell } from '@/presentation/components/cost-value-cell'
import { ScreenAction, ScreenNotice } from '@/presentation/enterprise/screen-primitives'
import { platformScreenError } from '@/presentation/platform/platform-error'
import editor from '@/presentation/enterprise/enterprise-editor.module.css'
import styles from '@/presentation/enterprise/screens.module.css'

export function DecisionWorkspaceGpu({
  api,
  view,
  canEvaluate,
  onEvaluation,
  onDenied,
}: {
  readonly api: PlatformApiClient
  readonly view: DecisionWorkspaceDto
  readonly canEvaluate: boolean
  readonly onEvaluation: (id: string) => void
  readonly onDenied: (error: unknown) => void
}) {
  const client = useMemo(() => new PublicGpuApiClient(api), [api])
  const alternatives = view.decisionCase.alternatives.filter(
    (value) => value.changeType === 'managed' || value.changeType === 'hybrid',
  )
  const companyAlternative = alternatives.find((alternative) =>
    alternative.assumptions.some(
      (assumption) =>
        assumption.field === 'company_cloud_gpu_policy' &&
        assumption.statement === 'synthetic-company-cloud-gpu/1',
    ),
  )
  const [alternativeId, setAlternativeId] = useState(
    companyAlternative?.id ?? alternatives[0]?.id ?? '',
  )
  const [preview, setPreview] = useState<PublicGpuPreviewDto | null>(null)
  const [profileId, setProfileId] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('')
  const request = useRef<AbortController | null>(null),
    key = useRef<string | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  if (view.context.dataMode !== 'demo') return null
  const selected = preview?.candidates.find((value) => value.id === profileId)
  const hasFixedCosts = view.table.some(
    (point) => point.alternativeRevisionId === alternativeId && point.tcaInputs.length > 0,
  )
  const canSave = canEvaluate && selected?.available === true && !hasFixedCosts
  const input = {
    organizationId: view.context.organizationId,
    dataMode: view.context.dataMode,
    caseId: view.context.caseId,
    evaluationRunId: view.context.evaluationRunId,
    evaluationFingerprint: view.basis.fingerprint,
    alternativeRevisionId: alternativeId,
  }
  const run = async (action: 'preview' | 'evaluate' | 'prepare') => {
    const save = action === 'evaluate'
    if (request.current || (save && !canSave) || (action === 'prepare' && !canEvaluate)) return
    const abort = new AbortController()
    request.current = abort
    setBusy(true)
    setMessage('')
    if (!save) setPreview(null)
    try {
      if (action === 'prepare') {
        key.current ??= crypto.randomUUID()
        const result = await client.prepareCloudAlternative(input, key.current, abort.signal)
        abort.signal.throwIfAborted()
        if (
          result.organizationId !== input.organizationId ||
          result.dataMode !== input.dataMode ||
          result.caseId !== input.caseId ||
          result.policyVersion !== 'synthetic-company-cloud-gpu/1' ||
          result.syntheticDependency !== true ||
          !/^[a-f0-9]{64}$/.test(result.evaluationFingerprint)
        )
          throw new Error('회사 클라우드 대안의 고정 평가를 확인하지 못했습니다.')
        enterpriseId(result.alternativeRevisionId)
        enterpriseId(result.caseRevisionId)
        const id = enterpriseId(result.evaluationRunId)
        key.current = null
        onEvaluation(id)
        return
      }
      if (save) {
        key.current ??= crypto.randomUUID()
        const result = await client.fromProfile(
          { ...input, profileCandidateId: profileId },
          key.current,
          abort.signal,
        )
        abort.signal.throwIfAborted()
        if (
          Object.entries(input).some(
            ([name, value]) => result[name as keyof typeof input] !== value,
          ) ||
          result.syntheticDependency !== true ||
          result.profileCandidateId !== profileId ||
          result.profile.id !== profileId ||
          result.profile.hosting !== 'cloud_rental' ||
          result.profile.billingUnit !== 'instance_hour' ||
          result.profile.electricityPricing !== 'not_separately_priced' ||
          result.profile.reference.normalizedHash !== selected?.reference.normalizedHash ||
          !/^[a-f0-9]{64}$/.test(result.workflowFingerprint)
        )
          throw new Error('GPU 평가의 고정 대상과 계산 단위를 확인하지 못했습니다.')
        const id = enterpriseId(result.workflowEvaluationRunId)
        key.current = null
        onEvaluation(id)
      } else {
        const result = await client.preview(input, abort.signal)
        abort.signal.throwIfAborted()
        if (
          Object.entries(input).some(
            ([name, value]) => result[name as keyof typeof input] !== value,
          ) ||
          result.selection !== 'server_profile_candidates' ||
          result.syntheticDependency !== true ||
          result.currentCustomerPriceConfirmed !== false ||
          result.measuredCapacityConfirmed !== false ||
          !result.candidates.every(
            (value) =>
              value.syntheticDependency === true &&
              value.hosting === 'cloud_rental' &&
              value.billingUnit === 'instance_hour' &&
              value.electricityPricing === 'not_separately_priced',
          )
        )
          throw new Error('공개 GPU 가격의 적용 범위와 계산 단위를 확인하지 못했습니다.')
        const nextId =
          result.candidates.find((value) => value.id === profileId && value.available)?.id ??
          result.candidates.find(
            (value) =>
              value.available ||
              (hasFixedCosts && value.reasonCode === 'EXISTING_COSTS_REQUIRE_COMBINED_LEDGER'),
          )?.id ??
          ''
        if (nextId !== profileId) key.current = null
        setProfileId(nextId)
        setPreview(result)
      }
    } catch (error) {
      if (!abort.signal.aborted) {
        setPreview(null)
        setMessage(platformScreenError(error).message)
        if (!(error instanceof PlatformApiError) || [401, 403, 404].includes(error.status))
          onDenied(error)
      }
    } finally {
      if (!abort.signal.aborted) setBusy(false)
      if (request.current === abort) request.current = null
    }
  }
  const prepareAction = !companyAlternative && (
    <ScreenAction
      unavailable={busy || !canEvaluate}
      unavailableReason={
        busy ? '회사 클라우드 대안을 준비하고 있습니다.' : '새 평가를 저장할 권한이 필요합니다.'
      }
      onClick={() => void run('prepare')}
    >
      회사 클라우드 대안 준비
    </ScreenAction>
  )
  if (!alternatives.length)
    return (
      <section aria-label="클라우드 GPU 임대 검토" className={styles.form}>
        <h3>클라우드 GPU 임대 검토</h3>
        <p>
          회사의 합성 사용 계획으로 클라우드 임대 대안을 별도로 준비합니다. 기존 자체 설비와 고정
          평가를 보존하며, 선택 기록이 있는 안건은 새로 구성하지 않습니다.
        </p>
        {prepareAction}
        {message && <p role="alert">{message}</p>}
      </section>
    )
  return (
    <section aria-label="클라우드 GPU 임대 검토" className={styles.form}>
      <h3>클라우드 GPU 임대 검토</h3>
      <p>
        공개 임대 가격과 회사의 합성 사용 계획으로 비교합니다. 계약 할인과 실제 처리 용량은
        미확인입니다. 전력비를 따로 더하지 않습니다.
      </p>
      <label className={editor.stack}>
        클라우드 대안
        <select
          value={alternativeId}
          disabled={busy}
          onChange={(event) => {
            setAlternativeId(event.target.value)
            setPreview(null)
            setProfileId('')
            setMessage('')
            key.current = null
          }}
        >
          {alternatives.map((value) => (
            <option key={value.id} value={value.id}>
              {value.name}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.actions}>
        {prepareAction}
        <ScreenAction
          unavailable={busy}
          unavailableReason="GPU 설정을 확인하고 있습니다."
          onClick={() => void run('preview')}
        >
          클라우드 GPU 비용 검토
        </ScreenAction>
        <ScreenAction
          unavailable={busy || !canSave}
          unavailableReason={
            busy
              ? 'GPU 설정을 확인하고 있습니다.'
              : hasFixedCosts
                ? '이미 고정한 비용의 포함 범위를 먼저 확인하세요.'
                : '현재 권한과 사용 가능한 회사 설정을 확인하세요.'
          }
          onClick={() => void run('evaluate')}
        >
          GPU 설정으로 새 평가
        </ScreenAction>
      </div>
      {message && <p role="alert">{message}</p>}
      {hasFixedCosts && (
        <p>
          이미 비용을 고정한 대안입니다. 임대료를 따로 더하지 않고 기존 비용의 포함 범위를 함께
          확인합니다.
        </p>
      )}
      {preview && (
        <ScreenNotice title="고정한 공개 가격과 회사 설정">
          {preview.candidates.length > 0 ? (
            <label className={editor.stack}>
              회사 GPU 설정
              <select
                value={profileId}
                disabled={busy || hasFixedCosts}
                onChange={(event) => {
                  setProfileId(event.target.value)
                  setMessage('')
                  key.current = null
                }}
              >
                {!profileId && <option value="">적용 가능한 설정 없음</option>}
                {preview.candidates.map((value) => (
                  <option key={value.id} value={value.id} disabled={!value.available}>
                    {value.title}
                    {value.available ? '' : ' · 적용 제한'}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>고정한 조건에 적용할 수 있는 공개 가격과 회사 사용 계획이 필요합니다.</p>
          )}
          {selected && (
            <>
              <p>
                {selected.provider} {selected.instanceType} · 인스턴스당 GPU{' '}
                {selected.gpusPerInstance}개 · {selected.instanceCount}대 · 대당{' '}
                {selected.billedHoursPerInstance}시간
              </p>
              <p>
                <CostValueCell
                  cost={selected.cost}
                  reasonLabel="임대료 외 비용과 실제 용량은 별도 확인이 필요합니다."
                />
              </p>
              <p>인스턴스 시간으로 계산합니다. GPU 개수를 시간에 다시 곱하지 않습니다.</p>
              <ul>
                {selected.assumptions.map((value, index) => (
                  <li key={index}>{value}</li>
                ))}
              </ul>
              <p>
                공개 가격 공표일 {selected.reference.publishedAt.slice(0, 10)} · 확보일{' '}
                {selected.reference.retrievedAt.slice(0, 10)}
              </p>
            </>
          )}
        </ScreenNotice>
      )}
    </section>
  )
}
