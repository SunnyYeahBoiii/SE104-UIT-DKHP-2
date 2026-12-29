ALTER TYPE "LedgerEntryType" ADD VALUE 'CREDIT_TUITION';
ALTER TABLE ledger_entry ADD CONSTRAINT credit_tuition_debit
  CHECK (type::text <> 'CREDIT_TUITION' OR direction = 'DEBIT');

ALTER TABLE fee_schedule
  ALTER COLUMN base_tuition SET DEFAULT 0,
  ALTER COLUMN theory_credit_rate DROP NOT NULL,
  ALTER COLUMN practice_credit_rate DROP NOT NULL;
ALTER TABLE term ADD COLUMN fee_locked_at timestamptz(3);
ALTER TABLE registration_form
  ADD COLUMN billing_cohort_id integer,
  ADD COLUMN billing_system_id integer,
  ADD COLUMN billing_discount_rate integer,
  ADD COLUMN billing_discount_name text,
  ADD COLUMN billed_at timestamptz(3);

CREATE TABLE term_fee (
  term_id integer NOT NULL REFERENCES term(id) ON DELETE CASCADE ON UPDATE CASCADE,
  cohort_id integer NOT NULL REFERENCES cohort(id) ON UPDATE CASCADE,
  training_system_id integer NOT NULL REFERENCES training_system(id) ON UPDATE CASCADE,
  theory_credit_rate bigint NOT NULL CHECK (theory_credit_rate > 0),
  practice_credit_rate bigint NOT NULL CHECK (practice_credit_rate > 0),
  PRIMARY KEY (term_id, cohort_id, training_system_id)
);

-- Adopt only windows already open at cutover. Historical terms keep their original ledger.
UPDATE term SET fee_locked_at = now() WHERE phase IN ('REGISTRATION','ADJUSTMENT');
INSERT INTO term_fee
SELECT t.id, f.cohort_id, f.training_system_id, f.theory_credit_rate, f.practice_credit_rate
FROM term t CROSS JOIN fee_schedule f
WHERE t.fee_locked_at IS NOT NULL AND f.theory_credit_rate > 0 AND f.practice_credit_rate > 0;

-- HP-05: offset outstanding legacy charges once, preserving receipts and previous reversals.
INSERT INTO ledger_entry (student_id, term_id, type, direction, amount, discount_rate,
                          description, enrollment_id, related_entry_id)
SELECT l.student_id, l.term_id, (l.type::text || '_REVERSAL')::"LedgerEntryType",
       (CASE WHEN l.direction = 'DEBIT' THEN 'CREDIT' ELSE 'DEBIT' END)::"LedgerDirection",
       l.amount, l.discount_rate, 'Đảo khoản cũ khi chuyển sang học phí tín chỉ', l.enrollment_id, l.id
FROM ledger_entry l JOIN term t ON t.id = l.term_id
WHERE t.phase IN ('PREPARATION','REGISTRATION','ADJUSTMENT') AND l.type IN ('BASE_TUITION','SURCHARGE','DISCOUNT')
AND NOT EXISTS (SELECT 1 FROM ledger_entry r WHERE r.related_entry_id = l.id
                AND r.type::text = l.type::text || '_REVERSAL');
