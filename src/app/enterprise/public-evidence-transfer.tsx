'use client'

import { useEffect, useRef, useState } from 'react'
import { canonicalJson } from '@/application/mappers/canonical-json'

import type { EnterpriseScopeDto } from '@/application/enterprise/dtos/context'
import type { SupplyChainEvidenceSelection } from '@/application/enterprise/dtos/supply-chain-evidence-selection'
import type {
  EvidenceTransferInputDto,
  EvidenceTransferPreviewDto,
  EvidenceTransferReceiptDto,
  EvidenceTransferSaveInputDto,
} from '@/application/enterprise/dtos/evidence-transfers'
import type { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { PlatformApiError } from '@/infrastructure/api-client/platform-api-client'
import styles from '@/presentation/enterprise/public-analysis.module.css'
import screenStyles from '@/presentation/enterprise/screens.module.css'

export interface PublicEvidenceTransferProps {
  readonly api: Pick<
    EnterpriseDecisionApiClient,
    'previewEvidenceTransfer' | 'saveEvidenceTransfer'
  >
  readonly scope: EnterpriseScopeDto
  readonly caseId: string
  readonly expectedCaseRevisionId: string
  readonly expectedGeneration: number
  readonly requirementRevisionId: string | null
  /** 부모가 현재 세션·사용자·권한 맥락이 바뀔 때 갱신합니다. */
  readonly identityKey: string
  readonly canRead: boolean
  readonly canWrite: boolean
  readonly selection: SupplyChainEvidenceSelection | null
  readonly onSaved: (receipt: EvidenceTransferReceiptDto) => void
  readonly onRefreshContext?: () => void
  readonly createIdempotencyKey?: () => string
}

export function PublicEvidenceTransfer(props: PublicEvidenceTransferProps) {
  const identity = canonicalJson([
    props.identityKey,
    props.scope,
    props.caseId,
    props.expectedCaseRevisionId,
    props.expectedGeneration,
    props.requirementRevisionId,
    props.selection,
    props.canRead,
    props.canWrite,
  ])
  return (
    <section aria-label="회사 검토 후보 전달" className={styles.assumptions}>
      <h3>현재 안건에 공개 근거 전달</h3>
      {!props.canRead ? (
        <p role="alert">이 안건의 현재 조회 권한을 확인해야 합니다.</p>
      ) : props.selection === null ? (
        <p>모델·endpoint 또는 GPU 측정 근거를 먼저 선택합니다.</p>
      ) : (
        <TransferFrame key={identity} {...props} selection={props.selection} />
      )}
    </section>
  )
}

const axisLabels = { quality: '품질', slo: 'SLO', capability: '능력', policy: '정책' } as const
const stateLabels = { pass: '충족', fail: '위반', unknown: '미확인' } as const
const basisLabels = {
  documented: '문서',
  observed: '관측',
  synthetic: '합성',
  unknown: '미확인',
} as const
const sameId = (left: string | null, right: string | null) =>
  left?.toLowerCase() === right?.toLowerCase()

function TransferFrame(
  props: PublicEvidenceTransferProps & { readonly selection: SupplyChainEvidenceSelection },
) {
  const [preview, setPreview] = useState<EvidenceTransferPreviewDto>()
  const [pending, setPending] = useState<'preview' | 'save'>()
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<{ message: string; conflict: boolean; denied: boolean }>()
  const mounted = useRef(true)
  const operation = useRef<{ controller: AbortController; kind: 'preview' | 'save' } | undefined>(
    undefined,
  )
  const saveAttempt = useRef<{ input: EvidenceTransferSaveInputDto; key: string } | undefined>(
    undefined,
  )
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      operation.current?.controller.abort()
      saveAttempt.current = undefined
    }
  }, [])
  const input: EvidenceTransferInputDto = {
    format: 'token-supply-chain/1',
    version: 1,
    expectedCaseRevisionId: props.expectedCaseRevisionId,
    requirementRevisionId: props.requirementRevisionId,
    selection: props.selection,
  }
  const current = (value: NonNullable<typeof operation.current>) =>
    mounted.current && operation.current === value && !value.controller.signal.aborted
  const fail = (cause: unknown) => {
    const denied = cause instanceof PlatformApiError && [401, 403, 404, 410].includes(cause.status)
    if (denied) {
      setPreview(undefined)
      saveAttempt.current = undefined
    }
    setError({
      message:
        cause instanceof PlatformApiError
          ? cause.message
          : '완료 여부를 확인하지 못했습니다. 같은 요청으로 다시 확인합니다.',
      conflict: cause instanceof PlatformApiError && cause.status === 409,
      denied,
    })
  }
  const read = async () => {
    if (operation.current !== undefined || !props.canRead || saved || error?.denied) return
    const active = { controller: new AbortController(), kind: 'preview' as const }
    operation.current = active
    setPending('preview')
    setError(undefined)
    setPreview(undefined)
    try {
      const result = await props.api.previewEvidenceTransfer(
        props.scope,
        props.caseId,
        input,
        active.controller.signal,
      )
      if (!current(active)) return
      if (
        !sameId(result.caseId, props.caseId) ||
        !sameId(result.caseRevisionId, props.expectedCaseRevisionId) ||
        result.generation !== props.expectedGeneration ||
        !sameId(result.requirementRevisionId, props.requirementRevisionId) ||
        canonicalJson(result.selection) !== canonicalJson(props.selection)
      ) {
        setError({
          message: '현재 안건과 다른 미리보기 응답입니다. 안건을 새로 확인합니다.',
          conflict: true,
          denied: false,
        })
        return
      }
      saveAttempt.current = undefined
      setPreview(result)
    } catch (cause) {
      if (current(active)) fail(cause)
    } finally {
      if (current(active)) {
        operation.current = undefined
        setPending(undefined)
      }
    }
  }
  const save = async () => {
    if (
      operation.current !== undefined ||
      preview === undefined ||
      !props.canWrite ||
      saved ||
      error?.conflict ||
      error?.denied ||
      !preview.allowedActions.includes('save_alternative_draft')
    )
      return
    const active = { controller: new AbortController(), kind: 'save' as const }
    operation.current = active
    setPending('save')
    setError(undefined)
    try {
      saveAttempt.current ??= {
        input: {
          ...input,
          expectedGeneration: preview.generation,
          expectedPreviewHash: preview.previewHash,
        },
        key: props.createIdempotencyKey?.() ?? crypto.randomUUID(),
      }
      const result = await props.api.saveEvidenceTransfer(
        props.scope,
        props.caseId,
        saveAttempt.current.input,
        saveAttempt.current.key,
        active.controller.signal,
      )
      if (!current(active)) return
      if (
        result.previewHash !== preview.previewHash ||
        result.selectionHash !== preview.selectionHash ||
        !sameId(result.caseView.decisionCase.id, props.caseId) ||
        !sameId(result.caseView.revision.entityId, props.caseId) ||
        !sameId(result.caseView.decisionCase.organizationId, props.scope.organizationId) ||
        !sameId(result.caseView.revision.organizationId, props.scope.organizationId) ||
        result.caseView.decisionCase.dataMode !== props.scope.dataMode ||
        result.caseView.revision.dataMode !== props.scope.dataMode
      ) {
        setError({
          message: '현재 미리보기와 다른 저장 응답입니다. 안건을 새로 확인합니다.',
          conflict: true,
          denied: false,
        })
        return
      }
      setSaved(true)
      props.onSaved(result)
    } catch (cause) {
      if (current(active)) fail(cause)
    } finally {
      if (current(active)) {
        operation.current = undefined
        setPending(undefined)
      }
    }
  }
  if (error?.denied)
    return (
      <>
        <p role="alert">{error.message}</p>
        {props.onRefreshContext === undefined ? null : (
          <button type="button" className={screenStyles.button} onClick={props.onRefreshContext}>
            안건 새로 확인
          </button>
        )}
      </>
    )
  return (
    <>
      <p>
        {props.selection.kind === 'model_endpoint'
          ? '모델·endpoint 고정 참조를 선택했습니다.'
          : 'GPU 측정 recipe를 선택했습니다.'}{' '}
        회사 요구 조건은 따로 확인합니다.
      </p>
      {props.scope.dataMode === 'demo' ? <p>시연 안건입니다.</p> : null}
      <div className={screenStyles.actions}>
        <button
          type="button"
          className={screenStyles.button}
          disabled={pending !== undefined || saved}
          onClick={() => void read()}
        >
          회사 조건 미리보기
        </button>
        <button
          type="button"
          className={screenStyles.primary}
          disabled={
            pending !== undefined ||
            preview === undefined ||
            !props.canWrite ||
            saved ||
            error?.conflict === true
          }
          onClick={() => void save()}
        >
          대안 초안 저장
        </button>
      </div>
      {pending === undefined ? null : (
        <p role="status">
          {pending === 'preview'
            ? '회사 조건을 확인하는 중입니다.'
            : '대안 초안을 저장하는 중입니다.'}
        </p>
      )}
      {error === undefined ? null : (
        <div role="alert">
          <p>{error.message}</p>
          {error.conflict && props.onRefreshContext !== undefined ? (
            <button type="button" className={screenStyles.button} onClick={props.onRefreshContext}>
              안건 새로 확인
            </button>
          ) : null}
        </div>
      )}
      {saved ? <p role="status">대안 초안을 저장했습니다.</p> : null}
      {preview === undefined ? null : (
        <>
          <h4>{preview.name}</h4>
          <p>공개 근거의 초안입니다. 회사 적격성을 확정하려면 아래 조건을 확인합니다.</p>
          {preview.syntheticDependency ? <p>합성 조건이 포함되어 있습니다.</p> : null}
          <div
            className={screenStyles.tableScroll}
            role="region"
            aria-label="회사 요구 조건 표"
            tabIndex={0}
          >
            <table aria-label="회사 요구 조건 확인" className={screenStyles.table}>
              <thead>
                <tr>
                  <th scope="col">조건</th>
                  <th scope="col">판정</th>
                  <th scope="col">근거 성격</th>
                  <th scope="col">확인 내용</th>
                </tr>
              </thead>
              <tbody>
                {(Object.keys(axisLabels) as (keyof typeof axisLabels)[]).map((axis) => {
                  const checks = preview.checks.filter((check) => check.condition === axis)
                  return (
                    <tr key={axis}>
                      <th scope="row">{axisLabels[axis]}</th>
                      <td>
                        {checks.length === 0
                          ? '미확인'
                          : checks.map((check, index) => (
                              <div key={index}>{stateLabels[check.state]}</div>
                            ))}
                      </td>
                      <td>
                        {checks.length === 0
                          ? '미확인'
                          : checks.map((check, index) => (
                              <div key={index}>{basisLabels[check.basis]}</div>
                            ))}
                      </td>
                      <td>
                        {checks.map((check, index) => (
                          <div key={index}>{check.reason}</div>
                        ))}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <h5>공개 조건의 원값</h5>
          <dl className={styles.demand}>
            {preview.conditions.map((condition, index) => (
              <div key={`${condition.field}:${index}`}>
                <dt>{condition.field}</dt>
                <dd>
                  {condition.value}
                  {condition.unit === null ? '' : ` ${condition.unit}`}
                </dd>
              </div>
            ))}
          </dl>
          {preview.publicEvidence.length === 0 ? null : (
            <div
              className={screenStyles.tableScroll}
              role="region"
              aria-label="공개 원값 표"
              tabIndex={0}
            >
              <table aria-label="고정 공개 원값" className={screenStyles.table}>
                <thead>
                  <tr>
                    <th scope="col">지표·출처</th>
                    <th scope="col">값</th>
                    <th scope="col">원문 low</th>
                    <th scope="col">원문 high</th>
                    <th scope="col">단위·조건</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.publicEvidence.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">
                        {row.metric}
                        <br />
                        {row.sourceKey}
                      </th>
                      <td>{row.value ?? '미확인'}</td>
                      <td>{row.low ?? '미확인'}</td>
                      <td>{row.high ?? '미확인'}</td>
                      <td>
                        {row.unit}
                        {Object.entries(row.conditions).map(([key, value]) => (
                          <div key={key}>
                            {key}: {value}
                          </div>
                        ))}
                        <p>{row.attribution}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {preview.missingFields.length === 0 ? null : (
            <>
              <h5>확인이 필요한 근거</h5>
              <ul>
                {preview.missingFields.map((field) => (
                  <li key={field}>{field}</li>
                ))}
              </ul>
            </>
          )}
          {preview.referenceManifest.length === 0 ? null : (
            <details>
              <summary>고정 출처와 이용 조건</summary>
              {preview.referenceManifest.map((ref) => (
                <p key={ref.id}>
                  {ref.source} · {ref.asOf} · {ref.license ?? '이용 조건 미확인'} ·{' '}
                  {ref.rights === 'public_reference' ? '공개 참고 자료' : '권리 미확인'}
                </p>
              ))}
            </details>
          )}
        </>
      )}
    </>
  )
}
