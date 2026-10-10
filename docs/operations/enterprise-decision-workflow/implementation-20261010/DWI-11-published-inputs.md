# DWI-11/12 확인한 공개 입력의 적용 연결

상태는 `in_progress`입니다. Google API 가격과 ECB 환율의 실제 공개 수치를 새 고정 자료로 추가했습니다. 기존 번들과 계산 엔진 원문은 보존했습니다. 서버 구성·합성 시연 등록·자동 대안 평가·G05 모델 저장·제품 화면 출처 표시는 별도 통합 작업이며, 이 문서의 시험 결과만으로 전체 완료를 판정하지 않습니다.

## 고정한 원천과 범위

| 고정 개정 | 실제 자료 | 적용 범위와 제한 |
| --- | --- | --- |
| `gemini-api-2026-10-11` | Gemini 2.5 Flash Lite 입력 0.10/출력 0.40, Flash 입력 0.30/출력 2.50 USD/백만 토큰 | Google 직접 API의 표준 유료 텍스트 단가입니다. 출력에는 thinking tokens가 포함됩니다. 캐시·저장료·배치·오디오·이미지 생성·검색·지도·세금·계약 할인을 포함한 전체 청구액은 아닙니다. |
| `ecb-fx-2026-10-09` | 2026-10-09 기준 EUR 1당 USD 1.1206, KRW 1503.27 | USD→KRW는 두 EUR 인용값에서 만든 교차환율입니다. `baseUnits=112060`, `quoteAmount=150327000`으로 비율을 정확히 보존합니다. 결제·정산·미래 환율이 아닙니다. |

