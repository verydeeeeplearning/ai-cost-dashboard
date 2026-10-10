# 고정 안건에서 원천 수집 범위 확인

2026-10-11에 DWI-10의 수집 기록을 D02 조회에 연결했습니다. 상태는 `in_progress`입니다. 수집 실패·지연의 종합 상태와 자동 화면 갱신은 남아 있습니다.

`ReadDecisionWorkspace`는 고정 TCA의 boundary에서 전체 입력 snapshot을 읽고, 그 평가가 사용하거나 기다리던 원천의 현재 checkpoint를 조회합니다. 새로 연결한 원천을 과거 평가의 원천으로 소급하지 않습니다. 여러 원천의 공통 수집 기준 시각은 마지막 정상 수집의 `dataThrough` 중 가장 이른 시각입니다. 하나라도 기준 시각이 없으면 전체 기준 시각은 null입니다.

응답의 `freshness`에 `sourceStatus:reported`, `sourceCount`, `hasMore`, `collectionBasis:fixed_evaluation_sources_current_checkpoints`를 추가했습니다. 원천이64개를 넘거나 고정 snapshot·checkpoint를 확보하지 못하면 `not_checked`와 사유를 반환합니다. 이 metadata는 현재 수집 기록이며 고정 평가의 금액·manifest·fingerprint는 그대로 유지합니다. 원천이 보고한 수집 시각을 전체 서비스의 실측 완전성이나 연동 정상 판정으로 바꾸지 않습니다.

snapshot 전체 참조의 현재 읽기 권한을 확인하고, 응답 직전에 고정 평가의 현재 권한을 다시 확인합니다. GET은 수집·평가·감사 쓰기를 수행하지 않습니다. 원천의 마지막 정상 receipt에서 잔여 자료가 확인되면 추가 수집이 남았음을 표시합니다. 실패·지연 종합 상태는 아직 확인하지 않았다는 안내도 유지합니다.

화면은 비교 시간대로 수집 시각을 표시합니다. 예를 들어 `2026-09-30T15:00:00Z`는 Asia/Seoul에서 `2026-10-01 00:00`입니다. 현재 수집 기록과 당시 고정한 평가를 구분하고, 새 자료를 비용에 적용하려면 새 평가가 필요함을 설명합니다.

실제 SQL·HTTP 시험에서 현재 기준 시각, 같은 자료의 후속 수집에 따른 `hasMore` 변경, 과거 평가 금액·hash 유지, 새 원천을 새 평가부터 포함하는 동작, 두 원천의 공통 기준 시각을 확인했습니다. 기존 권한 철회·읽기 전용·고정 상세 회귀와 화면 시간대 시험도 통합 검사에 포함합니다. RED와 GREEN은 `native/dwi10-workspace-freshness-*`에 보관합니다.

브라우저는 실제 HTTP·격리 PGlite를 연결한 React 도구에서 확인합니다. 실제 Next·Clerk, 전체 화면·전체 품질 명령, 운영 배포와 고객 연결은 이번 완료 범위가 아닙니다. [통합 증거](analysis-20261011/result.json)를 따릅니다.
