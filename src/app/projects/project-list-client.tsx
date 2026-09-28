'use client'
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import type { ProjectDto } from '@/application/platform/dtos/projects'
import { ProjectList } from '@/presentation/components/platform/project-list'
import { platformScreenError } from '@/presentation/platform/platform-error'
import { listAllPages } from '@/app/platform-pages'
import { usePlatformOrganization } from '@/app/use-platform-organization'
import { PlatformPageGate } from '@/app/platform-page-gate'

export function ProjectListClient() {
  const context = usePlatformOrganization(),
    router = useRouter()
  const [status, setStatus] = useState<'active' | 'archived'>('active')
  const [projects, setProjects] = useState<readonly ProjectDto[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState<string | null>(null),
    [refresh, setRefresh] = useState(0)
  const organizationId = context.organization?.id
  const reloadOrganization = context.reload
  const retry = useCallback(() => {
    setRefresh((value) => value + 1)
    reloadOrganization()
  }, [reloadOrganization])
  useEffect(() => {
    if (!organizationId) return
    let active = true
    void Promise.resolve()
      .then(() => {
        if (active) setLoading(true)
        return listAllPages<ProjectDto>(
          context.api,
          `/api/projects?organizationId=${organizationId}&status=${status}`,
        )
      })
      .then(
        (rows) => {
          if (active) {
            setProjects(rows)
            setError(null)
          }
        },
        (cause: unknown) => {
          if (active) setError(platformScreenError(cause).message)
        },
      )
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [context.api, organizationId, status, refresh])
  return (
    <PlatformPageGate
      title="프로젝트"
      path="/projects"
      loaded={context.isLoaded}
      signedIn={context.isSignedIn}
      error={context.error}
      loading={context.me === null}
      onRetry={retry}
    >
      {context.organization === null ? (
        <p>소속 조직이 없다.</p>
      ) : (
        <ProjectList
          organizationName={context.organization.name}
          projects={projects}
          loading={loading}
          error={error}
          canWrite={context.organization.permissions.includes('scenario.write')}
          status={status}
          onStatusChange={setStatus}
          onRetry={retry}
          onCreate={async (fields) => {
            const project = await context.api.request<ProjectDto>('/api/projects', {
              method: 'POST',
              body: { organizationId, ...fields },
            })
            router.push(`/projects/${project.id}`)
          }}
        />
      )}
    </PlatformPageGate>
  )
}
