-- ADR-0039: every term owns its copy of the course list from the day it is created. Staff edit that
-- copy while the term is in PREPARATION; locked_at is set when they lock it.
ALTER TABLE term_course_catalog
  ALTER COLUMN locked_at DROP NOT NULL,
  ALTER COLUMN locked_at DROP DEFAULT,
  -- BM3 is stored per cohort, so a copy per term had no reader left.
  DROP COLUMN curricula;

-- Terms without a copy were reading the shared tables. Give them those rows as their own copy. A term
-- that already opened can no longer be edited, so its copy counts as locked.
INSERT INTO term_course_catalog (term_id, locked_at, snapshot)
SELECT
  term.id,
  CASE WHEN term.phase <> 'PREPARATION' THEN CURRENT_TIMESTAMP END,
  jsonb_build_object('courses', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', c.id,
      'code', c.code,
      'name', c.name,
      'type', c.type,
      'totalPeriods', c.total_periods,
      'credits', c.credits,
      'companionTheoryCourseId', c.companion_theory_course_id,
      'equivalentCourseIds', COALESCE((
        SELECT jsonb_agg(e.equivalent_course_id ORDER BY e.equivalent_course_id)
        FROM course_equivalence e WHERE e.course_id = c.id
      ), '[]'::jsonb),
      'prerequisites', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'prerequisiteCourseId', p.prerequisite_course_id, 'type', p.type
        ) ORDER BY p.prerequisite_course_id)
        FROM prerequisite p WHERE p.course_id = c.id
      ), '[]'::jsonb)
    ) ORDER BY c.code) FROM course c
  ), '[]'::jsonb))
FROM term
WHERE NOT EXISTS (SELECT 1 FROM term_course_catalog t WHERE t.term_id = term.id);

-- The shared tables have no reader left: course keeps only what identifies a course across terms.
DROP TABLE course_equivalence;
DROP TABLE prerequisite;
ALTER TABLE course
  DROP COLUMN type,
  DROP COLUMN total_periods,
  DROP COLUMN credits,
  DROP COLUMN companion_theory_course_id;
DROP TYPE "CourseType";
DROP TYPE "PrerequisiteType";

-- Terms are created outside the app, so the copy for a new term is made here: it starts from the list
-- of the term before it, unlocked. The first term of a database starts with an empty list.
CREATE FUNCTION copy_term_course_catalog() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO term_course_catalog (term_id, snapshot)
  VALUES (NEW.id, COALESCE((
    SELECT previous.snapshot
    FROM term_course_catalog previous JOIN term ON term.id = previous.term_id
    WHERE term.term_code < NEW.term_code
    ORDER BY term.term_code DESC
    LIMIT 1
  ), '{"courses": []}'::jsonb));
  RETURN NULL;
END;
$$;

CREATE TRIGGER term_copy_course_catalog
  AFTER INSERT ON term
  FOR EACH ROW EXECUTE FUNCTION copy_term_course_catalog();
