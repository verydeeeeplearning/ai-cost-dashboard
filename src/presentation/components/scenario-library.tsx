'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { ScenarioInput } from '@/application/dtos/scenario-input'
import {
  MAX_SCENARIO_NAME_LENGTH,
  type LoadedScenarioDto,
  type SaveScenarioRequest,
  type SavedScenarioSummaryDto,
  type ScenarioLibraryDto,
} from '@/application/dtos/scenario-library'
import type { ApplicationErrorDto, Result } from '@/application/errors'
import { COPY } from '@/presentation/copy'
import { formatLocalDateTime } from '@/presentation/view-models/format'
import styles from './scenario-library.module.css'
import { SideDrawer } from './side-drawer'

/** 저장한 시나리오를 다루는 유스케이스다. */
export interface ScenarioLibraryServices {
  readonly saveScenario: (request: SaveScenarioRequest) => Promise<Result<SavedScenarioSummaryDto>>
  readonly listScenarios: () => Promise<Result<ScenarioLibraryDto>>
  readonly loadScenario: (id: string) => Promise<Result<LoadedScenarioDto>>
  readonly deleteScenario: (id: string) => Promise<Result<{ readonly id: string }>>
}

/** 문맥 막대에 연결하는 시나리오 저장 기능이다. onLoad는 불러온 시나리오로 현재 시나리오를 바꾼다. */
export interface ScenarioLibraryConnection {
  readonly services: ScenarioLibraryServices
  readonly onLoad: (scenario: ScenarioInput) => void
}

type LibraryState =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly library: ScenarioLibraryDto }
  | { readonly status: 'error'; readonly code: string }

/** 저장소 작업을 실행한다. 이전 작업이 끝나기 전에 요청한 작업은 실행하지 않는다. */
type Run = (action: () => Promise<void>) => Promise<void>

interface ScenarioLibraryProps {
  /** 저장할 현재 시나리오다. 없으면 저장 양식을 표시하지 않고 불러오기만 제공한다. */
  readonly scenario: ScenarioInput | undefined
  readonly services: ScenarioLibraryServices
  /** 이름 칸에 처음 채우는 이름이다. */
  readonly initialName: string
  readonly onSaved: (summary: SavedScenarioSummaryDto) => void
  /** 검사를 통과한 저장 시나리오를 전달한다. */
  readonly onLoaded: (loaded: LoadedScenarioDto) => void
  readonly onClose: () => void
}

/**
 * 현재 시나리오에 이름을 붙여 저장하고, 저장한 시나리오를 불러오거나 삭제하는 창이다. 같은 이름으로 저장하면 바꿀지
 * 묻고, 삭제는 확인을 받은 뒤 실행한다. 저장소 작업은 하나씩 실행하므로, 작업이 끝나기 전에 누른 버튼은 무시한다.
 */
export function ScenarioLibrary({
  scenario,
  services,
  initialName,
  onSaved,
  onLoaded,
  onClose,
}: ScenarioLibraryProps) {
  const copy = COPY.scenarioLibrary
  const listTitleId = useId()
  const listHeading = useRef<HTMLHeadingElement>(null)
  const busy = useRef(false)
  const [library, setLibrary] = useState<LibraryState>({ status: 'loading' })
  const [listMessage, setListMessage] = useState('')

  useEffect(() => {
    let cancelled = false
    void services.listScenarios().then((result) => {
      if (!cancelled) {
        setLibrary(libraryStateOf(result))
      }
    })
    return () => {
      cancelled = true
    }
  }, [services])

  const refresh = async () => setLibrary(libraryStateOf(await services.listScenarios()))

  const run = useCallback<Run>(async (action) => {
    if (busy.current) {
      return
    }
    busy.current = true
    try {
      await action()
    } finally {
      busy.current = false
    }
  }, [])

  const saved = (summary: SavedScenarioSummaryDto) => {
    onSaved(summary)
    void refresh()
  }

  const load = (entry: SavedScenarioSummaryDto) =>
    run(async () => {
      setListMessage('')
      const result = await services.loadScenario(entry.id)
      if (result.ok) {
        onLoaded(result.value)
        return
      }
      setListMessage(loadFailureText(result.error))
      if (result.error.code === 'SCENARIO_NOT_FOUND') {
        await refresh()
      }
    })

  const remove = (entry: SavedScenarioSummaryDto) =>
    run(async () => {
      setListMessage('')
      const result = await services.deleteScenario(entry.id)
      if (!result.ok && result.error.code !== 'SCENARIO_NOT_FOUND') {
        setListMessage(deleteFailureText(result.error))
        return
      }
      setListMessage(result.ok ? copy.deleted(entry.name) : copy.notFound)
      await refresh()
      // 삭제한 항목의 버튼이 사라지므로 목록 제목으로 초점을 옮긴다.
      listHeading.current?.focus()
    })

  return (
    <SideDrawer title={copy.title} onClose={onClose}>
      <p className={styles.notice}>{copy.storageNotice}</p>
      {scenario === undefined ? (
        <p className={styles.note}>{copy.noScenario}</p>
      ) : (
        <SaveSection
          scenario={scenario}
          services={services}
          initialName={initialName}
          run={run}
          onSaved={saved}
        />
      )}
      <section aria-labelledby={listTitleId} className={styles.section}>
        <h3 id={listTitleId} ref={listHeading} tabIndex={-1} className={styles.heading}>
          {copy.listTitle}
        </h3>
        <p className={styles.note}>{copy.loadNotice}</p>
        <p role="status" className={styles.message}>
          {listMessage}
        </p>
        <LibraryList
          state={library}
          titleId={listTitleId}
          onLoad={(entry) => void load(entry)}
          onDelete={(entry) => void remove(entry)}
        />
      </section>
    </SideDrawer>
  )
}

