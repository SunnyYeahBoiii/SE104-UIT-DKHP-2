BEGIN;

CREATE TABLE curriculum (
  id SERIAL PRIMARY KEY,
  major_code TEXT NOT NULL,
  cohort_id INTEGER NOT NULL REFERENCES cohort(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  training_system_id INTEGER NOT NULL REFERENCES training_system(id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE UNIQUE INDEX curriculum_major_code_cohort_id_training_system_id_key
  ON curriculum (major_code, cohort_id, training_system_id);

CREATE TABLE curriculum_course (
  curriculum_id INTEGER NOT NULL REFERENCES curriculum(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  course_id INTEGER NOT NULL REFERENCES course(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  semester INTEGER NOT NULL CHECK (semester > 0),
  note TEXT,
  PRIMARY KEY (curriculum_id, course_id)
);

ALTER TABLE term_course_catalog ADD COLUMN curricula JSONB;

COMMIT;
