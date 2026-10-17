# 업무 구성·산출물·컴퓨터 사용 평가의 보완 자료

조사는 2026-10-12에 시작했고 통합 정리는 2026-10-13(한국 시간)에 마쳤습니다. METR의 장기 과제 능력·예산 대비 개선과 함께 사용할 네 가지 자료를 확인했습니다. 이 자료의 목적은 기업 업무를 분류하고 합성 시나리오·평가 기준을 설계하는 것입니다. 외부의 사용 비중·시간 추정·평가 성공률을 고객 수요·생산성·ROI로 직접 적용하지 않습니다. 기능 제안은 [13 보강 목록](13-application-enhancement-backlog.md), METR의 상세 계약은 [10 조사](10-metr-long-horizon.md)를 따릅니다.

## 1. 추가 자료와 적용 범위

| 자료 | 확보 가능한 정보 | 제품에서 활용할 결정 | 적용 한계 |
| --- | --- | --- | --- |
| Anthropic Economic Index | 업무/요청/직종/국가별 Claude 사용 집계, 자동화·협업, 자율성, 시간 추정, 산출물 유형 | 처음 어떤 업무를 비교할지, 어떤 결과 단위·부하 시나리오를 만들지 | Claude 표본과 분류기 기반 추정입니다. 고객의 실제 업무 분포·성공률·현금 효과가 아닙니다. |
| O*NET 31.0 데이터베이스 | 직종·과업·활동·중요도·빈도·업무 맥락 | 업무 템플릿과 공개 평가의 관련성을 설명 | 미국 직업 체계입니다. 한국 직무·임금·실제 업무 시간에 자동 대응하지 않습니다. |
| OpenAI GDPval | 직업별 지식 업무의 prompt·참조 자료·산출물 및 평가 방법 | 문서·표·발표·분석 결과의 합격 기준 설계 | 공개 과제와 고객 업무가 같지 않습니다. AA GDPval-AA와 원 평가의 값·척도를 구분합니다. |
| OSWorld 2.1 | 실제 컴퓨터 환경의 장기 작업, 과제·자산·웹 환경·실행 버전 | API 밖의 화면 작업이 포함된 에이전트 대안의 기술 검증 범위 | benchmark 환경의 성공이 고객 UI·권한·프로세스 적격성을 보장하지 않습니다. 기본 도입의 시스템 연결 조건이 아닙니다. |

## 2. Anthropic Economic Index의 실제 데이터 계약

