BEGIN;

-- A -> B records a direct declaration only. Preserve both directions of legacy groups.
CREATE TABLE "course_equivalence_edge" (
  "course_id" INTEGER NOT NULL,
  "equivalent_course_id" INTEGER NOT NULL,
  CONSTRAINT "different_courses" CHECK ("course_id" <> "equivalent_course_id"),
  CONSTRAINT "course_equivalence_course_id_fkey" FOREIGN KEY ("course_id")
    REFERENCES "course" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "course_equivalence_equivalent_course_id_fkey" FOREIGN KEY ("equivalent_course_id")
    REFERENCES "course" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

LOCK TABLE "course" IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO "course_equivalence_edge" ("course_id", "equivalent_course_id")
SELECT a.id, b.id FROM "course" a JOIN "course" b
ON a.equivalence_id = b.equivalence_id AND a.id <> b.id;

ALTER TABLE "course" DROP COLUMN "equivalence_id";
DROP TABLE "course_equivalence";
ALTER TABLE "course_equivalence_edge" RENAME TO "course_equivalence";
ALTER TABLE "course_equivalence" ADD PRIMARY KEY ("course_id", "equivalent_course_id");
CREATE INDEX "course_equivalence_equivalent_course_id_idx" ON "course_equivalence" ("equivalent_course_id");
COMMIT;
