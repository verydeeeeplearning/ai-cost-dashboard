'use client'

import { useEffect, useRef, useState } from 'react'
import {
  PlatformApiClient,
  PlatformApiError,
} from '@/infrastructure/api-client/platform-api-client'
import { enterpriseId } from '@/infrastructure/api-client/enterprise-path'
import { platformScreenError } from '@/presentation/platform/platform-error'
import type { PreparePublicEconomicSources } from '@/application/enterprise/use-cases/prepare-public-economic-sources'
import type { PrepareFixedPublicFx } from '@/application/platform/use-cases/fx/prepare-fixed-public-fx'
import { parseEnterpriseDecimal } from '@/domain/enterprise/context'
import styles from '@/presentation/components/platform/catalog-management.module.css'
import layout from '@/presentation/components/platform/platform-projects.module.css'

const sources = [
  { id: 'sources', label: '공개 가격·임금·환율', period: '고정한 공개 버전' },
  { id: 'gpu', label: '클라우드 GPU 가격', period: '고정한 공개 가격표' },
  { id: 'fx', label: '환율 계산', period: '2026-10-09 공개 기준값' },
  { id: 'electricity', label: '국내 전기요금', period: '과거 공개 요금' },
  { id: 'macro', label: '한국은행 기준금리', period: '2024-11-28 관측값' },
] as const
interface Props {
  readonly api: PlatformApiClient
  readonly organizationId: string
  readonly canPublish: boolean
}
export function PublicEconomicPreparation(props: Props) {
  return props.canPublish ? <PreparationTarget key={props.organizationId} {...props} /> : null
}
function PreparationTarget({ api, organizationId }: Props) {
  const request = useRef<AbortController | null>(null),
    keys = useRef(new Map<string, string>())
  const [busy, setBusy] = useState<string | null>(null),
    [error, setError] = useState(''),
    [prepared, setPrepared] = useState<string[]>([])
  useEffect(() => () => request.current?.abort(), [api])
  const prepare = async (source: (typeof sources)[number]) => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    if (!keys.current.has(source.id)) keys.current.set(source.id, crypto.randomUUID())
    setBusy(source.id)
    setError('')
    try {
      const receipt = await api.request<
        | {
            evidenceId: string
            evidenceHash: string
            sourceRevisionId: string
            syntheticDependency: boolean
          }
        | Awaited<ReturnType<PreparePublicEconomicSources['execute']>>
        | Awaited<ReturnType<PrepareFixedPublicFx['execute']>>
      >(
        `/api/organizations/${enterpriseId(organizationId)}/enterprise/${source.id === 'sources' ? 'public-economic-references/prepare' : source.id === 'fx' ? 'public-fx-reference/from-fixed-capture' : `public-${source.id}-reference/from-capture`}`,
        {
          method: 'POST',
          idempotencyKey: keys.current.get(source.id)!,
          signal: controller.signal,
          body: { dataMode: 'demo' },
        },
      )
      controller.signal.throwIfAborted()
      if (source.id === 'sources') {
        if (
          !('sources' in receipt) ||
          receipt.rightsAndStateOverwritten !== false ||
          receipt.sources.length === 0
        )
          throw new Error('기존 공개 권리의 보존 여부를 확인하지 못했습니다.')
        for (const item of receipt.sources) {
          enterpriseId(item.sourceRevisionId)
          if (!item.revisionId || typeof item.created !== 'boolean')
            throw new Error('공개 원천 등록 결과가 올바르지 않습니다.')
        }
      } else if (source.id === 'fx') {
        if (
          !('referenceEvidence' in receipt) ||
          receipt.actualTransactionRateConfirmed !== false ||
          receipt.scope !== 'public' ||
          !parseEnterpriseDecimal(receipt.rate).isPositive() ||
          !/^\d{4}-\d{2}-\d{2}/.test(receipt.asOf) ||
          ![
            receipt.contentHash,
            receipt.referenceEvidence.payloadHash,
            receipt.referenceEvidence.normalizedHash,
          ].every((value) => /^[a-f0-9]{64}$/.test(value))
        )
          throw new Error('고정 환율의 공개 근거와 적용 범위를 확인하지 못했습니다.')
        enterpriseId(receipt.revisionId)
        enterpriseId(receipt.referenceEvidence.id)
        enterpriseId(receipt.ingestionRunId)
      } else {
        if (!('evidenceId' in receipt)) throw new Error('공개 원문 준비 결과가 올바르지 않습니다.')
        enterpriseId(receipt.evidenceId)
        enterpriseId(receipt.sourceRevisionId)
        if (receipt.syntheticDependency !== false || !/^[a-f0-9]{64}$/.test(receipt.evidenceHash))
          throw new Error('고정 공개 근거의 준비 결과를 확인하지 못했습니다.')
      }
      keys.current.delete(source.id)
      setPrepared((values) => [...new Set([...values, source.id])])
    } catch (cause) {
      if (!controller.signal.aborted) {
        if (!(cause instanceof PlatformApiError) || [401, 403, 404].includes(cause.status))
          setPrepared([])
        setError(platformScreenError(cause).message)
      }
    } finally {
      if (!controller.signal.aborted) setBusy(null)
      if (request.current === controller) request.current = null
    }
  }
  return (
    <section
      className={`${layout.page} ${styles.tableSection}`}
      aria-label="Enterprise 공개 추정 근거 준비"
    >
      <h2>Enterprise 공개 추정 근거 준비</h2>
      <p>
        게시 담당자가 고정 공개 원문을 한 번 준비합니다. 회사의 합성 설정은 이 근거를 사용하며,
        금리나 요금을 반복 입력하지 않습니다. 과거 자료를 현재 계약 조건으로 표시하지 않습니다.
      </p>
      <div className={styles.rowActions}>
        {sources.map((source) => (
          <button
            key={source.id}
            type="button"
            disabled={busy !== null}
            onClick={() => void prepare(source)}
          >
            {source.label} 근거 준비
          </button>
        ))}
      </div>
      <p>
        먼저 공개 가격·임금·환율을 등록한 뒤 필요한 전력·금리 원문을 준비합니다. 국내 전기요금은
        과거 공개 요금이며 기준금리는 2024-11-28 관측값입니다.
      </p>
      {busy && <p role="status">공개 원문과 현재 게시 권한을 확인하고 있습니다.</p>}
      {!busy &&
        prepared.map((id) => (
          <p key={id} role="status">
            {sources.find((source) => source.id === id)!.label} 근거를 준비했습니다.
          </p>
        ))}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
