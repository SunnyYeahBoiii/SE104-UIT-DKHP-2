CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE');
ALTER TABLE "student" ADD COLUMN "date_of_birth" DATE, ADD COLUMN "gender" "Gender", ADD COLUMN "hometown_district_code" TEXT, ADD COLUMN "major_code" TEXT;
