'use client'
import { useEffect, useState } from 'react'
import {
  DEFAULT_TC_FIELDS,
  previewDemoTcCost,
  readDemoTechnicalEvidence,
} from '@/application/enterprise/demo-tc-detail'
import type { DemoTechnicalEvidence } from '@/application/enterprise/dtos/demo-tc-detail'
import { createBundledBenchmarkRepository } from '@/infrastructure/reference-data/bundled-benchmarks'
import { TcDetailPanel } from '@/presentation/enterprise/tc-detail-panel'
import { WorkspaceFeedback } from '@/presentation/enterprise/workspace-feedback'
import { useDemoWorkspace } from './demo-workspace-state'
export function DemoTcDetailClient() {
  const store = useDemoWorkspace('TC-DETAIL'),
    [repository] = useState(createBundledBenchmarkRepository),
    [technical, setTechnical] = useState<DemoTechnicalEvidence | null>(null),
    [loadError, setLoadError] = useState(''),
    [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    void readDemoTechnicalEvidence(repository)
      .then((dto) => {
        if (active) {
          setTechnical(dto)
          setLoadError('')
        }
      })
      .catch((e) => {
        if (active) setLoadError(e instanceof Error ? e.message : '고정 기술 자료 조회 실패')
      })
    return () => {
      active = false
    }
  }, [repository, attempt])
  return store.initialized === false ? (
    <WorkspaceFeedback store={store} />
  ) : (
    <TcDetailPanel
      store={store}
      initial={DEFAULT_TC_FIELDS}
      onPreview={previewDemoTcCost}
      technical={technical}
      loadError={loadError}
      onReload={() => setAttempt(attempt + 1)}
    />
  )
}