API 수치는 [Google 공식 가격표](https://ai.google.dev/gemini-api/docs/pricing)에서 확인했습니다. 원문 페이지의 갱신일은 2026-10-09이며 가격 효력 시작일은 확인하지 못했습니다. 따라서 `effectivePeriod=null`, `effectiveDateStatus=unknown`을 유지합니다. 조회 시각은 2026-10-10T19:32:48Z입니다. 날짜만 제공한 페이지 갱신일과 ECB 기준일에는 임의 자정 시각을 붙이지 않았습니다.

Google 가격표 본문은 [Google 사이트 정책](https://developers.google.com/terms/site-policies)과 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)에 따라 출처·라이선스·수정 사실을 표시합니다. 로고·상표·멀티미디어·외부 자료의 권리는 포함하지 않습니다. 가격표 전체를 복제하지 않고 선택한 수치와 조건만 고정했습니다.

환율 수치는 [ECB 공식 환율표](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html)를 사용했습니다. [ECB 재사용 정책](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html)에 따라 ECB 출처와 교차환율 계산 사실을 표시하고, 유료 문서에는 원문을 무료로 얻을 수 있다는 안내가 필요합니다. 상업용 링크는 ECB 페이지를 전체 브라우저 창으로 열어야 합니다. 원문은 정보 참고용이며 거래에 쓰는 것을 권하지 않습니다.

두 JSON은 선택한 사실의 정규화 자료입니다. HTML 원문 바이트를 저장한 캡처가 아니므로 `rawBytesHash=null`, `RAW_CAPTURE_UNAVAILABLE`을 유지합니다. `normalizedHash`는 단가·인용값·기간·출처·라이선스·제외 범위를 포함한 문서 전체의 canonical SHA-256입니다. 이후 자료 변경은 새 고정 개정으로 추가해야 합니다.

## 등록과 현재 권리

`preparePublishedPublicEconomicSources()`는 기존 공개 evidence 명령에 줄 입력만 준비합니다. 자동 등록이나 권리 fallback은 없습니다. 로컬 시연 등록도 아래 실제 명령을 거쳐야 합니다.

1. 실제 DB의 `platform_roles`에 사용자 `price_publisher` 권한을 둡니다. actor 객체의 역할 문자열만으로는 쓸 수 없습니다.
2. public context로 `ReviseEnterpriseEvidence`를 호출합니다. 새 출처는 `sourceId=null`, expected `{revisionId:null,generation:0}`, `accessMethod=link`, `catalogSourceId=null`입니다. 기존 Main catalog 연결을 추정하지 않습니다.
3. 반환된 실제 출처 UUID에 `ReviewEnterpriseSourceRights`를 호출합니다. 준비 입력의 라이선스 근거·출처 표기·제약을 보존하고 expected `{revisionId:null,generation:0}`을 사용합니다. `checkedAt`은 서버가 기록합니다.
4. `ChangeEnterpriseEvidenceState`로 `available`, reason `PUBLIC_LICENSE_VERIFIED`를 기록합니다. 초기 상태 head도 null/0입니다.

출처의 `sourceSchemaVersion`은 `published-public-economic/1:<revisionId>:<normalizedHash>`입니다. `DrizzlePublishedPublicEconomicBindingReader`는 public scope의 이 고정 marker만 찾고 실제 evidence repository로 원문 hash를 검증합니다. 등록이 없으면 UUID는 null이며 계산 사용이 막힙니다. 같은 marker의 출처가 여러 개면 최신 것을 추측하지 않고 integrity 오류를 반환합니다.

`PublishedPublicEconomicRegistry`는 기존 등록부를 합성하며 기존 3종 번들의 null 출처 연결을 변경하지 않습니다. `ReadPublicEconomicAccess.readCurrentInSnapshot`은 현재 source/control/rights를 같은 transaction의 evidence 포트로 확인합니다. 만료·process 거부·철회는 고정 수치를 지우지 않고 현재 사용을 거부합니다.

## 소비 계약과 재현

외부 선택 ID는 `<revisionId>:<itemId>`입니다. API item ID는 `<model>:input_token`과 `<model>:output_token`이며 환율 item ID는 `USD-KRW`입니다. 사용자가 가격을 직접 입력하거나 최신 포인터를 선택하지 않습니다.

`PublishedDecisionAnalysisPublicInputs(unitOfWork).read(context, selection, tx)`는 `scope`, 고정 `period`, `temporalPolicy=snapshot_reference`, 가격 IDs, 환율 ID, 용도를 받습니다. 저장한 결과의 열람은 현재 read·internal_report 권리를 요구합니다. 새 고정·계산은 process도 요구합니다. process만 거부된 경우 고정 결과의 열람은 허용하지만 새 계산은 거부합니다. 만료·철회·read 거부는 두 용도 모두 거부합니다. 기간·단위·적용 조건 검사는 열람에서도 유지합니다.

`tx.publicEconomicInputs`가 없으면 거부합니다. 구성 루트는 같은 DB transaction으로 만든 registry와 binding reader를 연결해야 합니다. 외부 DB reader를 transaction 안에서 다시 호출하면 PGlite에서는 재진입 대기가 생기는 것도 시험에서 확인했습니다. 공개 조회 HTTP 구성은 DB가 있을 때 Published registry를 사용하도록 연결했습니다. DB가 없는 기존 Bundled 경로에는 미확인 권리 제한이 남습니다.

반환 값은 고정 `PriceRevision` 목록, 환율, `snapshotHash`, 제품에 표시할 `sources`입니다. `sources`에는 실제 출처 UUID, 발행자·URL, 라이선스 근거·표기, 기준일·조회일, 효력 미확인, 제외 비용과 사용 조건을 보존합니다. G05 모델 envelope와 API/UI가 이를 저장하고 표시하는 것은 통합 담당의 범위입니다.

`snapshotHash`는 고정 원천·수치·exact FX 비율·기간 가정·출처 표기·정규화 정책을 묶습니다. 현재 권리 개정은 인증에만 사용합니다. 허용 권리가 다시 검토돼도 과거 모델 지문을 바꾸지 않으며, 권리가 철회되면 과거 모델의 사용도 거부합니다. 환율 계산 입력의 rate는 기존 Decimal 12자리 half-even 나눗셈 값이며 원문 exact 비율도 지문에 남습니다.

`observedApiTokenPricing`는 권리를 확인한 API 입력/출력 쌍을 `observed_snapshot/1` 명시 가정 아래 기존 `calculateApiCost`의 TokenPricing으로 변환하는 순수 mapper입니다. 서로 다른 모델·원천 hash·통화·차원을 섞지 않습니다. 확인하지 않은 캐시나 부가 비용은 0으로 채우지 않습니다. 기존 DWI-12의 효력일 미확인 제한을 바꾸지 않았습니다.

## 추가 자료군의 확보 상태

| 자료군 | 확인한 근거 | 이번 적용 상태 |
| --- | --- | --- |
| GPU | 기존 Main 고정 가격 번들을 보존했습니다. [NVIDIA H100 공식 자료](https://www.nvidia.com/content/dam/en-zz/Solutions/gtcs22/data-center/h100/PB-11133-001_v01.pdf)의 일반 지식재산권 제한도 확인했습니다. | 새 이용권이나 가격 효력일을 추정하지 않습니다. 기존 번들의 미확인 권리 연결은 그대로 제한됩니다. GPU 하드웨어 사양이 임대료를 입증하지 않습니다. |
| 임금 | [KOSIS 공식 이용 안내](https://stat.kosis.kr/nsistN/kosisUseGuide.do)는 국내 공개 통계의 활용과 예외·재판매 조건을 안내합니다. | 특정 직종·산업·지역·급여 구성·기간의 수치표를 고정하지 않았습니다. 일반 안내를 실제 고객 임금이나 특정 통계표의 승인으로 취급하지 않습니다. |
| KEPCO | [공식 전기요금표 주소](https://home.kepco.co.kr/kepco/front/html/CY/E/E/CYEEHP00102.html)를 확인했으나 이번 조회에서는 원문을 열지 못했습니다. [공식 사업 안내](https://www.kepco.co.kr/home/business/salesbus.do)도 별도입니다. | 계약종별·전압·선택요금·계절·시간대·효력기간·이용권을 확인한 요금표를 확보하지 못했습니다. 가짜 단가로 채우지 않으며 `not_captured`를 유지합니다. |

## 검증과 남은 범위

RED는 새 mapper가 없는 상태의 실패를 보존했습니다. 첫 GREEN의 시험 기대 문자열 정밀도 오류와 외부 DB reader 재진입 timeout도 로그에 남겼습니다. 같은 transaction 연결과 read/process 구분을 반영한 뒤 `dwi11-published-green-05`에서 새 8개 시험과 기존 공개 HTTP 회귀를 포함해 6개 파일, 28개 시험을 통과했습니다. DB 시험은 합성 사용자·조직에 실제 공개 수치를 등록합니다. 고객 자료를 연결하지 않았습니다.

DB 역할 확인, 실제 writer 등록, 효력 기간 unknown 거부, 명시 snapshot 허용, 권리 만료·process 거부·철회, 허용 rights 개정 후 지문 불변, 원천 조회의 쓰기 없음, 실제 단가의 기존 산식 적용을 검증했습니다. 상세 실행·source hash는 `DWI-11-published-inputs/result.json`에 기록합니다. 전체 type/architecture·품질 검사, 서버·모델·HTTP·UI 통합과 공개 출처 표기 확인은 root가 통합하며 아직 이 하위 작업의 완료 증거로 기록하지 않습니다.
