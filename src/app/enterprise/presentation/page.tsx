import {
  resolvePresentationHub,
  resolvePresentationHubWorkspace,
} from '@/infrastructure/enterprise/presentation-hub-runtime'
import { PresentationHubClient } from './hub-client'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { resolveLocalPresentationBootstrap } from '@/infrastructure/enterprise/local-presentation-runtime'
import { PresentationCaseClient } from '../presentation-case-client'

export const dynamic = 'force-dynamic'
export default async function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const query = await searchParams
  const host = (await headers()).get('host')
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query))
    if (typeof value === 'string') params.set(key, value)
    else if (value) value.forEach((v) => params.append(key, v))
  const hub = resolvePresentationHub(params, host)
  if (hub && query.workspace !== '1') return <PresentationHubClient bootstrap={hub} />
  const workspace = resolvePresentationHubWorkspace(params, host)
  if (workspace && query.workspace === '1') return <PresentationCaseClient bootstrap={workspace} />
  const bootstrap = resolveLocalPresentationBootstrap({
    host,
    organizationId: query.organizationId,
    dataMode: query.dataMode,
    sessionId: query.presentationSession,
    datasetVersion: query.dataset,
    catalogKey: query.presentationCase,
    evaluationRunId: query.evaluationRunId,
  })
  if (!bootstrap) notFound()
  return <PresentationCaseClient bootstrap={bootstrap} />
}
