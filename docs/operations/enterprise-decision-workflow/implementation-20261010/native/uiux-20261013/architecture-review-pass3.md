# 독립 구조 재검토 pass3

판정은 **CLEAR**입니다. pass2의 두 BLOCK 경로를 최소 상태 분리로 보완한 것을 소스에서 확인했습니다. 이번 판정은 검토한 소스 경계에 대한 것이며 전체 품질·브라우저·78개 인수 기준의 완료를 뜻하지 않습니다.

review-scope.json의 현재 127개 파일 해시를 대사했습니다. 검토 시각·scope 해시·각 파일의 기대값과 실제값은 architecture-review-pass3.json에 있습니다. 제품 delta는 server-investment-panel.tsx와 decision-portfolio-screen.tsx입니다. 시험 원문을 읽었으나 테스트·서버·DB를 실행하지 않았습니다. 기존 보고서를 보존하고 이번 두 보고서만 작성했습니다.

## 해결한 경계

**ARCH-B01 해결:** server-investment-panel.tsx:357~366은 성공한 portfolio POST의 identityId·revisionId·generation·editEpoch를 별도 knownReceipt에 보존합니다. 표시 조회를 hydrate 단계로 전환합니다. hydrateSavedRevision(:228~266)은 정확한 identity/revision GET만 수행하며 반환 대상 일치와 securityEpoch를 검사합니다. 422·전송·5xx 등 조회 실패는 hydration을 유지하고 입력과 새 쓰기를 잠급니다(:178~181,382~391). 복구 버튼(:452~460)은 GET만 실행하므로 새 create/revise로 저장 결과를 다시 만드는 경로가 없습니다. 성공 뒤 view에 실제 조회 결과의 identity/CAS를 반영합니다. 고정 개정을 조회해 current generation이 바뀌었더라도 다음 revise의 기존 서버 CAS 검사가 남습니다.

**ARCH-B02 해결:** compareLatest(:409)의 operation은 read와 구분된 compare입니다. 실패 처리(:182~186)는 비권한 오류에서 conflict를 유지하며 latest만 지웁니다. 일반 재조회는 conflict 동안 비활성이고 비교 GET을 다시 할 수 있습니다. 최신 개정을 명시적으로 기준에 적용하기 전에는 초안과 원래 view를 유지합니다. 401/403은 비교 보존보다 권리 가림을 우선합니다.

**권리와 늦은 응답:** knownReceipt는 이름·계산 결과 없이 대상 참조만 보관합니다. 401/403은 denied로 전환하면서 securityEpoch를 높이고 view·평가·선택·이름을 지웁니다(:210~226). 후보 목록의 거절 역시 edit/security epoch를 높이고 표시를 가립니다(:392~406). hydration 진행 중 거절이 발생하면 기존 응답은 securityEpoch 검사(:236)에서 표시를 복구하지 못합니다. 명시적 권리 재조회는 knownReceipt가 있으면 알려진 저장 개정의 GET을 수행합니다(:270~273). 실패한 조회를 쓰기 재시도로 해석하지 않습니다. scope/session/kind remount 경계와 서버의 현재 접근 재검사는 유지됩니다.

**X01 고정 이름:** decision-portfolio-screen.tsx:44~45의 choiceLabel은 서버가 반환한 고정 caseName/alternativeName을 사용합니다. 후보 표(:218), 선행 후보(:228), 상세 drawer(:616)에 같은 표현을 연결했습니다. 선택 ID·지문·기존 dependency 대상·document를 바꾸거나 현재 head 이름을 과거 평가 이름으로 대체하지 않습니다.

## 유지한 결과와 미확인

ARCH-W01의 오류 사유 분리, 여러 행의 함수형 선택 초기화, 세 형식 reader·두 권리 snapshot·안정 cursor·기존 쓰기 payload·S/현대 경로 분리·D02 projection 설명 경계를 유지합니다. 제품 delta는 표시·UI 상태에 한정되며 도메인·계산 원문·엔진·보호 archive의 변경은 없습니다.

ARCH-W02는 신규 계약 결함이 아닌 읽기 비용 가설과 미검증 조건입니다. 기존 X01 fixed 검사·두 snapshot 비용과 새 고정 이름 조회를 구분합니다. 승인된 조회 한도20/50과 실제 Next 한 실행의 시간 관찰만 있으며 p95·부하 PASS를 주장하지 않습니다. 성능 최적화 중단을 유지하고 새 cache·검사 생략·추가 성능 규칙을 요구하지 않습니다.

부모가 실행 중인 회귀의 최종 결과, 실제 브라우저에서의 혼합 오류 복구, 전체 품질과78개 최종 인수는 미확인입니다. 새 시험 원문에는 compare의 TypeError/503, create/revise 성공 후 GET422/503, 정확한 개정 GET-only 복구와 다음 revise 대상/CAS 검사가 포함돼 있습니다. 시험의 존재와 통과를 구분합니다. 검토 뒤 수정이 있으면 새 해시를 기록하고 해당 경로를 다시 확인해야 합니다. 고객 연결·push·운영 보류와 기존 자료 보존은 유지합니다.
