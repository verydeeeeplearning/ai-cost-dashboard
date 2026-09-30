import { GetProductsCommand, PricingClient } from '@aws-sdk/client-pricing'
import { AWS_PRICING_CALL_REGION } from '../source-registry'
import type { GetProductsInput, PricingClientLike } from './aws-pricing-connector'

/**
 * 공식 SDK의 가격 조회 클라이언트다. 자격 증명은 SDK 기본 경로(서버 환경 변수)에서 읽고, 재시도는 1번(maxAttempts
 * 1)으로 제한한다. 실패한 페이지는 수집 실행의 재개로 다시 조회한다. SDK는 AWS 어댑터에서만 가져온다.
 */
export class SdkPricingClient implements PricingClientLike {
  private client: PricingClient | null = null

  async getProducts(input: GetProductsInput) {
    this.client ??= new PricingClient({ region: AWS_PRICING_CALL_REGION, maxAttempts: 1 })
    const output = await this.client.send(
      new GetProductsCommand({ ...input, Filters: input.Filters.map((filter) => ({ ...filter })) }),
    )
    return {
      ...(output.PriceList === undefined ? {} : { PriceList: output.PriceList }),
      ...(output.NextToken === undefined ? {} : { NextToken: output.NextToken }),
    }
  }
}
