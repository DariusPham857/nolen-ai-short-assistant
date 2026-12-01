CREATE TABLE "export_render_jobs" (
  "id" uuid PRIMARY KEY NOT NULL,
  "snapshot_id" uuid NOT NULL REFERENCES "export_snapshots" ("id"),
  "operator_id" varchar(64) NOT NULL,
  "execution_mode" varchar(6) NOT NULL,
  "settings_hash" varchar(64) NOT NULL,
  "settings" jsonb NOT NULL,
  "state" varchar(9) DEFAULT 'QUEUED' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "result" jsonb,
  "error_code" text,
  CONSTRAINT "export_render_job_input_unique" UNIQUE ("snapshot_id", "execution_mode", "settings_hash"),
  CONSTRAINT "export_render_job_mode" CHECK ("execution_mode" IN ('LIVE', 'REPLAY')),
  CONSTRAINT "export_render_job_outcome" CHECK (
    ("state" = 'QUEUED' AND "result" IS NULL AND "error_code" IS NULL) OR
    ("state" = 'SUCCEEDED' AND "result" IS NOT NULL AND "error_code" IS NULL) OR
    ("state" = 'FAILED' AND "result" IS NULL AND "error_code" IS NOT NULL)
  )
);
--> statement-breakpoint
CREATE INDEX "export_render_jobs_queue_idx" ON "export_render_jobs" ("state", "created_at", "id");