공식 [데이터 카드](https://huggingface.co/datasets/Anthropic/EconomicIndex/blob/main/README.md)는 2026-06-26 릴리스를 연결합니다. 확인한 최신 릴리스의 [스키마 문서](https://huggingface.co/datasets/Anthropic/EconomicIndex/blob/main/release_2026_06_26/data_documentation.md)는 **2026년 4·5월의 월 집계**를 설명합니다. 보고서의 시간대 분석과 이 CSV의 월 단위를 구분합니다. 데이터 저장소 수정일은 관측 월이나 새 조사 완료일이 아닙니다.

확인한 공개 파일 경로는 다음과 같습니다. 키 없이 접근할 수 있는 배포 경로이며, 이번에는 스키마 문서와 메타데이터만 GET하고 전체 CSV는 내려받지 않았습니다.

- `https://huggingface.co/datasets/Anthropic/EconomicIndex/resolve/<revision>/release_2026_06_26/data/aei_claude_ai_2026-06-26.csv`
- `https://huggingface.co/datasets/Anthropic/EconomicIndex/resolve/<revision>/release_2026_06_26/data/aei_1p_api_2026-06-26.csv`

주요 필드는 `date_start`, `date_end`, `geo_id`, `geo_level`, `category_name`, `hierarchy_level`, `metric_id`, `value`, `node_name`, `node_external_id`입니다. 기간 끝은 제외입니다. 지표 종류에는 사용 비중·자동화/협업·자율성·사람의 작업 시간 추정·산출물 유형이 있습니다. **`human_only_time_mean`은 hours, `human_with_ai_time_mean`은 minutes**이므로 단위를 먼저 맞춰야 합니다. 서로 다른 집단의 평균을 빼 고객 절감률을 만들지 않습니다.

Claude chat/Cowork의 지역 세분성과 1P API의 global 범위를 구분합니다. 1P API 파일은 Claude Code를 제외합니다. 공개 기준에 못 미쳐 없는 셀은 미공표 상태이며 0이 아닙니다. country의 일부 상세 업무에는 비중만 있고 모든 primitive가 있는 것은 아닙니다. [공식 스키마](https://huggingface.co/datasets/Anthropic/EconomicIndex/blob/main/release_2026_06_26/data_documentation.md)

자료의 적용 제안은 업무 템플릿·시나리오 후보의 참고입니다. 예를 들어 문서 작성, 코드 수정, 표 분석의 요청/산출물 유형을 합성 기업의 업무 분류에 연결할 수 있습니다. 해당 기업의 실제 시간대 수요와 월 토큰량은 자체 가정 또는 기존 집계 feed에서 얻습니다. [공식 June 보고서](https://www.anthropic.com/research/economic-index-june-2026-report)는 관측된 행동을 설명하며 고객별 수요를 제공하지 않습니다. [January 보고서](https://www.anthropic.com/research/anthropic-economic-index-january-2026-report)의 성공·시간 primitive도 분류기 추정이며 METR의 수행 시험과 동일한 측정이 아닙니다.

권리 확인에서는 HF 상단 `license: mit` 메타와 본문을 분리했습니다. 본문은 **data CC-BY, code MIT**라고 명시합니다. latest 릴리스 스키마도 data CC-BY로 표시하지만 정확한 CC-BY 버전은 명시하지 않습니다. 데이터 사용 계약은 본문·릴리스 조건과 출처 표시를 기준으로 보완하고 메타의 MIT를 데이터 권리로 덮어쓰지 않습니다. [데이터 카드 권리 절](https://huggingface.co/datasets/Anthropic/EconomicIndex/blob/main/README.md)

## 3. O*NET: 고객 연결 없이 시작할 업무 템플릿

[공식 데이터베이스](https://www.onetcenter.org/database.html)의 확인 버전은 **31.0**입니다. Task Statements, Task Ratings, Tasks to DWAs, Occupation Data, Work Context 등의 CSV/JSON/Excel·관계형 자료와 개별 데이터 설명이 있습니다. 버전별 공개 파일을 제품의 공통 참조로 고정하면 고객마다 HR·ERP에서 모든 직무 정의를 수입할 필요가 없습니다. 고객 업무와의 대응은 허용된 작은 매핑과 업무 책임자의 확인이 필요합니다.

항목은 O*NET-SOC 코드·task ID·설명·척도·평점·메타데이터로 연결합니다. 과업의 중요도·빈도는 업무 후보를 분류하는 정보이지 실제 고객 수행 건수나 사람의 실행 시간은 아닙니다. 한국 임금은 KOSA/KOSIS의 해당 직무 통계로 별도 적용하고 양 체계의 대응 근거를 남깁니다.

[Database Services API v2](https://services.onetcenter.org/reference/database/)도 제공하지만 등록 접근이 필요하며 이번에는 호출하지 않았습니다. 분기 업데이트와 원 데이터 버전을 보존합니다. [공식 라이선스](https://www.onetcenter.org/license_db.html)는 지정한 다운로드 데이터에 CC-BY-4.0을 적용하고 출처·버전·수정 표시를 요구합니다. O*NET 전체 웹사이트·도구의 권리로 일반화하지 않습니다.

## 4. GDPval과 OSWorld의 평가 영역 구분

### GDPval: 직업별 산출물

[제작자 안내](https://openai.com/index/gdpval/)와 [공개 데이터](https://huggingface.co/datasets/openai/gdpval/blob/main/README.md)는 직업별 지식 업무를 제공합니다. 공개 데이터 카드에는 44개 직업의 220개 과제, text prompt와 참조 파일을 설명합니다. `data/train-00000-of-00001.parquet`과 supporting/reference·deliverable 파일 경로가 있습니다. 전체 파일과 task schema는 이번에 읽지 않았습니다.

이 자료는 ‘좋은 결과’의 단위를 문서·표·발표·분석 등으로 정의하는 참고입니다. 원 GDPval, AA GDPval-AA Elo, GDP.pdf 등의 값은 평가·설정·척도가 다르므로 같은 점수 열로 합치지 않습니다. 자료 메타와 README에서 포괄 상업 라이선스를 확인하지 못했습니다. 원문을 제품 fixture로 수입하는 권리를 확정하지 않고, 공개 평가 방법과 산출물 유형을 참고해 자체 합성 과제를 설계하는 후보로 둡니다.

### OSWorld 2.1: 실행 환경과 다단계 화면 작업

[공식 저장소](https://github.com/xlang-ai/OSWorld-V2)는 현재 OSWorld 2.1을 권장하고 code·task·asset·website·provider image를 release manifest로 맞추도록 안내합니다. 공개 코드의 Apache-2.0과 실제 과제·자산 접근을 구분합니다. [과제 데이터](https://huggingface.co/datasets/xlangai/osworld_v2_tasks/blob/main/README.md)의 공개 메타는 Apache-2.0, `gated=auto`로 응답했습니다. 전체 자산은 별도 gated 데이터셋이며 이번에 접근 신청·다운로드를 하지 않았습니다.

활용 대상은 읽기 API·도구만으로 처리되지 않는 desktop/web 작업이 있는 안건입니다. UI 조작 오류·환경 준비·권한·웹 상태·재시도·검수 부담까지 별도 평가해야 합니다. 고객 시스템 연결을 줄이기 위해 화면 자동화를 무조건 대체 경로로 택하면 환경 유지 비용을 늘릴 수 있습니다. 제품의 기본 데이터 수집을 OSWorld 환경 구축에 의존시키지 않습니다.

## 5. 작은 공개 GET 확인

[14-workforce-agent-source-check.json](14-workforce-agent-source-check.json)에 다음 메타 응답의 URL·수집 시각·status·SHA·수정일·gated·license 값을 보관했습니다. 200은 메타 조회 성공이며, 모델 실행이나 gated asset 다운로드 성공이 아닙니다.

| 자료 | 실제 메타 확인 | 내용 확인 |
| --- | --- | --- |
| `Anthropic/EconomicIndex` | 200, sha `4e5f69fab13a9c3f7d0dcc31a6f893a9818738f6`, 수정 2026-09-30 | 최신 공개 릴리스 경로·README·스키마 확인, 전체 CSV 미다운로드 |
| `openai/gdpval` | 200, sha `11e7900cdcac61bc4daf59e65feb238acda98fbf`, 수정 2026-02-10 | README·파일 목록 확인, task row/참조 파일 미다운로드 |
| `xlangai/osworld_v2_tasks` | 200, sha `0a1aadad95aa79b00b3783e717d865089ab06e26`, 수정 2026-09-10 | 공개 메타·README 확인, task·asset 파일 및 실행 미확인 |

## 6. 제품에서 지표의 역할을 나누는 방법

| 질문 | 우선 근거 | 기업 사실이 필요한 지점 |
| --- | --- | --- |
| 어떤 업무부터 검토할까 | O*NET·Economic Index의 업무 유형/관측 구성 | 실제 업무량·변경 비용·중요도는 고객 집계 또는 합성 가정 |
| 장기 과제를 어느 모델로 시험할까 | METR time horizon·HCAST/RE-Bench·업무별 평가 | 해당 업무·도구·자료·권한의 합격 pack |
| 결과가 요구 품질에 맞나 | GDPval형 산출물 rubric·한국어/RAG/코드 평가 | 동일 산출물 정의의 실제 수용·검수 결과 |
| 다단계 UI 작업을 맡길 수 있나 | OSWorld·tool/agent benchmark | 고객 환경·지원 기능·권한·실패 복구·검수 부담 |
| 예산을 더 쓰면 좋아지나 | METR expenditure horizon 방법·공개 token/cost 근거 | 동일 조건의 비용–품질/성과 곡선, 사람/AI/협업의 별도 기준 |
| 어느 공급으로 얼마나 처리하나 | InferenceX·가격·국내 요금·정책 | 실제 피크·확보량·계약·합격/SLO는 해당 주장에 필요 |

새 지표는 하나의 ‘기업 자동화 점수’로 합산하지 않습니다. 업무 후보·능력·산출물·실행·원가·가치의 역할을 나누어 D01~D04의 결정 근거로 연결합니다. 공개 자료로 시작할 수 있는 시나리오와 실제 고객 사실이 필요한 결론을 구분합니다.

이번 조사에서는 계정 생성·접근 신청·인증 API·benchmark·고객 업무 시험·제품 코드·빌드·운영 변경을 하지 않았습니다. 데이터 관측 편향, 서로 다른 평가 조건, 미확인 원문 권리는 적용 단계에서 남는 조건입니다.
