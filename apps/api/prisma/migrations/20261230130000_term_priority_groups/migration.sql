-- ADR-0038: each term keeps its own copy of the priority-group table, and opens only after that copy
-- is locked. Terms that opened before this rule keep NULL: nobody locked anything for them, and only a
-- term in PREPARATION reads the column.
ALTER TABLE term ADD COLUMN priority_groups_locked_at TIMESTAMPTZ(3);

CREATE TABLE term_priority_group (
  term_id INTEGER NOT NULL,
  priority_group_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  discount_rate INTEGER NOT NULL,
  CONSTRAINT term_priority_group_pkey PRIMARY KEY (term_id, priority_group_id),
  CONSTRAINT term_priority_group_term_id_fkey
    FOREIGN KEY (term_id) REFERENCES term (id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT term_priority_group_priority_group_id_fkey
    FOREIGN KEY (priority_group_id) REFERENCES priority_group (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT term_priority_group_discount_rate_check CHECK (discount_rate BETWEEN 0 AND 100)
);

-- Every existing term starts from the table that was shared until now.
INSERT INTO term_priority_group (term_id, priority_group_id, name, discount_rate)
SELECT term.id, priority_group.id, priority_group.name, priority_group.discount_rate
FROM term CROSS JOIN priority_group;

ALTER TABLE priority_group DROP COLUMN name, DROP COLUMN discount_rate;

-- Terms are created outside the app, so the copy for a new term is made here: it starts from the
-- table of the term before it.
CREATE FUNCTION copy_term_priority_groups() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO term_priority_group (term_id, priority_group_id, name, discount_rate)
  SELECT NEW.id, priority_group_id, name, discount_rate
  FROM term_priority_group
  WHERE term_id = (
    SELECT id FROM term WHERE term_code < NEW.term_code ORDER BY term_code DESC LIMIT 1
  );
  RETURN NULL;
END;
$$;

CREATE TRIGGER term_copy_priority_groups AFTER INSERT ON term
  FOR EACH ROW EXECUTE FUNCTION copy_term_priority_groups();
