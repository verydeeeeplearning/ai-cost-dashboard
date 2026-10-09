import 'server-only'
import type { SharedResourceAllocationReader } from '@/application/tca/ports/shared-resource-allocation'
import { PlatformError } from '@/application/platform/platform-errors'
import type { Hasher } from '@/application/ports/hasher'
import type { CostBoundaryRevision } from '@/domain/tca/cost-boundary-revision'
import type { CostLineRevision } from '@/domain/tca/cost-line'
import {
  validateSharedResourceBoundary,
  verifySharedResourceCostLine,
  readFixedSharedResourceAllocation,
} from '@/application/tca/shared-resource-allocation-source'
import type { EnterpriseScope } from '@/domain/enterprise/context'
import { DrizzleEnterpriseResourceRepository } from './enterprise-resource-repository'
import { DrizzleBusinessServiceRepository } from './business-service-repository'
import type { PlatformDatabase } from './platform-database'

/** 전달한 DB/transaction의 엄격한 typed reader를 재사용하며 새 transaction을 열지 않는다. */
export class DrizzleSharedResourceAllocationReader implements SharedResourceAllocationReader {
  private readonly ports
  constructor(database: PlatformDatabase) {
    const resources = new DrizzleEnterpriseResourceRepository(database)
    this.ports = {
      resources,
      allocations: resources,
      services: new DrizzleBusinessServiceRepository(database),
    }
  }
  read(scope: EnterpriseScope, allocationRevisionId: string) {
    return readFixedSharedResourceAllocation(this.ports, scope, allocationRevisionId)
  }
  async validateBoundary(boundary: CostBoundaryRevision) {
    if (boundary.allocationPolicyRevisionId === null) throw new PlatformError('INTEGRITY_VIOLATION')
    const fixed = await this.read(boundary, boundary.allocationPolicyRevisionId)
    if (!fixed) throw new PlatformError('INTEGRITY_VIOLATION')
    validateSharedResourceBoundary(fixed, boundary)
    return fixed
  }
  verifyLine(boundary: CostBoundaryRevision, line: CostLineRevision, hasher: Hasher) {
    return verifySharedResourceCostLine(this.ports, boundary, line, hasher)
  }
}
