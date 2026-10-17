'use client'
import Link from 'next/link'
import { useState } from 'react'
import type { SavedScenarioSummary } from '@/application/ports/scenario-repository'
import type { ImportResultDto } from '@/application/platform/dtos/imports'
import { SideDrawer } from '../side-drawer'
import { PlatformTable } from './platform-table'
import { platformScreenError } from '@/presentation/platform/platform-error'
import styles from './platform-projects.module.css'

export interface BrowserImportOutcome {
  readonly result: ImportResultDto
  readonly removed: number
  readonly retained: number
}
export function ImportDialog({
  projectId,
  entries,
  corruptCount,
  onClose,
  onImport,
}: {
  readonly projectId: string
  readonly entries: readonly SavedScenarioSummary[]
  readonly corruptCount: number
  readonly onClose: () => void
  readonly onImport: (ids: readonly string[], remove: boolean) => Promise<BrowserImportOutcome>
}) {
  const [selected, setSelected] = useState<readonly string[]>(
      entries.slice(0, 50).map((e) => e.id),
    ),
    [remove, setRemove] = useState(false),
    [pending, setPending] = useState(false),
    [outcome, setOutcome] = useState<BrowserImportOutcome | null>(null),
    [error, setError] = useState<string | null>(null)
  return (
    <SideDrawer
      title="브라우저 시나리오 가져오기"
      onClose={() => {
        if (!pending) onClose()
      }}
    >
      <div className={styles.form}>
        <p>
          선택한 항목을 프로젝트에 저장한다. 같은 입력은 중복으로 표시하고, 같은 이름에는 번호를
          추가한다. 한 번에 50개까지 가져온다.
        </p>
        {corruptCount ? <p>읽을 수 없는 브라우저 항목 {corruptCount}개는 제외한다.</p> : null}
        {!outcome ? (
          <>
            <PlatformTable label="브라우저 가져오기 항목">
              <thead>
                <tr>
                  <th scope="col">선택</th>
                  <th scope="col">이름</th>
                  <th scope="col">저장 시각</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${entry.name} 선택`}
                        checked={selected.includes(entry.id)}
                        disabled={pending}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...selected, entry.id]
                              : selected.filter((id) => id !== entry.id),
                          )
                        }
                      />
                    </td>
                    <th scope="row">{entry.name}</th>
                    <td>{entry.savedAt}</td>
                  </tr>
                ))}
              </tbody>
            </PlatformTable>
            <label>
              <span>
                <input
                  type="checkbox"
                  checked={remove}
                  disabled={pending}
                  onChange={(e) => setRemove(e.target.checked)}
                />
                가져온 항목을 브라우저 목록에서 삭제
              </span>
            </label>
            <button
              type="button"
              disabled={pending || selected.length < 1 || selected.length > 50}
              onClick={() => {
                setPending(true)
                setError(null)
                void onImport(selected, remove)
                  .then(setOutcome, (cause: unknown) =>
                    setError(platformScreenError(cause).message),
                  )
                  .finally(() => setPending(false))
              }}
            >
              선택 항목 가져오기
            </button>
          </>
        ) : (
          <>
            <p role="status">
              만듦 {outcome.result.created}개 · 중복 {outcome.result.duplicates}개 · 잘못된 항목{' '}
              {outcome.result.invalid}개
            </p>
            <PlatformTable label="가져오기 결과">
              <thead>
                <tr>
                  <th scope="col">항목</th>
                  <th scope="col">결과</th>
                  <th scope="col">확인</th>
                </tr>
              </thead>
              <tbody>
                {outcome.result.results.map((row) => (
                  <tr key={row.clientId}>
                    <th scope="row">
                      {row.finalName ??
                        entries.find((entry) => entry.id === row.clientId)?.name ??
                        '항목'}
                    </th>
                    <td>
                      {row.status === 'created'
                        ? '만듦'
                        : row.status === 'duplicate'
                          ? '중복'
                          : '잘못된 항목'}
                    </td>
                    <td>
                      {row.scenarioId || row.existingScenarioId ? (
                        <Link
                          href={`/projects/${projectId}/scenarios/${row.scenarioId ?? row.existingScenarioId}?revision=${row.revisionId}`}
                        >
                          개정본 보기
                        </Link>
                      ) : (
                        row.fieldErrors?.map((issue, index) => (
                          <p key={index}>
                            {issue.path}: {issue.message}
                          </p>
                        ))
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </PlatformTable>
            {remove ? (
              <p>
                브라우저 항목 {outcome.removed}개를 삭제했다. {outcome.retained}개는 변경되었거나
                삭제할 수 없어 유지했다.
              </p>
            ) : null}
          </>
        )}
        {error ? <p role="alert">{error}</p> : null}
      </div>
    </SideDrawer>
  )
}
