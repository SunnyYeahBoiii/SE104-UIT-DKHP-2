-- ADR-0037: the largest discount rate decides which group applies, so the rank has no use left.
ALTER TABLE priority_group DROP COLUMN priority;
