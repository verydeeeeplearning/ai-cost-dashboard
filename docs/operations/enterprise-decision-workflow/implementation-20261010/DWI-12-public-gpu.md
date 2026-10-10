# DWI-12 공개 GPU 가격의 고정 입력

AWS 도쿄 Linux 온디맨드 가격 JSON을 기존 `SourceHttpClient`와 `AwsEc2OnDemandConnector`로 읽었습니다. 고객 계정이나 인증 정보는 사용하지 않았습니다. HTML 수집기를 추가하지 않았고 Main의 기존 GPU 가격 파일도 바꾸지 않았습니다.

| 구성 | 인스턴스 시간당 USD | GPU 수 | CPU·메모리 | GPU 메모리 |
| --- | ---: | ---: | --- | --- |
| p5.4xlarge | 8.6 | 1 H100 | 16 vCPU·256 GiB | 80 GB HBM3 |
| p5.48xlarge | 68.8 | 8 H100 | 192 vCPU·2 TiB | 640 GB HBM3 |

금액은 GPU당 단가가 아닌 인스턴스 전체 단가입니다. `PriceRevision`의 단가와 `conditions.gpusPerUnit`를 함께 보존하므로 8개 GPU 구성의 가격을 8로 다시 곱하거나 한 GPU 가격처럼 사용하지 않습니다. CPU·인스턴스 메모리·로컬 NVMe 구성은 공개 구성표를 따릅니다. 전력은 별도 요금이 확인되지 않은 클라우드 구성으로 기록하며, GPU TDP나 전력 사용량으로 바꾸지 않습니다. 유료 지원·세금·데이터 전송·EBS·관리 서비스·실계약 할인은 이 단가에 추가하지 않았습니다. [AWS P5 구성](https://aws.amazon.com/ec2/instance-types/p5/), [AWS 온디맨드 가격 조건](https://aws.amazon.com/ec2/pricing/on-demand/)

원문 manifest의 발행시각은 `2026-10-09T20:31:34Z`이고 실제 관측·획득 시각은 `2026-10-10T21:53:18.943Z`입니다. 관측일을 효력일로 복제하지 않습니다. `effectivePeriod`, 가격 효력 시작·종료는 null이며 `effectiveDateStatus`는 unknown입니다. Linux 요금의 최소 60초·이후 1초 과금 조건과 무약정 조건은 공개 가격 설명에 근거합니다. 공급 용량 확보와 실제 고객 처리량은 확인하지 않았습니다. [AWS 과금 조건](https://aws.amazon.com/ec2/pricing/on-demand/)

## 권리와 계산의 경계

AWS Price List 문서는 비용 관리·시나리오·내부 업무 비교 용도를 설명하지만, 그 설명이 이번 `b0.p.awsstatic.com` 가격 페이지 JSON의 저장·처리·보고·재배포를 허용한다고 확인하지 못했습니다. 공개 링크 읽기 외의 권리는 모두 unconfirmed로 준비합니다. CC BY나 공개 라이선스를 부여하지 않았습니다. 등록 입력을 준비한 것은 현재 이용권 승인이나 원문 재배포 허가를 뜻하지 않습니다. [공식 Price List 설명](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/price-changes.html)

이 작업은 실제 공개 수치와 고정 입력 조회를 연결한 범위입니다. 권리 검사와 효력기간 검사를 우회하는 GPU 계산은 구현하지 않았습니다. 후속 계산은 해당 원천에 적용되는 재사용 근거와 명시적 관측 snapshot 정책을 먼저 확보해야 합니다. 공개 GPU 구성이나 벤치마크를 고객 품질·확정 처리량·가용 용량으로 승격하지 않습니다.

## 파일과 검증

- `aws-ec2-tokyo-gpu-2026-10-11.json`: 실제 수치·구성·원문 hash·원천 시각·권리 미확인 범위를 고정합니다.
- `AwsPublicGpuEconomicRegistry`: `list/listFixedItems/readFixed/readInput`을 제공하고 고정 revision·항목·hash로만 조회합니다. 현재 DB 출처 binding은 기존 포트를 사용합니다.
- `prepareAwsPublicGpuSources`와 `awsPublicGpuAttribution`: 등록 입력과 출처 표시를 준비합니다. 조회 중 쓰기를 수행하지 않습니다.
- `parseAwsGpuSnapshot`: strict codec으로 추가 scalar·잘못된 구성·음수 가격을 거부합니다.
- 공통 registry/prepare와 현재 권리 wrapper는 root가 연결했습니다. 공통 SQL 3개 파일·12개 시험 PASS는 root 검증 범위입니다.

`dwi12-public-gpu-red-01`에서 신규 leaf 부재를 확인했습니다. `dwi12-public-gpu-copy-red-01`은 반환 배열 변경이 원본 권리에 전파되는 실패를 확인했고, 독립 복사 후 `dwi12-public-gpu-copy-green-01`의 6개 시험이 통과했습니다. 원문 bytes hash, rateCode, raw rate, 구성, 발행시각 일치와 고정 항목·지역·hash 경계도 시험했습니다. 최종 형식·lint 결과와 source hash는 `DWI-12-public-gpu/result.json`에 기록합니다.

원문·획득 기록은 `native/dwi12-public-gpu-capture/`에 보존합니다. 이 기록은 공개 자료 확보 증거이며 운영 DB 적용, 고객 연결, GPU 성과 검증이나 DWI-12 전체 완료 기록이 아닙니다.
