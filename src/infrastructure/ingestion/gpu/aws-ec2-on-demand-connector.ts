import {
  SourceConnectorError,
  type SourceConnector,
  type SourcePage,
} from '@/application/platform/ports/source-connector'
import type { SourceHttpClient } from '../http/source-http-client'
import { isRecord, sourceText } from '../source-rows'
import { decimalTextOf } from '../units/source-units'
import { GpuOffers, gpuRentalRow, jsonEvidence } from './gpu-rows'

const AWS_EC2_ON_DEMAND_BASE =
  'https://b0.p.awsstatic.com/pricing/2.0/meteredUnitMaps/ec2/USD/current/ec2-ondemand-without-sec-sel'
export const AWS_EC2_ON_DEMAND_PARSER_VERSION = 'aws-ec2-ondemand/1'

/**
 * 수집하는 지역과 AWS 가격 페이지의 지역 이름이다. 미국 동부는 기존 GPU 가격 목록의 지역이고, 서울·도쿄·싱가포르는
 * 아시아 가격 기준 도시다(아시아 가격 3단계). 첫 페이지는 미국 동부이고, 다음 페이지 커서는 다음 지역 코드다.
 */
const REGIONS: readonly (readonly [code: string, name: string])[] = [
  ['us-east-1', 'US East (N. Virginia)'],
  ['ap-northeast-2', 'Asia Pacific (Seoul)'],
  ['ap-northeast-1', 'Asia Pacific (Tokyo)'],
  ['ap-southeast-1', 'Asia Pacific (Singapore)'],
]

/**
 * AWS 가격 페이지가 사용하는 지역별 온디맨드 가격 파일(Linux)의 주소다. 공식 공개 계약이 아닌 내부 경로이므로 구조가
 * 바뀌면 구조 변경으로 거부하고 이전 값을 유지한다. Bulk offer 파일은 수백 MB라 Vercel 함수에서 읽지 않는다.
 */
export function awsEc2OnDemandUrl(regionName: string): string {
  return `${AWS_EC2_ON_DEMAND_BASE}/${encodeURIComponent(regionName)}/Linux/index.json`
}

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
 * 커넥터)와 달리 자격 증명 없이 읽는다. 지역 파일 1개를 페이지 1개로 읽으므로, 페이지마다 원문 근거가 1개다. 미국
 * 동부 파일에 등록 GPU가 없으면 구조 변경으로 거부하지만, 아시아 지역은 공급하지 않는 인스턴스가 있으므로(예를 들어
 * 싱가포르의 p5) 행이 없는 페이지를 허용한다.
 */
export class AwsEc2OnDemandConnector implements SourceConnector {
  readonly parserVersion = AWS_EC2_ON_DEMAND_PARSER_VERSION

  constructor(private readonly http: SourceHttpClient) {}

  async fetchPage(cursor: string | null): Promise<SourcePage> {
    const index = cursor === null ? 0 : REGIONS.findIndex(([code]) => code === cursor)
    if (index <= 0 && cursor !== null)
      throw new SourceConnectorError(
        'SOURCE_CURSOR_INVALID',
        `AWS EC2 가격 파일의 지역 커서가 아니다: ${cursor}`,
        false,
      )
    const [region, regionName] = REGIONS[index]!
    const url = awsEc2OnDemandUrl(regionName)
    const { response, body } = await this.http.getJson(url)
    const regions = isRecord(body) ? body.regions : undefined
    if (!isRecord(regions))
      throw new SourceConnectorError(
        'SOURCE_STRUCTURE_CHANGED',
        `AWS EC2 가격 파일(${region})에 지역별 가격이 없다.`,
        false,
      )
    const offers = new GpuOffers()
    for (const [name, products] of Object.entries(regions)) {
      if (!isRecord(products)) continue
      for (const [key, product] of Object.entries(products)) {
        if (!isRecord(product)) continue
        const instanceType =
          typeof product['Instance Type'] === 'string' ? product['Instance Type'] : ''
        const instance = INSTANCES[instanceType]
        if (instance === undefined) continue
        const location = `regions.${name}.${key}`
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
            region,
            sourceRef: `${url}#${instanceType}`,
            location,
          }),
        )
      }
    }
    const next = REGIONS[index + 1]?.[0] ?? null
    return offers.page(jsonEvidence(response), `AWS EC2(${region})`, next, {
      allowEmpty: index > 0,
    })
  }
}
