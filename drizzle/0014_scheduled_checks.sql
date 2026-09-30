CREATE TABLE "scheduled_checks" (
	"check_type" text NOT NULL,
	"checked_on" date NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_scheduled_checks" PRIMARY KEY("check_type","checked_on"),
	CONSTRAINT "ck_scheduled_checks_type" CHECK ("scheduled_checks"."check_type" in ('aggregator_cross_check','model_performance_source')),
	CONSTRAINT "ck_scheduled_checks_payload" CHECK (jsonb_typeof("scheduled_checks"."payload") = 'object')
);
