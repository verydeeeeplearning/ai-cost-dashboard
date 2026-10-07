'use client'

import { useMemo } from 'react'
import { EnterpriseApiClient } from '@/infrastructure/api-client/enterprise-api-client'
import { EnterpriseDecisionApiClient } from '@/infrastructure/api-client/enterprise-decision-api-client'
import { usePlatformApiClient } from './platform-services'

export function useEnterpriseApiClient(): EnterpriseApiClient {
  const api = usePlatformApiClient()
  return useMemo(() => new EnterpriseApiClient(api), [api])
}

export function useEnterpriseDecisionApiClient(): EnterpriseDecisionApiClient {
  const api = usePlatformApiClient()
  return useMemo(() => new EnterpriseDecisionApiClient(api), [api])
}
