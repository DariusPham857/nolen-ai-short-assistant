CREATE TABLE "export_snapshots" (
  "id" uuid PRIMARY KEY NOT NULL,
  "film_id" uuid NOT NULL,
  "story_revision_id" uuid NOT NULL,
  "selected_assets_hash" varchar(64) NOT NULL,
  "clip_count" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "export_snapshot_story_fk" FOREIGN KEY ("film_id", "story_revision_id") REFERENCES "story_revisions" ("film_id", "id"),
  CONSTRAINT "export_snapshot_selection_unique" UNIQUE ("film_id", "story_revision_id", "selected_assets_hash"),
  CONSTRAINT "export_snapshot_size_unique" UNIQUE ("id", "film_id", "clip_count"),
  CONSTRAINT "export_snapshot_count_positive" CHECK ("clip_count" > 0)
);
--> statement-breakpoint
CREATE TABLE "export_snapshot_items" (
  "export_id" uuid NOT NULL,
  "film_id" uuid NOT NULL,
  "clip_count" integer NOT NULL,
  "position" integer NOT NULL,
  "scene_id" uuid NOT NULL,
  "shot_id" uuid NOT NULL,
  "shot_revision_id" uuid NOT NULL,
  "asset_id" uuid NOT NULL,
  "sha256_hash" varchar(64) NOT NULL,
  "review_id" uuid NOT NULL,
  "execution_mode" varchar(6) NOT NULL,
  "duration_seconds" integer NOT NULL,
  CONSTRAINT "export_snapshot_items_export_id_position_pk" PRIMARY KEY ("export_id", "position"),
  CONSTRAINT "export_snapshot_shot_unique" UNIQUE ("export_id", "shot_id"),
  CONSTRAINT "export_item_snapshot_fk" FOREIGN KEY ("export_id", "film_id", "clip_count") REFERENCES "export_snapshots" ("id", "film_id", "clip_count"),
  CONSTRAINT "export_item_shot_fk" FOREIGN KEY ("film_id", "shot_id", "shot_revision_id") REFERENCES "shot_revisions" ("film_id", "shot_id", "id"),
  CONSTRAINT "export_item_asset_fk" FOREIGN KEY ("film_id", "asset_id", "shot_revision_id") REFERENCES "assets" ("film_id", "id", "shot_revision_id"),
  CONSTRAINT "export_snapshot_items_review_id_asset_reviews_id_fk" FOREIGN KEY ("review_id") REFERENCES "asset_reviews" ("id"),
  CONSTRAINT "export_item_position_range" CHECK ("position" >= 0 AND "position" < "clip_count"),
  CONSTRAINT "export_item_mode_valid" CHECK ("execution_mode" IN ('LIVE', 'REPLAY')),
  CONSTRAINT "export_item_duration_valid" CHECK ("duration_seconds" BETWEEN 1 AND 60)
);
--> statement-breakpoint
CREATE TRIGGER sp_export_snapshots_immutable BEFORE UPDATE OR DELETE ON export_snapshots
FOR EACH ROW EXECUTE FUNCTION sp_guard_immutable();
--> statement-breakpoint
CREATE TRIGGER sp_export_snapshot_items_immutable BEFORE UPDATE OR DELETE ON export_snapshot_items
FOR EACH ROW EXECUTE FUNCTION sp_guard_immutable();
