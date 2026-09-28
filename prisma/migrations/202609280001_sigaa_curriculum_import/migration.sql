ALTER TABLE "flow_items"
ADD COLUMN "external_code" TEXT,
ADD COLUMN "external_requirements" JSONB,
ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

CREATE UNIQUE INDEX "flow_items_flow_code_external_code_key"
ON "flow_items"("flow_code", "external_code");

CREATE TABLE "flow_catalog" (
  "flow_code" TEXT NOT NULL,
  "display_name" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "institution_code" TEXT NOT NULL,
  "course_external_id" TEXT NOT NULL,
  "course_name" TEXT NOT NULL,
  "curriculum_external_id" TEXT NOT NULL,
  "curriculum_code" TEXT NOT NULL,
  "source_url" TEXT NOT NULL,
  "source_checksum" TEXT NOT NULL,
  "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "flow_catalog_pkey" PRIMARY KEY ("flow_code")
);
