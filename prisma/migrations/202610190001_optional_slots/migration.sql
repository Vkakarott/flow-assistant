ALTER TABLE "flow_catalog" ADD COLUMN "optional_slots" INTEGER;
ALTER TABLE "user_flow_progress" ADD COLUMN "optativas" JSONB NOT NULL DEFAULT '{}';
