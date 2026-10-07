# Enterprise UI와 UX 설계 작업

대표 과업은 사용자가 선택한 **전사 투자·예산 배분**입니다. 2026-10-07에 전체 11개 화면의 정적 시안과 후속 구현계획을 작성했습니다. 제품 코드·실제 저장·권한·승인·운영 배포의 완료와 구분합니다.

## 완성한 자료

- [전체 시안 PDF](output/pdf/enterprise-screen-design-book.pdf): 표지와 32개 시안, 총 33페이지입니다.
- [화면 명세](SCREEN-CATALOG.md): 각 화면의 목적·입력·주요 행동·이동·저장·모바일·예외 상태를 정리했습니다.
- [상세 구현계획](../../../plans/PLAN_enterprise-ai-economics-implementation.md): 기술 의존 관계, E01~E08의 55개 하위 작업, 자료·권한·검증·이행을 정의했습니다.
- [TC 52개 연결표](../../../plans/enterprise-ai-economics/tc-work-package-map.csv), [수용 기준 180개 연결표](../../../plans/enterprise-ai-economics/acceptance-delivery-map.csv): 기존 책임과 기준을 보존했습니다.
- [정적 검토](reviews/static-truth-review.md)와 [모바일 검토](reviews/static-mobile-review.md): 독립 검토에서 발견한 숫자·상태·배치 문제를 수정했습니다.

| 범위           | 작성·검토한 시안 |
| -------------- | ---------------- |
| 데스크톱       | S01~S11 11개     |
| 모바일         | S01~S11 11개     |
| 공통 상태      | K01~K09 9개      |
| 고정 검토 출력 | P01 1개          |

S08의 편집 B+C+S는 1,100만 원·150시간, 저장 A+C+S는 1,000만 원·130시간입니다. 한도는 1,000만 원·160시간이고 품질은 미확인입니다. 초기 실증 투자, 별도 월간 운영, 별도 고객 상품 예시는 같은 전사 합계로 섞지 않습니다. 모든 고객 자료와 숫자는 합성 시연입니다.

## 확인한 방향과 범위

사용자는 대표 과업, [화면 구성안](UX-BRIEF.md), 제약을 먼저 확인하는 방향을 선택했습니다. 후보·선택 조합·제약을 함께 보고, TCA·품질·계약 근거를 펼치며, 고정 검토의 차이와 선택 이유를 기록합니다. 선택과 실제 투자는 별도 사건입니다.

| 방향 비교 기록        | 이미지                                                                |
| --------------------- | --------------------------------------------------------------------- |
| 선택한 제약 중심 구성 | [원래 선택 이미지](.impeccable/mocks/decision/constraints-first.png)  |
| 조직별 배분 비교 후보 | [비교 이미지](.impeccable/mocks/decision/organization-allocation.png) |
| 검토안 중심 비교 후보 | [비교 이미지](.impeccable/mocks/decision/review-plan.png)             |

선택한 원본은 보존했습니다. 실제 전달 S08 시안은 같은 방향에서 품질 미확인·예산 초과 문구를 보완한 [수정본](screens/desktop/S08.png)입니다. 모바일은 데스크톱 표를 축소하지 않고 한 열·큰 글자·접이식 상세로 재구성했습니다. 편집 중에는 미리보기, 그 결과를 확인한 뒤에는 고정을 수행합니다.

## 생성·검토 기록

기본 image_gen 도구로 생성·수정했고 원본은 Codex 생성 이미지 폴더에 보존했습니다. [manifest](screens/manifest.json)와 이미지 옆 .png.json은 마지막 생성·수정 프롬프트, 참조, 원본 경로, 합성 여부를 담습니다. [프롬프트](screens/prompts/)와 PNG 내부에도 같은 마지막 요청을 기록했습니다. 최초 전체 설계 요청은 manifest의 initialDesignPrompt에 남깁니다. [최종 파일 해시](screens/asset-integrity.json)는 전달 사본의 무결성 기준입니다.

검토 기록의 일부 해시는 PNG 내부 프롬프트 삽입 전 파일을 가리킵니다. 마지막 삽입은 메타데이터 작업이며 화면의 픽셀은 바꾸지 않습니다. 정적 시안에는 실제 고객명·검증된 절감·실매출·체결 계약이 없습니다. 작은 합성 날짜·자료 제목을 실제 운영 근거나 새 데이터 계약으로 채택하지 않습니다.

정적 시안의 작성·검토와 PDF 렌더링 확인을 마쳤습니다. 실제 DOM·클릭·키보드·접근성·저장·계산·권한·브라우저 성능은 미검증입니다. Design Autopilot의 craft 점수나 사용 가능 판정으로 표현하지 않습니다.

## 재생성

prepare-screen-prompts.mjs는 기존 이미지와 마지막 sidecar를 보존하며 목록·프롬프트를 정리합니다. 이미 작성한 S08을 원래 방향 이미지로 덮어쓰지 않습니다. finalize-screen-assets.mjs에는 설치된 Impeccable 실행 파일 경로를 인수로 주어 프롬프트를 PNG에 삽입하고 해시를 기록합니다. 픽셀 변경은 image_gen으로만 수행합니다.

build-design-book.py는 manifest 32개 이미지가 모두 있어야 PDF를 만듭니다. --render는 전체 페이지 목록과 대표 페이지를 tmp/pdf에 렌더합니다. ReportLab·pypdf·Pillow·Poppler와 Windows 맑은 고딕을 사용합니다. PDF에 원본 비율을 유지해 배치하며 이미지 파일을 편집하지 않습니다.

## 코드 구현 전 남은 도구 상태

대표 과업·화면 구성·방향을 재질문하지 않습니다. 선택 페이지 질문 98900232에서 constraints-first와 이번 라운드 buildPath=comp가 확인됐습니다. 영구 기본 선호는 바꾸지 않았습니다.

이전 DA 실행 20261007-005907-a15b는 사용 보류로 종료됐습니다. 선택 이미지 107개 영역·52개 글자 영역을 측정했지만 구성 검토는 답변 없이 시간 만료로 닫혔습니다. component-review 세션은 da720d9cdaeb6d669d3e0f719bcbedbdbbbb3484e1276e6016ad96fd19cda7c2이며 receipt가 없습니다. 보존된 Impeccable build의 plates 단계는 그대로입니다.

이번 전체 정적 시안 작업의 DA 실행은 20261007-021434-7e46이며 기존 확인을 재사용해 방향을 고정했습니다. 사용자의 요청에 따라 모든 정적 시안과 구현계획을 먼저 완료했습니다. 앱 페이지 코드, IMPLEMENTED 기록, 브라우저 audit, craft 통과를 만들지 않았습니다. 정적 설계 완료를 구성 검토 승인으로 대신하지 않습니다.

향후 페이지 코드로 옮길 때 해당 폴더에서 제어기 상태와 구성 검토를 확인하고 검사 계획을 고정합니다. 현재 spec과 확인 대상이 달라졌다면 최신 전체 시안·명세로 구성 계약을 갱신합니다. 실행·snapshot·receipt를 수동 작성하지 않습니다. 이전 보고서의 plan-tampered 표시는 검사 계획을 고정하지 않은 상태에서 종료한 기록이며 고정 뒤 변조한 이력을 뜻하지 않습니다.

기존 저장소의 .impeccable/design.json이 DESIGN.md보다 오래됐다는 진단은 별도로 유지합니다. 이번에는 실제 CSS와 DESIGN.md를 참조했으며 기존 보조 파일을 수정하지 않았습니다.