interface SaveSectionProps {
  readonly scenario: ScenarioInput
  readonly services: ScenarioLibraryServices
  readonly initialName: string
  readonly run: Run
  readonly onSaved: (summary: SavedScenarioSummaryDto) => void
}

/**
 * 현재 시나리오의 저장 양식이다. 이름 오류는 입력 칸에 연결하고, 같은 이름이 있으면 바꿔 저장할지 묻는다. 묻는 동안
 * 초점은 옮기지 않으므로, 이름을 고치거나 다음 버튼으로 이동해 결정할 수 있다.
 */
function SaveSection({ scenario, services, initialName, run, onSaved }: SaveSectionProps) {
  const copy = COPY.scenarioLibrary
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initialName)
  const [nameError, setNameError] = useState<string>()
  const [takenName, setTakenName] = useState<string>()
  const [message, setMessage] = useState('')

  const save = (overwrite: boolean) =>
    run(async () => {
      setMessage('')
      const result = await services.saveScenario({ name, scenario, overwrite })
      if (result.ok) {
        setTakenName(undefined)
        setMessage(overwrite ? copy.overwritten(result.value.name) : copy.saved(result.value.name))
        onSaved(result.value)
        return
      }
      const { code, issues } = result.error
      if (code === 'SCENARIO_NAME_TAKEN') {
        setTakenName(name.trim())
        return
      }
      const nameIssue = issues.find((issue) => issue.path === 'name')
      if (code === 'INVALID_SCENARIO' && nameIssue !== undefined) {
        setNameError(
          nameIssue.code === 'TOO_LONG'
            ? copy.nameTooLong(MAX_SCENARIO_NAME_LENGTH)
            : copy.nameRequired,
        )
        input.current?.focus()
        return
      }
      setMessage(saveFailureText(result.error))
    })

  const cancelOverwrite = () => {
    setTakenName(undefined)
    input.current?.focus()
  }

  return (
    <section aria-labelledby={`${id}-title`} className={styles.section}>
      <h3 id={`${id}-title`} className={styles.heading}>
        {copy.saveTitle}
      </h3>
      <form
        className={styles.form}
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void save(false)
        }}
      >
        <label htmlFor={`${id}-name`} className={styles.label}>
          {copy.nameLabel}
        </label>
        <div className={styles.row}>
          <input
            ref={input}
            id={`${id}-name`}
            className={styles.input}
            value={name}
            maxLength={MAX_SCENARIO_NAME_LENGTH}
            autoComplete="off"
            aria-invalid={nameError !== undefined}
            aria-describedby={nameError === undefined ? undefined : `${id}-error`}
            onChange={(event) => {
              setName(event.target.value)
              setNameError(undefined)
              setTakenName(undefined)
            }}
          />
          <button type="submit" className={styles.primary}>
            {copy.save}
          </button>
        </div>
        {nameError === undefined ? null : (
          <p id={`${id}-error`} className={styles.error}>
            {nameError}
          </p>
        )}
      </form>
      {takenName === undefined ? null : (
        <div className={styles.confirm}>
          <p role="alert" className={styles.confirmText}>
            {copy.nameTaken(takenName)}
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={() => void save(true)}>
              {copy.overwrite}
            </button>
            <button type="button" className={styles.secondary} onClick={cancelOverwrite}>
              {copy.cancel}
            </button>
          </div>
        </div>
      )}
      <p role="status" className={styles.message}>
        {message}
      </p>
    </section>
  )
}

