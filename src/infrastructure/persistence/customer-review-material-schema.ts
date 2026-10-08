import 'server-only'
import { createHash } from 'node:crypto'
import { canonicalJson } from '@/application/mappers/canonical-json'
import { PlatformError } from '@/application/platform/platform-errors'
import {
  assertCustomerReviewMaterialRevision,
  assertCustomerReviewEvaluationLink,
  assertCustomerReviewEvaluationRun,
  type CustomerReviewMaterialRevision,
  type CustomerReviewEvaluationLink,
  type CustomerReviewEvaluationRun,
} from '@/domain/enterprise/customer-review-materials'
export function customerReviewMaterialHash(value: object): string {
  const unsigned: Record<string, unknown> = { ...value }
  delete unsigned.payloadHash
  return createHash('sha256').update(canonicalJson(unsigned)).digest('hex')
}
export function parseCustomerReviewMaterial(raw: unknown): CustomerReviewMaterialRevision {
  try {
    const v = raw as CustomerReviewMaterialRevision
    assertCustomerReviewMaterialRevision(v)
    if (customerReviewMaterialHash(v) !== v.payloadHash) throw new Error('hash')
    return structuredClone(v)
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
export function parseCustomerReviewMaterialLink(
  raw: unknown,
  material: CustomerReviewMaterialRevision,
): CustomerReviewEvaluationLink {
  try {
    const v = raw as CustomerReviewEvaluationLink
    assertCustomerReviewEvaluationLink(v, material)
    if (customerReviewMaterialHash(v) !== v.payloadHash) throw new Error('hash')
    return structuredClone(v)
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
export function parseCustomerReviewNativeRun(
  raw: unknown,
  material: CustomerReviewMaterialRevision,
): CustomerReviewEvaluationRun {
  try {
    const v = raw as CustomerReviewEvaluationRun
    assertCustomerReviewEvaluationRun(v, material)
    return structuredClone(v)
  } catch {
    throw new PlatformError('INTEGRITY_VIOLATION')
  }
}
