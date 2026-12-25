CREATE TABLE IF NOT EXISTS classes (id text PRIMARY KEY, name text NOT NULL, section text NOT NULL, room text NOT NULL);
CREATE TABLE IF NOT EXISTS teachers (id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, subject text NOT NULL);
CREATE TABLE IF NOT EXISTS students (id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, "classId" text NOT NULL REFERENCES classes(id), joined text NOT NULL, status text NOT NULL);
CREATE TABLE IF NOT EXISTS attendance (id text PRIMARY KEY, "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE, date text NOT NULL, status text NOT NULL, UNIQUE ("studentId", date));
CREATE TABLE IF NOT EXISTS grades (id text PRIMARY KEY, "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE, subject text NOT NULL, score text NOT NULL, total text NOT NULL, date text NOT NULL);
CREATE TABLE IF NOT EXISTS fees (id text PRIMARY KEY, "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE, description text NOT NULL, amount text NOT NULL, status text NOT NULL, date text NOT NULL);
CREATE TABLE IF NOT EXISTS lessons (id text PRIMARY KEY, "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE, subject text NOT NULL, "teacherId" text NOT NULL REFERENCES teachers(id), date text NOT NULL, time text NOT NULL);
CREATE TABLE IF NOT EXISTS announcements (id text PRIMARY KEY, title text NOT NULL, body text NOT NULL, date text NOT NULL, audience text NOT NULL);
CREATE TABLE IF NOT EXISTS users (id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, role text NOT NULL CHECK (role IN ('admin','student','parent')), password text NOT NULL);
CREATE TABLE IF NOT EXISTS user_students (user_id text REFERENCES users(id) ON DELETE CASCADE, student_id text REFERENCES students(id) ON DELETE CASCADE, PRIMARY KEY(user_id, student_id));
CREATE TABLE IF NOT EXISTS sessions (token text PRIMARY KEY, user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires timestamptz NOT NULL);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('admin','teacher','student','parent'));
CREATE TABLE IF NOT EXISTS user_teachers (user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, teacher_id text NOT NULL REFERENCES teachers(id) ON DELETE CASCADE);
ALTER TABLE grades ADD COLUMN IF NOT EXISTS "classId" text REFERENCES classes(id);
ALTER TABLE grades ADD COLUMN IF NOT EXISTS "academicYear" text;
ALTER TABLE grades ADD COLUMN IF NOT EXISTS "assessmentType" text;
ALTER TABLE grades ADD COLUMN IF NOT EXISTS "assessmentName" text;
UPDATE grades g SET "classId"=s."classId" FROM students s WHERE g."studentId"=s.id AND g."classId" IS NULL;
UPDATE grades SET "academicYear"=(substring(date,1,4)::int - CASE WHEN substring(date,6,2)::int < 7 THEN 1 ELSE 0 END)::text || '-' || (substring(date,1,4)::int + CASE WHEN substring(date,6,2)::int < 7 THEN 0 ELSE 1 END)::text WHERE "academicYear" IS NULL;
UPDATE grades SET "assessmentType"='Unspecified' WHERE "assessmentType" IS NULL;
UPDATE grades SET "assessmentName"='Unspecified' WHERE "assessmentName" IS NULL;
ALTER TABLE grades ALTER COLUMN "classId" SET NOT NULL;
ALTER TABLE grades ALTER COLUMN "academicYear" SET NOT NULL;
ALTER TABLE grades ALTER COLUMN "assessmentType" SET NOT NULL;
ALTER TABLE grades ALTER COLUMN "assessmentName" SET NOT NULL;
CREATE TABLE IF NOT EXISTS fee_structures (
 id text PRIMARY KEY, "classId" text NOT NULL REFERENCES classes(id),
 "academicYear" text NOT NULL, description text NOT NULL, amount text NOT NULL, date text NOT NULL
);
ALTER TABLE fees ADD COLUMN IF NOT EXISTS "classId" text REFERENCES classes(id);
ALTER TABLE fees ADD COLUMN IF NOT EXISTS "academicYear" text;
ALTER TABLE fees ADD COLUMN IF NOT EXISTS "structureId" text REFERENCES fee_structures(id);
UPDATE fees f SET "classId"=s."classId",
 "academicYear"=(substring(f.date,1,4)::int - CASE WHEN substring(f.date,6,2)::int < 7 THEN 1 ELSE 0 END)::text || '-' ||
 (substring(f.date,1,4)::int + CASE WHEN substring(f.date,6,2)::int < 7 THEN 0 ELSE 1 END)::text
 FROM students s WHERE f."studentId"=s.id AND f."classId" IS NULL;
INSERT INTO fee_structures (id,"classId","academicYear",description,amount,date)
 SELECT DISTINCT 'legacy-'||md5(concat_ws('|',"classId","academicYear",description,amount,date)),
 "classId","academicYear",description,amount,date FROM fees WHERE "structureId" IS NULL
 ON CONFLICT (id) DO NOTHING;
UPDATE fees SET "structureId"='legacy-'||md5(concat_ws('|',"classId","academicYear",description,amount,date)) WHERE "structureId" IS NULL;
ALTER TABLE fees ALTER COLUMN "classId" SET NOT NULL;
ALTER TABLE fees ALTER COLUMN "academicYear" SET NOT NULL;
ALTER TABLE fees ALTER COLUMN "structureId" SET NOT NULL;
CREATE TABLE IF NOT EXISTS fee_categories (id text PRIMARY KEY, name text NOT NULL UNIQUE);
INSERT INTO fee_categories (id,name) VALUES
 ('tuition','Tuition'),('admission','Admission'),('examination','Examination'),('transport','Transport'),
 ('laboratory','Laboratory'),('library','Library'),('sports','Sports'),('other','Other')
 ON CONFLICT (id) DO NOTHING;
ALTER TABLE fee_structures ADD COLUMN IF NOT EXISTS "categoryId" text REFERENCES fee_categories(id);
UPDATE fee_structures SET "categoryId"=CASE
 WHEN lower(description) LIKE '%tuition%' THEN 'tuition'
 WHEN lower(description) LIKE '%admission%' THEN 'admission'
 WHEN lower(description) LIKE '%exam%' THEN 'examination'
 WHEN lower(description) LIKE '%transport%' THEN 'transport'
 WHEN lower(description) LIKE '%laboratory%' OR lower(description) LIKE '%lab %' THEN 'laboratory'
 WHEN lower(description) LIKE '%library%' THEN 'library'
 WHEN lower(description) LIKE '%sport%' THEN 'sports'
 ELSE 'other' END WHERE "categoryId" IS NULL;
ALTER TABLE fee_structures ALTER COLUMN "categoryId" SET DEFAULT 'other';
ALTER TABLE fee_structures ALTER COLUMN "categoryId" SET NOT NULL;
CREATE TABLE IF NOT EXISTS class_subjects (
 id text PRIMARY KEY, "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 name text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS class_subjects_class_name ON class_subjects ("classId",lower(name));
INSERT INTO class_subjects (id,"classId",name)
 SELECT 'subject-'||md5("classId"||'|'||lower(trim(subject))),"classId",min(trim(subject))
 FROM (SELECT "classId",subject FROM lessons UNION ALL SELECT "classId",subject FROM grades) source
 WHERE "classId" IS NOT NULL AND trim(subject)<>''
 GROUP BY "classId",lower(trim(subject))
 ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS api_logs (
 id text PRIMARY KEY,
 api_file text NOT NULL,
 method text NOT NULL,
 path text NOT NULL,
 status_code integer NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('success','failed','error')),
 request_json jsonb,
 response_json jsonb,
 error_details text,
 duration_ms integer NOT NULL DEFAULT 0,
 user_id text,
 user_email text,
 user_role text,
 log_date text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS api_logs_file_date_idx ON api_logs (api_file, log_date, created_at DESC);
CREATE INDEX IF NOT EXISTS api_logs_date_idx ON api_logs (log_date, created_at DESC);
