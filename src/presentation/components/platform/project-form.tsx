'use client'
import { useState } from 'react'
import type { ProjectDto } from '@/application/platform/dtos/projects'
import { platformScreenError } from '@/presentation/platform/platform-error'
import styles from './platform-projects.module.css'

export type ProjectFields = Pick<ProjectDto, 'name' | 'client' | 'purpose' | 'defaultCurrency'>
export function ProjectForm({
  initial,
  onSubmit,
  submitLabel = '프로젝트 만들기',
}: {
  readonly initial?: ProjectFields
  readonly onSubmit: (fields: ProjectFields) => Promise<void>
  readonly submitLabel?: string
}) {
  const [fields, setFields] = useState<ProjectFields>(
    initial ?? { name: '', client: '', purpose: '', defaultCurrency: 'USD' },
  )
  const [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null)
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault()
        setPending(true)
        setError(null)
        void onSubmit(fields)
          .catch((cause: unknown) => setError(platformScreenError(cause).message))
          .finally(() => setPending(false))
      }}
    >
      <label>
        프로젝트 이름
        <input
          required
          maxLength={100}
          value={fields.name}
          onChange={(event) => setFields({ ...fields, name: event.target.value })}
        />
      </label>
      <label>
        고객·부서
        <input
          maxLength={100}
          value={fields.client}
          onChange={(event) => setFields({ ...fields, client: event.target.value })}
        />
      </label>
      <label>
        목적
        <textarea
          maxLength={500}
          value={fields.purpose}
          onChange={(event) => setFields({ ...fields, purpose: event.target.value })}
        />
      </label>
      <label>
        기본 통화
        <select
          value={fields.defaultCurrency}
          onChange={(event) =>
            setFields({
              ...fields,
              defaultCurrency: event.target.value as ProjectFields['defaultCurrency'],
            })
          }
        >
          <option value="USD">USD</option>
          <option value="KRW">KRW</option>
        </select>
      </label>
      {error === null ? null : <p role="alert">{error}</p>}
      <button type="submit" disabled={pending}>
        {pending ? '처리하는 중이다.' : submitLabel}
      </button>
    </form>
  )
}
