'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { SharedRevisionDto } from '@/application/platform/dtos/sharing'
import type { ProjectDto, SaveResultDto } from '@/application/platform/dtos/projects'
import { SideDrawer } from '@/presentation/components/side-drawer'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { listAllPages } from '@/app/platform-pages'
import { PENDING_PUBLIC_TOKEN } from './shared-token'
import styles from '@/presentation/components/platform/platform-projects.module.css'

export function SharedCopyControls({
  revision,
  token,
}: {
  readonly revision: SharedRevisionDto
  readonly token: string
}) {
  const context = usePlatformOrganization(),
    router = useRouter()
  const [projects, setProjects] = useState<readonly ProjectDto[] | null>(null),
    [projectId, setProjectId] = useState(''),
    [name, setName] = useState(revision.scenarioName),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null)
  if (!context.isLoaded) return <p role="status">로그인 상태를 확인하는 중이다.</p>
  if (!context.isSignedIn)
    return (
      <Link
        href="/sign-in?redirect_url=/shared"
        onClick={() => {
          try {
            sessionStorage.setItem(PENDING_PUBLIC_TOKEN, token)
          } catch {
            /* 저장소가 없으면, 로그인 뒤 원래 주소를 다시 연다. */
          }
        }}
      >
        로그인해 프로젝트로 복사
      </Link>
    )
  const writable =
    context.me?.organizations
      .filter((org) => org.permissions.includes('scenario.write'))
      .map((org) => org.id) ?? []
  if (!writable.length) return <p>프로젝트로 복사하려면, 편집자 역할이 필요하다.</p>
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setPending(true)
          setError(null)
          void listAllPages<ProjectDto>(context.api, '/api/projects?status=active')
            .then(
              (rows) => {
                const choices = rows.filter((p) => writable.includes(p.organizationId))
                setProjects(choices)
                setProjectId(choices[0]?.id ?? '')
              },
              (cause: unknown) => setError(platformScreenError(cause).message),
            )
            .finally(() => setPending(false))
        }}
      >
        내 프로젝트로 복사
      </button>
      {error && !projects ? <p role="alert">{error}</p> : null}
      {projects ? (
        <SideDrawer
          title="내 프로젝트로 복사"
          onClose={() => {
            if (!pending) setProjects(null)
          }}
        >
          <form
            className={styles.form}
            onSubmit={(event) => {
              event.preventDefault()
              if (!projectId || pending) return
              setPending(true)
              setError(null)
              void context.api
                .request<SaveResultDto>(`/api/projects/${projectId}/scenarios`, {
                  method: 'POST',
                  body: { name, input: revision.input, source: 'public_link_copy' },
                })
                .then(
                  (saved) =>
                    router.push(
                      `/projects/${saved.scenario.projectId}/scenarios/${saved.scenario.id}`,
                    ),
                  (cause: unknown) => setError(platformScreenError(cause).message),
                )
                .finally(() => setPending(false))
            }}
          >
            <label>
              대상 프로젝트
              <select required value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {!projects.length ? <p>먼저 저장할 프로젝트를 만든다.</p> : null}
            <label>
              시나리오 이름
              <input
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {error ? <p role="alert">{error}</p> : null}
            <button type="submit" disabled={pending || !projectId || !name.trim()}>
              복사하기
            </button>
          </form>
        </SideDrawer>
      ) : null}
    </>
  )
}
