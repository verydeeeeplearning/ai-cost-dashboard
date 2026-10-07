-- E05-6 통합 검토용 제안. 번호·journal·schema index에 등록하지 않았고 실행하지 않았다.
-- 0037 예약과 enterprise.evaluation_exported 감사/action 등록은 통합 담당이 확정한다.
-- 완료된 export command만 같은 tx에서 이 receipt + audit + idempotency 결과를 저장한다.
-- GET/print/download는 이 테이블을 작성하지 않는다.
create table enterprise_review_export_receipts (
  id uuid primary key,
  organization_id uuid not null references organizations(id),
  data_mode text not null check (data_mode in ('demo','customer')),
  actor_user_id uuid not null references users(id),
  logical_command_id uuid not null,
  report_kind text not null check (report_kind in ('portfolio','decision','tca','economic')),
  portfolio_evaluation_id uuid,
  decision_evaluation_id uuid,
  tca_evaluation_id uuid,
  economic_revision_id uuid,
  fixed_fingerprint text not null check (fixed_fingerprint ~ '^[a-f0-9]{64}$'),
  fingerprint_basis text not null check (fingerprint_basis in ('document_fingerprint','revision_payload_hash')),
  input_hash text not null check (input_hash ~ '^[a-f0-9]{64}$'),
  result_hash text not null check (result_hash ~ '^[a-f0-9]{64}$'),
  projection_hash text not null check (projection_hash ~ '^[a-f0-9]{64}$'),
  content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  projection text not null check (projection in ('full','restricted')),
  output_policy_version text not null check (output_policy_version='enterprise-review-output/1'),
  artifact_format text not null check (artifact_format in ('csv','pdf')),
  engine_refs jsonb not null check (jsonb_typeof(engine_refs)='array'),
  return_position jsonb not null check (jsonb_typeof(return_position)='object'),
  storage_reference text not null,
  created_at timestamptz not null,
  unique (organization_id,data_mode,id),
  unique (organization_id,data_mode,actor_user_id,logical_command_id),
  check (num_nonnulls(portfolio_evaluation_id,decision_evaluation_id,tca_evaluation_id,economic_revision_id)=1),
  check ((report_kind='portfolio')=(portfolio_evaluation_id is not null)),
  check ((report_kind='decision')=(decision_evaluation_id is not null)),
  check ((report_kind='tca')=(tca_evaluation_id is not null)),
  check ((report_kind='economic')=(economic_revision_id is not null)),
  check ((report_kind='economic')=(fingerprint_basis='revision_payload_hash')),
  foreign key (organization_id,data_mode,portfolio_evaluation_id) references enterprise_portfolio_evaluations(organization_id,data_mode,id),
  foreign key (organization_id,data_mode,decision_evaluation_id) references enterprise_decision_evaluations(organization_id,data_mode,id),
  foreign key (organization_id,data_mode,tca_evaluation_id) references tca_evaluations(organization_id,data_mode,id),
  foreign key (organization_id,data_mode,economic_revision_id) references observation_revisions(organization_id,data_mode,id)
);
-- integration은 공통 reject_mutation/reject_truncate trigger를 등록하고 head/ref/hash 대사를 보강한다.
-- economic_revision_id의 record_kind='economic_evaluation'은 typed writer + DB trigger에서 대사한다.
-- 원문·금액·원본 token은 receipt/audit payload에 넣지 않는다. storage_reference는 서버가 생성한다.
-- share는 별도 revoke 가능한 identity+immutable event와 token hash만 저장하는 계약을 먼저 확정한다.
-- 외부 공유 시 current role + 각 source external_report/redistribute를 별도 확인하며 internal_report로 대신하지 않는다.
