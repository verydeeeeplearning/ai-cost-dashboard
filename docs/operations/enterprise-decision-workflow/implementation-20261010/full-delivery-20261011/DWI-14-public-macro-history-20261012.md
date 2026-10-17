# 고정 거시 투자 정책의 역사 조회

실제 Next05에서 원래 E0의 정책과 NPV를 만든 뒤 회사 클라우드 대안을 추가하자, 같은 E0·지문·대안·정책 링크의 macro GET이 409로 바뀌었습니다. 원래 D03 평가 조회는 200이며 옛 평가의 새 쓰기는 차단되는 상태였습니다. `native/decision-next-0ca93278-6185-4b97-830a-54797ee73416/request-journal.jsonl`에는 같은 macro 링크의 정상 200과 개정 후 409가 남아 있습니다.

원인은 읽기 서비스가 고정 평가의 안건 개정과 현재 head의 일치를 요구한 것입니다. 역사 읽기는 명시한 평가가 고정한 개정과 정책을 사용합니다. 따라서 `ReadDecisionMacroInvestment`의 현재 head 일치 조건 한 개만 제거했습니다. 현재 안건의 존재·보관 상태, 정확한 caseRevision·대안·평가 지문·서비스·기간·통화, 정책과 현금 입력 해시, 현재 원천 read/process 권리, 원문 보존 검사는 유지했습니다. 회사 정책 쓰기의 현재 head 조건은 변경하지 않았습니다. 이전 평가의 정책을 새 평가에 명시해 읽는 경우에도 NPV는 `FIXED_CASH_FLOW_EVALUATION_MISMATCH`로 미확인을 유지합니다.

순수 RED `dwi-public-macro-history-unit-red-01`은 역사 읽기 한 건에서 STALE_REVISION을 재현했으며, 옛 평가 쓰기와 보관 안건 거부 두 건은 통과했습니다. 최소 수정 후 `dwi-public-macro-history-unit-green-01`은 기존 할인 계산을 포함한 두 파일 다섯 건을 통과했습니다(11.7초).

실제 SQL/HTTP `dwi-public-macro-history-http-green-01`은 정상 회사 정책 준비, 전력 E1 고정, 정상 cloud 안건 개정 이후 원래 E0의 같은 정책 GET이 200이고 NPV DTO 전체가 개정 전과 같은지 확인했습니다. 정책 payload의 저장 bytes와 해시는 같고 GET으로 행·감사를 추가하지 않습니다. 새 멱등 키로 옛 E0 정책 쓰기를 요청하면 409 STALE_REVISION이며 저장 수는 같습니다. 회사 현금 원문의 정상 만료와 현재 정책 권리 회수 후에는 역사 GET도 거부하지만 원래 정책 bytes는 유지합니다. 한 격리 합성 fixture의 한 시험이 72.07초에 통과했으며 DB를 닫았습니다.

기존 source50 manifest·SHA와 GPU19 증거는 바꾸지 않았습니다. 변경 전 `public-macro-history-before-checkpoint-20261012-01.json`과 변경 후 `public-macro-history-after-checkpoint-20261012-01.json`에 별도 해시를 보존했으며 기존 50개 파일의 SHA는 같습니다. 새 세 파일의 서식 검사를 통과했습니다. 실제 Next에서 수정한 역사 링크를 다시 여는 확인과 전체 품질 판정은 root가 수행합니다. 이 SQL 통과를 전체 UI·성능·수용기준 PASS로 확대하지 않습니다.
