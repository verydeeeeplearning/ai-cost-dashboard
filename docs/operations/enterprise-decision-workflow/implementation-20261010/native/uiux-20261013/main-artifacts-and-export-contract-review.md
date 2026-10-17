# Main 산출물과 export 계약 독립 읽기 검토

지정한 7개 시험만 `regression-repair-before.json`의 SHA 백업과 현재 소스 diff로 대사했습니다. 시험·서버·빌드를 실행하지 않았고 제품·시험을 수정하지 않았습니다. 다른 작업자의 수리와 전체 결과를 이 검토에 포함하지 않습니다. 한국어 문체 스킬의 의미·조건·수치 보존 기준을 적용했습니다.

## 검토 결과

지정 범위에서 기존 hash·count·bytes·현재 권리·CAS·replay 검사의 삭제나 timeout·금액·가격 assertion의 완화를 발견하지 않았습니다. 아래 평가는 소스 diff의 계약 검토이며 실제 GREEN 결과가 아닙니다.

| 시험 | 백업 대비 변경과 판단 |
| --- | --- |
| layout.spec.ts | 고정 captures 경로를 `enterpriseTestArtifactDirectory('main-layout')`로 바꿨습니다. 기존 screenshot 파일명과 loop·화면·모바일 assertion,180000ms timeout은 그대로입니다. |
| phase2a-carryovers.spec.ts | summary 실패와 public layout의 두 고정 디렉터리를 각각 main-summary-failure/main-public-layout 용도로 바꿨습니다. mkdir·파일명·120000ms timeout과 기존 오류/화면 assertion은 유지했습니다. |
| model-performance.spec.ts | empty/ready screenshot 두 개를 서로 다른 목적의 새 디렉터리에 기록합니다. 그래프·표·행·radio assertion은 유지했습니다. |
| new-review.spec.ts | navigation screenshot만 main-analysis-navigation 디렉터리로 옮겼습니다. 메뉴 5개 경로와 중복 없음 assertion은 유지했습니다. |
| api-candidate.spec.ts | 실제 ‘대안 비교’ Link 클릭과 pathname /models waitForURL을 Promise.all로 묶었습니다. Browser Alpha 행의 $2,$10,수집 가격,계산 조건 확인 필요 네 oracle과 기존 source/date/detail 검사는 유지했습니다. timeout 추가·가격 변경·direct goto 대체는 없습니다. |
| enterprise-local-shares/shares.spec.ts | exact human guide를 alert에서 확인하고 그 alert의 부모 내부 details를 펼쳐 기존 HTTP403/500/404를 경계 있는 regex로 검사합니다. 여러 alert 전체를 한 개로 오인하지 않습니다. 확인 후 details를 닫습니다. metadata 제거·disabled·rollback count·재시도·현재 권리 등의 기존 assertion은 변경하지 않았습니다. |
| enterprise-ui-exports/exports.spec.ts | 같은 오류 helper로 HTTP403/503/500/409를 보존합니다. receipt ID는 URL exportId,없으면 현재 화면의 정확한 P01 Link href exportId만 사용합니다. href target pathname이 기존 root인지 확인하고 UUID 형식·UI receipt의 ID 표시·API200·API receipt.id의 동일성을 추가했습니다. 기존 count·key·bytes·동일 저장 결과·현재 권리·409 거절 assertion은 유지했습니다. |

## 산출물 경로와 범위

읽은 공통 helper는 `test/support/enterprise-test-storage.ts`의 enterpriseTestArtifactDirectory입니다. 반환 경로는 `.data/enterprise-test-runs/<runUUID>/artifacts-<purpose>-<randomUUID>`이며 실행 ID는 UUID를 검증하고 호출마다 새 UUID를 부여합니다. 이번 4개 Main 파일의 고정 디렉터리/파일 writer 변경은 해당 helper를 사용하므로 기존 저장된 산출물을 같은 경로로 덮어쓰지 않습니다. loop 내부 screenshot은 한 번 만든 새 directory 아래 기존 파일명을 유지합니다.

부모가 집계한 writer105는 실행 횟수·loop를 포함한 전체 집계입니다. 이 읽기 검토는 지정 4개 파일의 변경된 writer와 helper의 유일 경로 생성을 확인했습니다. 이를 새로운 105개 수용 시험이나 이번 실행의 산출물 생성 완료로 기록하지 않습니다.

## 오류와 receipt 의미

shares/exports helper의 permission/server failure/conflict 문구는 현행 ServerCommandErrorView 메시지와 일치합니다. 오류 상세는 같은 alert의 부모 아래에서 찾아 raw HTTP 상태를 검증하므로 human guide로 기술 상태 검사를 대체하지 않았습니다. helper의 open 확인은 이미 펼친 상태를 닫아버리는 실수를 피하고, 검증 후 접는 동작입니다. 실제 브라우저에서 details 및 strict locator가 정상 동작하는지는 GREEN으로 확인해야 합니다.

exports receipt 함수는 stats에서 임의의 마지막 ID를 선택하거나 별도 API 목록을 통해 성공한 객체를 대체하지 않습니다. URL/P01 현재 링크에서 얻은 하나의 ID를 실제 UI receipt와 동일 API receipt에 연결합니다. fallback은 현재 UI에서 식별자를 읽는 계약 보완이며 ID 생성·mock 성공·권리 우회가 아닙니다. UUID 형식과 API result.id 검사가 추가되어 기존보다 식별 관계를 명시적으로 확인합니다.

API waitForURL은 실제 Link 이동의 도착을 기다리는 동기화입니다. 기존 5초 가격 oracle을 삭제하거나 시간을 바꾸지 않았습니다. 다만 navigation wait가 가격 assertion 이전에 추가됐으므로 이 변경을 기존 5초 전체 페이지 이동 성능 충족의 증거로 쓰면 안 됩니다. 실제 응답 시간·성능 기준은 별도 근거가 필요합니다.

소스 검토상 차단할 assertion 완화는 없습니다. 승인된 7개 시험의 실제 재실행에서 UI 오류/receipt 관계와 기존 HTTP·DB·count·hash·bytes·CAS·replay 검사가 끝까지 통과해야 완료할 수 있습니다.