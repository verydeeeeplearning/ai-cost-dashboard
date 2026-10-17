'use client'

import { useCallback, useMemo } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import type { LocalPresentationBootstrap } from '@/application/enterprise/dtos/local-presentation'
import { presentationCaseReferenceKey } from '@/application/enterprise/presentation-case-context'
import { PresentationNavigationProvider } from '@/presentation/enterprise/presentation-navigation-context'
import { DecisionWorkspaceClient } from './decision-workspace-client'
import { serverWorkspaceApi } from './server/server-workspace-session'
import { PresentationReviewClient } from './presentation/review-client'

export function PresentationCaseClient({
  bootstrap,
}: {
  readonly bootstrap: LocalPresentationBootstrap
}) {
  const router = useRouter(),
    pathname = usePathname(),
    search = useSearchParams(),
    query = search.toString()
  const navigation = useMemo(() => {
    const p = new URLSearchParams(query)
    p.delete('presentationCase')
    p.delete('workspace')
    p.delete('evaluationRunId')
    return {
      homeHref: `${pathname}?${p}`,
      caseHref: `${pathname}?${p}&presentationCase=${bootstrap.catalogKey}&workspace=1`,
      discloseInputOrigin: false,
    }
  }, [pathname, query, bootstrap.catalogKey])
  const onEvaluation = useCallback(
    (id: string) => {
      try {
        sessionStorage.setItem(presentationCaseReferenceKey(bootstrap, 'evaluationRunId'), id)
      } catch {
        /* URL로 복원할 수 있습니다. */
      }
      const next = new URLSearchParams(query)
      next.set('evaluationRunId', id)
      router.replace(`${pathname}?${next}`, { scroll: false })
    },
    [bootstrap, query, pathname, router],
  )
  const identityKey = [
    bootstrap.organizationId,
    bootstrap.sessionId,
    bootstrap.datasetVersion,
    bootstrap.serviceId,
    bootstrap.catalogKey,
  ].join(':')
  return (
    <PresentationNavigationProvider value={navigation}>
      <nav aria-label="사례 이동">
        <a href={navigation.homeHref}>전체 사례</a> ·{' '}
        <a href={`${pathname}?${query.replace(/&workspace=1/g, '')}`}>현재 사례 상세</a>
      </nav>
      {bootstrap.catalogKey.startsWith('CS-J') ? (
        <PresentationReviewClient
          key={bootstrap.evaluationRunId ?? 'draft'}
          bootstrap={bootstrap}
          identityKey={identityKey}
          caseHref={navigation.caseHref}
        />
      ) : (
        <DecisionWorkspaceClient
          api={serverWorkspaceApi}
          scope={{ organizationId: bootstrap.organizationId, dataMode: 'demo' }}
          organizationName={bootstrap.organizationName}
          caseId={bootstrap.caseId}
          evaluationRunId={bootstrap.evaluationRunId}
          expectedFingerprint={bootstrap.expectedFingerprint}
          identityKey={identityKey}
          canEvaluate
          canRecord
          onEvaluation={onEvaluation}
        />
      )}
    </PresentationNavigationProvider>
  )
}
