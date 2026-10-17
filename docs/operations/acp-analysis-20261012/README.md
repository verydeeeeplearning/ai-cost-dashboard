# Enterprise 분석 센터 구현·검증 기록

2026-10-12 사용자가 Main의 모델 성능·InferenceX·가격 분석을 Enterprise에서도 사용할 수 있게 구현하고 반복 합성 시연 문구를 정리하도록 요청했습니다. ECI 같은 모델 성능 지표도 포함하도록 추가 지시했습니다. GPT-6.1 Sol 병렬 작업으로 기존 Main 화면과 서비스를 재사용했습니다.

실제 작업 폴더는 `C:/Users/aquap/Documents/Codex/2026-10-07/task/enterprise-integration`이며 브랜치는 `codex/windows-enterprise-integration`입니다. 원본 Desktop·Deloitte 참고 저장소, 기존 미커밋 구현·운영 데이터·시험 자료는 보존했습니다. 커밋·push·배포·환경 설정·고객 연결을 진행하지 않았습니다.

## 구현한 범위

`/enterprise/[organizationId]/analysis`에서 모델 성능·GPU 추론·공급 가격 탭을 제공합니다. demo 또는 유효 UUID와 demo/customer 모드만 받으며 잘못된 경로·모드는 404로 처리합니다. 기존 결정 화면들의 허용 탐색에 분석 센터를 연결했습니다. customer 화면에서 다른 Enterprise 메뉴를 임의로 활성화하지 않습니다.

| 화면 | 재사용한 Main 모듈 | 제공하는 분석 |
| --- | --- | --- |
| 모델 성능 | ModelPerformanceScreen | 출처별 실제 지표·개별 과제, 성능/혼합 단가 산점도·파레토 선·요청 비용·후보 표·검색·정렬·GPU 비교 연결 |
| GPU 추론 | HardwareComparisonScreen | InferenceX 측정 곡선, 응답 속도별 GPU당 처리량·토큰 비용·비용 역전 구간·운영점·가격/측정 근거 |
| 공급 가격 | CatalogScreen | 모델·공급 채널·단위별 가격과 상세, 공개 여부·등급·검색·정렬·자료 불일치 표시 |

Main의 페이지 wrapper 대신 실제 화면 모듈과 유스케이스를 재사용했습니다. 전역 Main 입력을 변경하거나 고객 저장·조합 적용 명령을 실행하지 않습니다. 비교용 기본 업무와 수요는 접힌 참고 가정에 설명합니다. 기준 업무의 선택 조합은 실제 고객 품질 검증이나 승인 예산이 아닙니다. 전체 Main의 모든 화면을 옮긴 것은 아니며 별도 전환점 화면·CSV 입력 명령은 추가하지 않았습니다.

기본 번들은 가격 `2026-06-workbook`, Epoch 성능 `epoch-2026-09-30`, InferenceX `inferencex-2026-09-29`를 사용합니다. 최신 시장 가격으로 표현하지 않습니다. HTTP 환경은 기존 공개 발행 가격·벤치마크 조회 계약을 사용합니다. 고정 출처 파일은 변경하지 않았습니다.

### ECI와 Artificial Analysis

ECI는 Epoch AI의 지표입니다. Artificial Analysis의 Intelligence Index와 개별 벤치마크는 출처·정의를 구분해야 하며 기존 지표 DTO와 비교 모듈을 재사용합니다. 현재 번들에는 Epoch의 ECI·GPQA diamond·SWE-Bench verified·OTIS Mock AIME가 있습니다. 속도·첫 토큰 지연 등 실제 제공 자료가 없는 필드를 만들어 채우지 않습니다.

