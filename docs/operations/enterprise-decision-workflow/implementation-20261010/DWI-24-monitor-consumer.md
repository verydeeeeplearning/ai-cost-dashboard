# DWI-24 비교 관측의 자동 변화 신호 소비

## 구현 계약

합성 기업의 서버 운영 설정이 고정 평가, 조건 개정, cohort와 정책을 명시합니다. `RegisterSyntheticDecisionMonitors`는 버전이 있는 feed ID로 설정을 조회하고 정상 쓰기 트랜잭션에서 등록합니다. 최초 비교의 cohort나 최신 자료를 기준으로 모니터 범위를 바꾸지 않습니다. 실제 고객 연결, 운영 배포, 계약과 지급은 이 작업에 포함하지 않습니다.

등록 API는 `POST /api/organizations/:organizationId/enterprise/decision-monitors/register`이며 본문은 `{dataMode: 'demo', feedId}`입니다. 원천 수치와 cohort는 클라이언트가 입력하지 않습니다. 등록 시 고정 평가의 존재와 서비스 범위, 현재 조건 head, 현재 처리 권리, 목표 개정과 정책 hash를 확인합니다. 재전송도 현재 접근과 등록된 설정을 다시 확인합니다.

비교 저장의 같은 트랜잭션에서 `sampleConsumer.observe`를 호출합니다. 소비자는 `DecisionFollowupSample` 한 계약을 사용하며 비교 산술을 반복하지 않습니다. 지표는 `cost_delta`, `valid_outcomes` 또는 `completion_count`, `quality_ratio`, `labor_time_delta`를 정확히 대사합니다. 다른 의미의 지표명으로 자동 변환하지 않습니다. 원래 평가가 다른 비교는 같은 cohort라도 소비하지 않습니다.

`observedAt`은 실제 원천의 고정 관측 시각입니다. 생성·수집 시각으로 보충하지 않습니다. 원천 관측 시각이 없거나 현재 정정·rollback 제한으로 계산할 수 없으면 정상 24시간 증거가 되지 않습니다. 조정 cohort에 대해 생산자가 계산한 결과는 전체 적용이 100%가 아니라는 이유만으로 다시 판정하지 않습니다.

경제 sample key는 비교 생성 ID와 별개입니다. 같은 actual 원천을 새 비교 ID로 저장해도 정상 관측 기간을 늘리지 못합니다. 기존 묶음과 발생 reducer를 재사용하며, 정상 24시간의 해제, 6시간 관측 간격, 보류, 큰 변화의 재개, 재발 정책을 유지합니다. 고정 조건과 cohort에 연결한 큰 변화 기준만 사용합니다.

## 저장과 권리

신규 저장 형식은 work signal version 3입니다. v1/v2 기록과 0070/0071 SQL은 수정하지 않습니다. 새 버전은 comparison ID/hash, metric, 경제 sample key, 실제 관측 시각을 고정하고 기존 workflow work item에 연결합니다. 따라서 기존 작업 조회와 사람의 담당·상태·보류 명령을 재사용할 수 있습니다. 이전 원천도 현재 읽기·처리 권리와 보존 상태를 확인합니다.

0076 초안은 `enterprise_decision_monitors`와 `enterprise_decision_monitor_samples`를 추가합니다. 현재 조건 head를 잠그고 work item CAS, sidecar, 감사와 경제 sample receipt를 같은 트랜잭션에 저장합니다. receipt unique key는 모니터·정책·경제 sample입니다. 지연 제약 트리거는 receipt를 누락한 직접 sidecar 저장도 트랜잭션 완료 시 거부합니다. 현재 문서의 원천은 최대 128개이며 한 번에 선택하는 모니터는 99개 이하입니다. 한도를 넘으면 조용히 기록을 버리지 않고 저장을 거부합니다.

현재 수정 파일은 활성 engine artifact와 manifest의 핀 대상이 아닙니다. 기존 artifact hash와 보관본은 갱신하지 않았습니다.

## 검증 상태

- Leaf RED: `dwi24-consumer-leaf-red`에서 구현 없는 소비자 import 실패를 확인했습니다.
- 감사 RED → GREEN: `dwi24-monitor-audit-red`, `dwi24-monitor-audit-green`에서 고유 action과 정확한 metadata 계약을 확인했습니다.
- `dwi24-v3-regression-unit`: 기존 발생·작업 unit을 포함한 7개 파일, 35개 시험이 통과했습니다.
- `dwi24-v3-codec-feed-green`: v3 source binding, 감사 target과 합성 표시, 고정 서버 feed의 조직·버전·외부 수정 격리 시험이 통과했습니다.
- `dwi24-v3-lint-01`과 `dwi24-v3-arch-02`가 통과했습니다. 최근 전체 타입 검사의 C 소유 오류는 없으며, 동시 작업 중인 상업 API의 params 타입 오류는 담당자에게 전달했습니다.
- 비교 생산자와 소비자의 통합 시험은 실제 애플리케이션 유스케이스를 사용한 메모리 트랜잭션 시험입니다. SQL 검증을 완료한 것으로 기록하지 않습니다.

`dwi24-monitor-sql-atomic-green-04`가 실제 SQL·HTTP에서 통과했습니다(41.83초). 서버 feed 등록과 재전송, 비교 저장의 같은 트랜잭션에서 v3 작업 생성, 실제 관측 시각 보존, 경제 sample 재수집 무변경, 현재 권리 조회, v3 보류, 불변 receipt, 권리 회수 후 무저장을 확인했습니다. Hash를 다시 계산해 실제 관측 시각에 24시간을 더한 직접 SQL 저장도 거부했습니다. Capture 감사 실패에서는 비교·작업·감사·경제 receipt가 모두 rollback되었고, 같은 key/body의 재시도는 성공했습니다.

0076 snapshot은 새 격리 cache에서 생성했습니다. 기존 0~75 SQL·snapshot 152개 파일의 hash와 기존 journal 항목을 보존했습니다. 최종 0076 SQL hash는 `49892caf7ed02ac923098b741afde3413d30f193e0a2b6eae6e3db530c28b940`이며 격리 cache의 최종 보존 기록과 대사했습니다. 원천 권리 실패는 현재 포트의 `VALIDATION_BLOCKED`(422)로 반환되고 비공개 원천을 읽지 못합니다.

이 SQL fixture 검증을 제품의 합성 producer 준비 완료로 확대하지 않습니다. 실제 제품의 정상 mutation 경로에서 execution fact, 계획·관측·coverage, 비교와 모니터를 연결하는 producer와 내구성 있는 회사 설정은 다음 작업입니다. GET에서 등록·bootstrap·capture를 수행하지 않습니다.