interface LibraryListProps {
  readonly state: LibraryState
  readonly titleId: string
  readonly onLoad: (entry: SavedScenarioSummaryDto) => void
  readonly onDelete: (entry: SavedScenarioSummaryDto) => void
}

function LibraryList({ state, titleId, onLoad, onDelete }: LibraryListProps) {
  const copy = COPY.scenarioLibrary
  if (state.status === 'loading') {
    return <p className={styles.note}>{copy.listLoading}</p>
  }
  if (state.status === 'error') {
    return (
      <p className={styles.warning}>
        {state.code === 'STORAGE_UNAVAILABLE' ? copy.listUnavailable : copy.listFailed(state.code)}
      </p>
    )
  }
  const { entries, corruptCount } = state.library
  return (
    <>
      {corruptCount === 0 ? null : <p className={styles.warning}>{copy.corrupt(corruptCount)}</p>}
      {entries.length === 0 ? (
        <p className={styles.note}>{copy.empty}</p>
      ) : (
        <ul aria-labelledby={titleId} className={styles.list}>
          {entries.map((entry) => (
            <SavedEntry
              key={entry.id}
              entry={entry}
              onLoad={() => onLoad(entry)}
              onDelete={() => onDelete(entry)}
            />
          ))}
        </ul>
      )}
    </>
  )
}

interface SavedEntryProps {
  readonly entry: SavedScenarioSummaryDto
  readonly onLoad: () => void
  readonly onDelete: () => void
}

/**
 * 저장한 시나리오 하나다. 버튼은 항목의 이름으로 설명한다. 삭제를 누르면 확인 안내를 알리고, 취소하면 삭제 버튼으로
 * 초점을 돌려준다.
 */
function SavedEntry({ entry, onLoad, onDelete }: SavedEntryProps) {
  const copy = COPY.scenarioLibrary
  const id = useId()
  const deleteButton = useRef<HTMLButtonElement>(null)
  const [confirming, setConfirming] = useState(false)

  const cancel = () => {
    setConfirming(false)
    deleteButton.current?.focus()
  }

  return (
    <li className={styles.entry}>
      <div className={styles.entryText}>
        <span id={`${id}-name`} className={styles.entryName}>
          {entry.name}
        </span>
        <time dateTime={entry.savedAt} className={styles.entryTime}>
          {copy.savedAt(formatLocalDateTime(entry.savedAt))}
        </time>
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.secondary}
          aria-describedby={`${id}-name`}
          onClick={onLoad}
        >
          {copy.load}
        </button>
        <button
          ref={deleteButton}
          type="button"
          className={styles.secondary}
          aria-describedby={`${id}-name`}
          aria-expanded={confirming}
          onClick={() => setConfirming(true)}
        >
          {copy.delete}
        </button>
      </div>
      {confirming ? (
        <div className={styles.confirm}>
          <p id={`${id}-confirm`} role="alert" className={styles.confirmText}>
            {copy.deleteConfirm(entry.name)}
          </p>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.danger}
              aria-describedby={`${id}-confirm`}
              onClick={onDelete}
            >
              {copy.confirmDelete}
            </button>
            <button type="button" className={styles.secondary} onClick={cancel}>
              {copy.cancel}
            </button>
          </div>
        </div>
      ) : null}
    </li>
  )
}

function libraryStateOf(result: Result<ScenarioLibraryDto>): LibraryState {
  return result.ok
    ? { status: 'ready', library: result.value }
    : { status: 'error', code: result.error.code }
}

function saveFailureText({ code }: ApplicationErrorDto): string {
  const copy = COPY.scenarioLibrary
  if (code === 'STORAGE_UNAVAILABLE') {
    return copy.saveUnavailable
  }
  return code === 'INVALID_SCENARIO' ? copy.invalidScenario : copy.saveFailed(code)
}

function loadFailureText({ code }: ApplicationErrorDto): string {
  const copy = COPY.scenarioLibrary
  switch (code) {
    case 'SCENARIO_NOT_FOUND':
      return copy.notFound
    case 'STORED_SCENARIO_INVALID':
      return copy.loadCorrupt
    case 'STORAGE_UNAVAILABLE':
      return copy.loadUnavailable
    default:
      return copy.loadInvalid(code)
  }
}

function deleteFailureText({ code }: ApplicationErrorDto): string {
  const copy = COPY.scenarioLibrary
  return code === 'STORAGE_UNAVAILABLE' ? copy.deleteUnavailable : copy.deleteFailed(code)
}