기존 AA 무료 수집기와 발행기는 조직 내부 이용 조건을 적용합니다. 공개 분석 센터는 조직 내부 AA 자료를 읽지 않습니다. AA 선택 시 실제 미제공 사유·이용 범위·재조회·Epoch 복귀를 제공합니다. 공개 자료가 있는 것처럼 AA 그래프를 만들지 않습니다. 정식 조직 이용 경로의 활성화·고객 연결 재개는 별도 범위입니다. 정의 확인에는 [Epoch ECI](https://epoch.ai/eci), [AA API 문서](https://artificialanalysis.ai/data-api/docs), [AA Intelligence Index](https://artificialanalysis.ai/evaluations/artificial-analysis-intelligence-index)를 사용했습니다.

### 조회·상태 경계

- 공개 조회는 실제 필요한 GET 경로의 허용 목록으로 제한하며 credentials를 제외합니다. 조직·Enterprise·비공개·다른 출처·정규화 우회 경로는 요청 전에 거부합니다.
- 성능 원문 전에 공개 scope 상태를 확인합니다. 출처와 고정 자료가 다르면 비교를 거부합니다. 모드·조직 전환은 별도 로컬 상태이며 이전 비동기 결과를 표시하지 않습니다.
- Next의 native history 계약에 맞춰 null 상태로 주소를 갱신합니다. 출처 전환 뒤 도착한 이전 모델 화면 콜백은 mp를 다시 기록하지 않습니다. GPU 설정과 정상 지표 상태는 유지합니다.
- 값 없음·부분 범위·관측 가격/계산 가능한 가격·측정/추정 처리량·선택/승인/지급/실현 성과의 구분을 보존합니다.

## 문구와 화면 개선

Enterprise 공통 배지와 반복 합성 시연 접두사, 브라우저 저장·검토·관측 갱신·투자 준비 문구를 중립적인 기능 이름으로 정리했습니다. dataMode·syntheticDependency·출처/권리·SQL/API 계약과 fixture의 실제 성격은 바꾸지 않았습니다. 자료 근거와 보고서 근거 상세에 예시 입력이 실제 고객 계약·승인·지급·실현 성과를 뜻하지 않는다는 설명을 유지합니다. 관리자 준비·원천·기술 이름을 전역 치환하지 않았습니다.

모바일 조건은 두 열로 배치하고 보기 전환은 44px로 넓혔습니다. 그래프를 선택·후보 메타데이터보다 먼저 보여 줍니다. ECharts의 기존 hideOverlap에 필요한 LabelLayout 모듈을 등록하고 강조 시 전체 이름을 표시합니다. 읽기 전용 GPU에서는 없는 적용 행동을 설명하지 않습니다. 모델 표의 등급 줄바꿈을 방지하고 회사·행동 열 폭과 초점·좌우 이동 안내를 보완했습니다. 검색 후에도 유지하는 결론은 검색 전 후보 기준임을 명시합니다.

## 실제 검증

명령 원문은 `../enterprise-decision-workflow/implementation-20261010/native/acp-analysis-*`와 `acp-chart-*`에 있습니다. 실패·재실행·원본 해시는 삭제하지 않았습니다.

| 확인 | 실제 결과 |
| --- | --- |
| 새 공개 서비스·링크·client | 마지막 집중 시험 3파일·31건 통과. 출처 전환·늦은 callback·조직 경계·공개 경로·실제 가격 표를 포함합니다. |
| Main·화면 수정 | 관련 집중 회귀 통과. 수정 전 실패와 수정 후 성공을 기록했습니다. |
| 차트 | 2파일·6건 및 scoped lint/format 통과. 데이터 좌표·파레토 선·tooltip과 모듈 등록을 확인했습니다. |
| 전체 presentation | 217파일·1,710건 중 1,709건 통과. 남은 실패는 제거한 합성 접두사를 기대한 공유 탭 시험입니다. 기대 이름만 갱신한 뒤 해당 1파일·8건 재시험이 통과했습니다. 다른 초점·ID·화면 격리 검증은 유지했습니다. |
| 타입 | 최종 typecheck 통과. copy 정리 중 드러난 exhaustive union의 never 접근은 최소 수정했습니다. |
| lint·format·계층 | 전체 lint와 format:check, 최종 lint:arch 모두 통과했습니다. |
| 전체 빌드 | `acp-analysis-webpack-build-final`: build --webpack 통과, 241.19초. 새 analysis 경로를 포함합니다. |
| 실제 Next | 임시 3204 Webpack 서버에서 ECI·GPQA 전환, AA 미제공·Epoch 복귀·mp 제거, 실제 GPU 곡선과 34개 가격 목록을 확인했습니다. 1440·390px과 320px 빈/긴 검색·회복을 확인했습니다. 표 ArrowRight 이동은 실제 scrollLeft 40입니다. |

### Design Autopilot과 독립 검토

새 사용자 요청의 실행은 `20261012-095638-187d`입니다. 기존 ACP 세계와 계획을 고정하고 구현·실제 자동 검사·수정·재검사를 수행했습니다. 마지막 presentation 리비전은 `fs-1d263f197fe0ddc8`이며 자동 검사 16 PASS·1 NOT_APPLICABLE입니다. 이전 실행의 D02 5초 초과와 BLOCKED 기록은 별도이며 완료로 바꾸지 않았습니다.

독립 A와 B는 별도 GPT-6.1 Sol 맥락입니다. A 완료 뒤 B 결과를 종합했습니다. 초기 A 26/40 이후 최종 A와 수정 판정은 29/40을 유지했습니다. B 탐지는 네 TSX에서 한 번 실행해 0건이며 최종 변경에 재탐지한 결과로 표시하지 않습니다. 최종 B 재연결은 실패해 유효한 부모 캡처·소스를 대조했습니다. live overlay는 read-only 브라우저 제한으로 수행하지 않았습니다.

App client가 presentation 프로젝트 밖이어서 첫 craft 기록을 제어기가 거부했습니다. 이를 보존하고 실제 재사용한 Main 모델 표시 모듈을 고정 대상으로 기록했으며 표시 모듈의 craft는 PASS입니다. App 계층은 별도 해시·단위·실제 Next·전체 빌드의 범위이며 자동 소스 스냅숏에 포함했다고 주장하지 않습니다.

별도 CLI 검토는 GPT-6.1 Sol을 실제 요청했으나 계정에서 지원되지 않아 시작하지 못했습니다. 다른 모델로 바꾸지 않고 원본 rubric의 단일 맥락 검토로 대체했습니다. 사업 사실과 전 범위 문체 검토는 NOT_RUN입니다. 제어기 최종 상태는 **DELIVERED_WITH_LIMITATIONS**입니다. 마감 reviewer의 최종 **ship**은 표 개선과 잘못 읽은 PRODUCT 경로 정정의 채점 범위에 한정합니다. [비평](critique-final.md), [A 수정 판정](assessment-a-fix-verdict.md), [B 최종](assessment-b-final.md), [마감 판정](finish-verdict.md), [시각 체계 계승](design-system-check.md)을 함께 확인합니다.

## 증거·저장·종료

변경 전 원문은 before-copy·before-root·before-analysis·before-chart와 각 manifest에 보존했습니다. 잘못된 첫 캡처도 보존하고 실제 화면으로 재캡처했습니다. 유효한 결과는 presentation의 `.impeccable/review/acp-analysis-final/`에 있습니다. 같은 이름의 수정 전 캡처는 before-finish에 보존했습니다.

첫 기본 build는 Turbopack이 새 pg·Playwright junction을 만들어 저장 보호 장치가 중지했습니다. 새 junction 2개의 복원 메타데이터를 turbopack-junctions.json에 기록한 뒤 링크 객체만 비재귀 해제했습니다. 기존 대상 의존성과 나머지 빌드 자료를 보존했고 guard를 유지한 채 명시적 Webpack으로 재시험했습니다. 시험 저장 상한은 사용자 승인한 24GiB 그대로이며 기존 자료 삭제·상한 변경을 하지 않았습니다.

임시 3204 listener PID 46956의 소유·경로를 확인해 종료했습니다. 검증 탭과 viewport를 정리하고 local theme을 원래 Dark로 복원했습니다. 이번 Next·두 빌드가 추가한 임시 tsconfig include 6개만 제거했습니다. 기존 다른 설정·사용자 서버 3192/3193은 종료하지 않았습니다.

마지막 정식 저장 계측은 2026-10-12 20:33:10 KST의 25,083,157,643bytes(약 23.36GiB)입니다. 24GiB 상한과 369,098,752bytes 예약 검사를 통과했습니다. 이후 작은 문서·591개 소스/시험 파일 해시를 추가했으며 계측 시점과 구분합니다. final-source-manifest.json은 최종 상태의 해시이며 변경 파일 목록이나 전체 Enterprise 완료 증거가 아닙니다.

## 남은 확인

긴 표와 하단 근거 이동은 부분 개선이며 가격 상세의 영어 원문·모바일 호버 안내는 후속입니다. 개별 사업 사실 확인 표식·외부 원천 대사, 공유 Main 포함 전 범위 문체, 전체 fixture stress·보조 기술·200% 확대·다크 전 범위는 미확인입니다. AA 조직 경로·실제 고객 연결·Clerk/플랫폼 E2E·운영 반영은 완료하지 않았습니다. 기존 55개 작업·11개 화면·180개 및 후속 기준의 전체 완료 판정을 바꾸지 않습니다.

Questions skipped: 최종 우선 문제 2건이며 구현 범위와 ACP 방향은 사용자가 확인했습니다.
