import type { SourceConnector, SourcePage } from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { requireFirstPage } from '../inference/model-list'
import { isRecord, sourceText } from '../source-rows'
import { decimalTextOf } from '../units/source-units'
import { GpuOffers, gpuRentalRow, jsonEvidence } from './gpu-rows'

/**
 * AWS 가격 페이지가 사용하는 온디맨드 가격 파일이다(us-east-1, Linux). 공식 공개 계약이 아닌 내부 경로이므로 구조가
 * 바뀌면 구조 변경으로 거부하고 이전 값을 유지한다. Bulk offer 파일은 수백 MB라 Vercel 함수에서 읽지 않는다.
 */
export const AWS_EC2_ON_DEMAND_URL =
  'https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel/US%20East%20(N.%20Virginia)/Linux/index.json'
export const AWS_EC2_ON_DEMAND_PARSER_VERSION = 'aws-ec2-ondemand/1'
const REGION = 'us-east-1'

/** 수집하는 GPU 인스턴스다. GPU 수는 인스턴스 공개 사양이다. p4d는 A100 40GB이므로 등록 A100(80GB)으로 보지 않는다. */
const INSTANCES: Readonly<Record<string, { readonly hardwareId: string; readonly gpus: string }>> =
  {
    'p5.48xlarge': { hardwareId: 'h100', gpus: '8' },
    'p5.4xlarge': { hardwareId: 'h100', gpus: '1' },
    'p5en.48xlarge': { hardwareId: 'h200', gpus: '8' },
    'p6-b200.48xlarge': { hardwareId: 'b200', gpus: '8' },
    'p6-b300.48xlarge': { hardwareId: 'b300', gpus: '8' },
    'p4de.24xlarge': { hardwareId: 'a100', gpus: '8' },
  }

/**
 * AWS EC2 온디맨드 가격 파일에서 GPU 인스턴스의 시간당 가격을 읽는다(2D 7-3). 가격은 인스턴스 1대 기준이므로 GPU
 * 수를 구성 단위 조건으로 기록하고 GPU 1개 가격으로 나누지 않는다. 인증이 필요한 Price List Query API(SDK
 * 커넥터)와 달리 자격 증명 없이 읽는다.
 */
export class AwsEc2OnDemandConnector implements SourceConnector {
  readonly parserVersion = AWS_EC2_ON_DEMAND_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    requireFirstPage(cursor, 'AWS EC2')
    const { response, body } = await this.http.getJson(AWS_EC2_ON_DEMAND_URL)
    const regions = isRecord(body) ? body.regions : undefined
    const offers = new GpuOffers()
    const regionEntries = isRecord(regions) ? Object.entries(regions) : []
    for (const [regionName, products] of regionEntries) {
      if (!isRecord(products)) continue
      for (const [name, product] of Object.entries(products)) {
        if (!isRecord(product)) continue
        const instanceType =
          typeof product['Instance Type'] === 'string' ? product['Instance Type'] : ''
        const instance = INSTANCES[instanceType]
        if (instance === undefined) continue
        const location = `regions.${regionName}.${name}`
        const rate = decimalTextOf(sourceText(product.price))
        if (rate === null) {
          offers.skip(location, 'SOURCE_ROW_MALFORMED')
          continue
        }
        offers.add(
          gpuRentalRow({
            provider: 'AWS',
            channel: 'aws_ec2',
            hardwareId: instance.hardwareId,
            product: instanceType,
            rate,
            term: 'on_demand',
            gpusPerUnit: instance.gpus,
            region: REGION,
            sourceRef: `${AWS_EC2_ON_DEMAND_URL}#${instanceType}`,
            location,
          }),
        )
      }
    }
    return offers.page(jsonEvidence(response), 'AWS EC2')
  }
}
