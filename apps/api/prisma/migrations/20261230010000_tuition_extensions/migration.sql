ALTER TABLE term ADD COLUMN deadlines_confirmed_at timestamptz(3);
-- Existing opened terms retain their common deadline with zero rounds.
UPDATE term SET deadlines_confirmed_at = registration_start_at WHERE phase <> 'PREPARATION';

CREATE TABLE tuition_extension_round (
  term_id integer NOT NULL REFERENCES term(id) ON UPDATE CASCADE ON DELETE CASCADE,
  round_no integer NOT NULL CHECK (round_no BETWEEN 1 AND 3),
  deadline timestamptz(3) NOT NULL,
  opened_at timestamptz(3),
  revision integer NOT NULL DEFAULT 0,
  PRIMARY KEY (term_id, round_no)
);
CREATE TABLE tuition_extension_member (
  term_id integer NOT NULL,
  round_no integer NOT NULL,
  student_id integer NOT NULL REFERENCES student(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  PRIMARY KEY (term_id, round_no, student_id),
  FOREIGN KEY (term_id, round_no) REFERENCES tuition_extension_round(term_id, round_no)
    ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE INDEX tuition_extension_member_student_id_term_id_idx ON tuition_extension_member(student_id,term_id);
