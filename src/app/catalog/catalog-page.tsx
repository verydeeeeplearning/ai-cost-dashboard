'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ModelCatalogQuery } from '@/application/dtos/model-catalog'
import { CatalogScreen, type CatalogServices } from '@/presentation/components/catalog-screen'
import type { VendorPriceChoice } from '@/presentation/components/vendor-price-table'
import { COPY } from '@/presentation/copy'
import { useScenarioStore, viewOf } from '@/presentation/state/scenario-store'
import type { VendorPriceOptionDto } from '@/application/dtos/vendor-prices'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import { container, scenarioHref } from '../app-services'
import styles from './catalog-page.module.css'

const services: CatalogServices = {
  listModelCatalog: (query: ModelCatalogQuery) => container.listModelCatalog.execute(query),
}

const CROSSOVER_PATH = '/crossover'

/**
 * 모델·가격 목록 화면이다. 모델 목록은 시나리오 계산에 사용하지 않으므로 시나리오에서는 릴리스 ID만 사용한다. 따라서
 * 공유 링크를 복원하지 못해도 기본 릴리스의 모델 목록을 표시한다. 시나리오가 있으면, 공급업체별 가격 표에서 선택한
 * 공급업체 가격을 현재 시나리오의 API 대안에 저장한다(2D 7-5).
 */
export function CatalogPage() {
  const { state, setScenario, setDecisionDraft } = useScenarioStore()
  const [workloadId, setWorkloadId] = useState('')
  const [message, setMessage] = useState<string>()
  const [pending, setPending] = useState(false)
  const current = useRef(state)
  useEffect(() => {
    current.current = state
  }, [state])
  const input =
    state.status === 'ready' ? state.scenario : state.status === 'draft' ? state.draft : undefined
  const crossoverHref = useMemo(
    () =>
      state.status === 'ready'
        ? scenarioHref(CROSSOVER_PATH, state.scenario, viewOf(state))
        : CROSSOVER_PATH,
    [state],
  )
  const apply = useCallback(
    async (modelId: string, sourceOptionId: string, priceRevisionId?: string) => {
      if (pending || input === undefined) return
      if (workloadId === '') {
        setMessage('공급 가격을 적용할 업무를 먼저 선택한다.')
        return
      }
      const origin = state
      setPending(true)
      try {
        const result = await container.applyApiCandidate.execute(input, {
          modelId,
          sourceOptionId,
          workloadId,
          ...(priceRevisionId === undefined ? {} : { priceRevisionId }),
          releaseId: input.releaseId,
          valuationDate: input.references?.valuationDate ?? new Date().toISOString().slice(0, 10),
        })
        if (current.current !== origin) {
          setMessage('입력이 바뀌었다. 현재 조건에서 가격을 다시 선택한다.')
          return
        }
        if (!result.ok) {
          setMessage(result.error.message)
          return
        }
        if (origin.status === 'ready') setScenario(result.value.input as ScenarioInput)
        else setDecisionDraft(result.value.input)
        setMessage('선택한 업무에 모델과 공급 가격을 적용했다. 다른 업무와 기준 조합은 유지한다.')
      } catch {
        setMessage('공급 가격을 적용하지 못했다. 조건을 다시 확인한다.')
      } finally {
        setPending(false)
      }
    },
    [pending, input, workloadId, state, setScenario, setDecisionDraft],
  )
  const vendorChoice = useMemo((): VendorPriceChoice | undefined => {
    if (input === undefined) return undefined
    const optionId = input.selection[workloadId]
    const binding = input.apiOptions?.find((row) => row.id === optionId)
    const selections = (input.references?.vendorPriceSelections ?? [])
      .filter((row) => row.optionId === optionId)
      .map((row) => ({ ...row, optionId: binding?.sourceOptionId ?? row.optionId }))
    return {
      selections,
      singleOption: true,
      disabled: pending,
      onSelect: () => undefined,
      onClear: () => undefined,
      onModelSelect: (modelId: string, choices: readonly VendorPriceOptionDto[]) => {
        if (choices.length !== 1) {
          setMessage('계산할 가격 원본을 하나 선택한다.')
          return
        }
        void apply(modelId, choices[0]!.optionId, choices[0]!.priceRevisionId)
      },
      onModelClear: (modelId, optionIds) => {
        const source = binding?.sourceOptionId ?? optionId
        if (source !== undefined && optionIds.includes(source)) void apply(modelId, source)
      },
    }
  }, [input, workloadId, pending, apply])
  if (state.status === 'loading') {
    return <p role="status">{COPY.gate.loading}</p>
  }
  return (
    <>
      {input === undefined ? null : (
        <div className={styles.target}>
          <label className={styles.field}>
            공급 가격 적용 업무
            <select
              value={workloadId}
              disabled={pending}
              onChange={(event) => setWorkloadId(event.target.value)}
            >
              <option value="">업무를 선택한다</option>
              {input.workloads.map((row) => (
                <option key={row.workloadId} value={row.workloadId}>
                  {row.workloadId}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {message === undefined ? null : (
        <p role="status" className={styles.message}>
          {message}
        </p>
      )}
      <CatalogScreen
        services={services}
        releaseId={input?.releaseId}
        crossoverHref={crossoverHref}
        vendorChoice={vendorChoice}
      />
    </>
  )
}
