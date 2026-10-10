# Workflow 평가의 결정 기록 연결

E1 workflow 평가를 기존 불변 결정 기록에 연결했습니다. 평가를 legacy 형식으로 바꾸거나 기존 E0/E1 결과를 수정하지 않습니다. 선택은 고정 평가의 대안 ID만 허용하고 보류·기각은 선택 대안 없이 이유와 조건을 저장합니다. 추천·승인·실현 효과를 선언하지 않습니다.

저장소의 기록 전용 resolver는 각각의 strict legacy/workflow reader를 사용합니다. workflow 대안은 caseInput.alternativeRevisions에서 확인합니다. 기존 평가·대안 FK와 supersedes CAS/불변 제약을 그대로 사용하므로 migration이 없습니다.

신규 기록, 동일 명령 재사용, HTTP 멱등 재전송은 해당 평가와 이전 평가의 현재 process 권한을 확인합니다. 기록 GET은 두 번의 새로운 읽기 snapshot에서 현재 read 권한을 확인합니다. native TCA와 고정 모델·공개 원천 권한은 기존 workflow 입력 검사를 재사용합니다.

RED dwi29-workflow-record-red01은 실제 POST 404로 실패했습니다. GREEN dwi29-workflow-record-green02는 workflow 선택→보류→기각, 재전송, GET, customer 모드 격리, 권한 회수 후 403, 원래 평가 불변과 기존 decisions-api 회귀를 통과했습니다.

기업 고객 연동과 운영 반영은 수행하지 않았습니다. 별도 portfolio/export의 legacy decision 보고서 reader는 이번 기록 경로와 독립적이며 변경하지 않았습니다. DWI27/DWI29 전체 완료를 의미하지 않습니다.
