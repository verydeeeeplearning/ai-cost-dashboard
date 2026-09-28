'use client'
import { useEffect, useRef, useState } from 'react'
import type { SavedScenarioSummary, SavedScenario } from '@/application/ports/scenario-repository'
import type { ImportResultDto } from '@/application/platform/dtos/imports'
import type { PlatformApiClient } from '@/infrastructure/api-client/platform-api-client'
import { ImportDialog } from '@/presentation/components/platform/import-dialog'
import { SideDrawer } from '@/presentation/components/side-drawer'
import { container } from './app-services'

export function BrowserImportDialog({
  api,
  projectId,
  onClose,
  onSaved,
}: {
  readonly api: PlatformApiClient
  readonly projectId: string
  readonly onClose: () => void
  readonly onSaved: () => void
}) {
  const [list, setList] = useState<{
      entries: readonly SavedScenarioSummary[]
      corruptCount: number
    } | null>(null),
    [error, setError] = useState<string | null>(null)
  const request = useRef<{ body: string; key: string } | null>(null)
  useEffect(() => {
    let active = true
    void container.scenarioRepository.list().then((result) => {
      if (active) {
        if (result.ok) setList(result.value)
        else setError(result.error.message)
      }
    })
    return () => {
      active = false
    }
  }, [])
  if (!list)
    return (
      <SideDrawer title="브라우저 시나리오 가져오기" onClose={onClose}>
        {error ? (
          <p role="alert">{error}</p>
        ) : (
          <p role="status">브라우저 저장 목록을 불러오는 중이다.</p>
        )}
      </SideDrawer>
    )
  return (
    <ImportDialog
      projectId={projectId}
      entries={list.entries}
      corruptCount={list.corruptCount}
      onClose={onClose}
      onImport={async (ids, remove) => {
        const originals = new Map<string, SavedScenario>(),
          items = []
        for (const id of ids) {
          const result = await container.scenarioRepository.get(id),
            summary = list.entries.find((e) => e.id === id)
          if (result.ok) originals.set(id, result.value)
          items.push({
            clientId: id,
            name: summary?.name ?? '항목',
            savedAt: summary?.savedAt,
            scenario: result.ok ? result.value.scenario : null,
          })
        }
        const body = { items },
          encoded = JSON.stringify(body),
          previous = request.current
        const key = previous?.body === encoded ? previous.key : crypto.randomUUID()
        request.current = { body: encoded, key }
        const result = await api.request<ImportResultDto>(`/api/projects/${projectId}/imports`, {
          method: 'POST',
          body,
          idempotencyKey: key,
        })
        let removed = 0,
          retained = 0
        if (remove)
          for (const row of result.results) {
            if (row.status === 'invalid') continue
            const original = originals.get(row.clientId),
              current = await container.scenarioRepository.get(row.clientId)
            if (
              !original ||
              !current.ok ||
              current.value.savedAt !== original.savedAt ||
              JSON.stringify(current.value.scenario) !== JSON.stringify(original.scenario)
            ) {
              retained++
              continue
            }
            const deleted = await container.deleteScenario.execute(row.clientId)
            if (deleted.ok) removed++
            else retained++
          }
        onSaved()
        return { result, removed, retained }
      }}
    />
  )
}
