# 분석 센터 break-ui 확인 (2026-10-12)

최종 공개 분석 화면을 대상으로 짧은 확인을 진행했습니다. 원본 break-ui SKILL.md와 CATALOG.md, korean-plain-writing을 적용했습니다. 제품 코드는 수정하지 않았습니다.

## 무엇이 깨졌는가

| 구분 | 필드·사례 | 확인 결과 | 권고 위치·방법 |
| --- | --- | --- | --- |
| Fragile (실측) | 공급 가격의 모델 검색 | 실제 input의 maxLength는 -1입니다. 모델 성능 검색의 200자 제한과 다릅니다. 이번 확인에서는 매우 긴 공급 가격 입력을 주입하지 않았으므로 화면 파손을 뜻하지 않습니다. | 공급 가격 검색 입력에 실제 데이터·상태 계약과 맞는 길이 제한을 검토합니다. src/presentation/components/catalog-screen.tsx:183의 검색 입력 경계를 확인합니다. |
| Fragile (문구 해석) | 200자 검색으로 후보 0개 | 빈 결과 상태에서 상단 비교 결론은 전체 기준의 파레토 10개·Llama 4 Scout를 유지합니다. 필터는 계산을 바꾸지 않는 기존 설계입니다. 전체 기준 결론임을 모르면 현재 검색의 결과로 읽을 수 있습니다. | src/presentation/components/model-performance-screen.tsx:518에 전체 기준 결론임을 표시하는 문구를 검토합니다. 계산 변경은 권고하지 않습니다. |

Broken 또는 Ugly로 확정한 신규 문제는 없습니다. 위 두 항목은 추가 수정의 승인이나 필수 결함 판정이 아닙니다.

## 판단이 필요한 항목

공급 가격 검색을 200자로 맞출지 실제 검색 계약의 다른 한도를 사용할지 결정할 수 있습니다. 전체 기준 결론은 유지하되 필터와 관계를 문구로 설명하는 방안을 권고합니다.

## 유지된 동작

- 실측 innerWidth 320px, documentElement.scrollWidth 305px입니다. 페이지 전체가 가로로 밀리지 않았습니다.
- 모델 성능 검색에 현실적인 비교 문장을 반복해 정확히 200자로 잘라 입력했습니다. input maxLength는 200입니다. 후보 0개, 제외 34개, 그래프 0개와 초기화·표 보기 동작이 표시됩니다.
- 검색·공개 조건 초기화 후 GPQA diamond 선택이 URL과 화면에 반영됐습니다. 후보 34개, 그래프 21개, 제외 13개가 표시됩니다.
- Artificial Analysis 선택 후 공개 발행 자료 없음, 조직 내부 자료를 읽지 않는다는 안내와 재조회·Epoch 복구 동작이 표시됩니다. Epoch 선택으로 복구됐습니다.
- 모델 표는 내부 폭 271px, scrollWidth 약 1504px, overflow-x auto입니다. 공급 가격 표들은 내부 폭 231px에서 scrollWidth 447/231/233/754px, overflow-x auto입니다. 숫자·열을 페이지 밖으로 밀어내지 않고 표 안에 보관합니다. 오른쪽 열까지 실제 스크롤 조작은 하지 않았습니다.
- 기본 Epoch에서 후보 표 34개, 그래프 24개, 성능 미확인 10개가 별도 표시됩니다. 미확인 성능을 실제 0점으로 표시하지 않았습니다.

## 적용 자료와 한계

| 값 | 경계·제한 | 이번 확인 |
| --- | --- | --- |
| 모델명·공급사·등급·가격 | 기존 공개 기준자료와 Main 모듈 DTO, 모델명 최대 길이는 이번 읽기에서 확인하지 못함 | 기존 34개 자료만 확인 |
| 검색 | 모델 성능 input 200자, models-screen-state.ts MAX_TEXT 200 | 길이 한도·빈 결과·초기화 확인 |
| 지표·출처 | 화면 enum, Epoch/Artificial Analysis | GPQA 전환·AA 미제공·Epoch 복구 |
| 누락 성능·가격·로그 양수 조건 | 실제 Main 계산 및 표·그래프 제외 경계 | 브라우저 기본 누락 안내와 기존 단위 테스트 소스 확인 |
| GPU 모델·처리량·비용 | 실제 Main GPU 비교 모듈 | 탭 진입만 확인, 계산 완료·상세 표는 이번 결과에 포함하지 않음 |

기존 output/acp-break-ui-20261012/entry.tsx는 DecisionWorkspaceScreen의 합성 DTO를 사용하는 결정 현황 전용 개발 harness입니다. 최종 ModelPerformanceScreen·HardwareComparisonScreen·CatalogScreen을 같은 자료 경계로 바로 교체할 수 없습니다. 새 의존성·서버·junction·제품 fixture 없이 이번 짧은 확인에서 재사용하지 않았습니다. 따라서 Demo/Worst case/Empty/One/1,000 rows 전체 fixture stress를 완료했다고 주장하지 않습니다. 최장 모델명·극단 금액·1,000행·200% 확대·다크·RTL 검증은 하지 않았습니다.

기존 test/unit/presentation/enterprise/public-analysis-services.test.ts는 조직 API·비공개 경로·경로 우회·organizationId 쿼리를 거부하고 fetcher가 호출되지 않는 경계를 검증합니다. 공개 HTTP 조회 credentials omit도 검증합니다. model-performance-screen.test.tsx는 누락·0가격 제외, 검색과 계산의 분리, 필터 밖 선택 유지 사례를 포함합니다. 이번에는 테스트를 다시 실행하지 않았습니다. 실제 고객 연결 완료로 해석하지 않습니다.

개발 toggle은 기존 output/acp-break-ui-20261012/entry.tsx에 보존했습니다. 최종 분석 화면에는 추가하지 않았습니다. 별도 생성한 CUA 탭을 닫고 임시 viewport를 reset했습니다. 사용자의 기존 탭·theme·자료를 수정하지 않았습니다.

