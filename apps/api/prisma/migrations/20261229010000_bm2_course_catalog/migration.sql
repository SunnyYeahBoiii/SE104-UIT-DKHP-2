CREATE TABLE "term_course_catalog" (
  "term_id" INTEGER PRIMARY KEY REFERENCES "term"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "locked_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "snapshot" JSONB NOT NULL
);

-- Existing terms share the last catalog available before BM2 edits become possible.
WITH snapshot AS (
  SELECT jsonb_build_object(
    'courses', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', c.id,
        'code', c.code,
        'name', c.name,
        'type', c.type,
        'totalPeriods', c.total_periods,
        'credits', c.credits,
        'companionTheoryCourseId', c.companion_theory_course_id,
        'equivalenceId', c.equivalence_id,
        'prerequisites', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'prerequisiteCourseId', p.prerequisite_course_id, 'type', p.type
          ) ORDER BY p.prerequisite_course_id)
          FROM prerequisite p WHERE p.course_id = c.id
        ), '[]'::jsonb)
      ) ORDER BY c.code) FROM course c
    ), '[]'::jsonb),
    'equivalences', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name) ORDER BY e.id)
      FROM course_equivalence e
    ), '[]'::jsonb)
  ) AS data
)
INSERT INTO term_course_catalog (term_id, snapshot)
SELECT term.id, snapshot.data FROM term CROSS JOIN snapshot WHERE term.phase <> 'PREPARATION';
