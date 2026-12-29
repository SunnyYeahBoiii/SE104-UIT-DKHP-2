-- ADR-0035: the academic office closes a class instead of deleting it.
ALTER TABLE course_section
  ADD COLUMN closed_at TIMESTAMPTZ(3),
  ADD CONSTRAINT course_section_closed_empty_check
    CHECK (closed_at IS NULL OR enrolled_count = 0);
