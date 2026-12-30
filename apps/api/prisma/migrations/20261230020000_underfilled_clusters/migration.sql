-- LHP-04/ADR-0027: a cluster's minimum lives on its root (the LT, or a class without groups).
ALTER TABLE "course_section" ADD COLUMN "min_enrollment" INTEGER,
ADD COLUMN "cancellation_reason" TEXT;

ALTER TABLE "course_section" ADD CONSTRAINT "course_section_min_enrollment_check"
  CHECK ("min_enrollment" IS NULL OR ("min_enrollment" > 0 AND "parent_section_id" IS NULL));

-- LHP-02: an under-filled cluster is closed (ADR-0035) and says why; a plain closure has no reason here.
ALTER TABLE "course_section" ADD CONSTRAINT "course_section_cancellation_check"
  CHECK (
    "cancellation_reason" IS NULL
    OR ("closed_at" IS NOT NULL AND btrim("cancellation_reason") <> '')
  );
