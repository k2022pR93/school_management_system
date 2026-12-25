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
CREATE TABLE IF NOT EXISTS student_admission_counters (
 year text PRIMARY KEY,
 seq integer NOT NULL DEFAULT 0
);
ALTER TABLE students ADD COLUMN IF NOT EXISTS "admissionNo" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "registrationType" text NOT NULL DEFAULT 'New';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "registrationStatus" text NOT NULL DEFAULT 'Approved';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "academicYear" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "section" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "firstName" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "middleName" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "lastName" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "dateOfBirth" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "gender" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "bloodGroup" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "nationality" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "motherTongue" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "phone" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "aadhaarNo" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "category" text NOT NULL DEFAULT 'General';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "caste" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "religion" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "fatherName" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "fatherPhone" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "fatherOccupation" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "fatherEmail" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "motherName" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "motherPhone" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "motherOccupation" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "motherEmail" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "guardianName" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "guardianRelation" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "guardianPhone" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "currentAddress" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "permanentAddress" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "city" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "state" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "postalCode" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "country" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "previousSchool" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "previousClass" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "previousBoard" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "tcNumber" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "tcDate" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "previousPercentage" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "emergencyContactName" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "emergencyContactRelation" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "emergencyContactPhone" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "allergies" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "medicalConditions" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "medications" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "doctorName" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "doctorPhone" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "regFeeAmount" text NOT NULL DEFAULT '0';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "regFeeStatus" text NOT NULL DEFAULT 'Pending';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "regFeeReceiptNo" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "regFeePaidDate" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "regFeePaymentMode" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "reviewNote" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "reviewedBy" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "reviewedAt" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "transferSchool" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "transferDate" text NOT NULL DEFAULT '';
ALTER TABLE students ADD COLUMN IF NOT EXISTS "transferReason" text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS students_admission_no_unique ON students ("admissionNo") WHERE "admissionNo" <> '';
CREATE TABLE IF NOT EXISTS student_documents (
 id text PRIMARY KEY,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "docType" text NOT NULL,
 label text NOT NULL,
 "fileName" text NOT NULL,
 "storedName" text NOT NULL,
 "mimeType" text NOT NULL,
 "fileSize" integer NOT NULL,
 "uploadedBy" text NOT NULL DEFAULT '',
 "uploadedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS student_docs_student_idx ON student_documents ("studentId");
CREATE TABLE IF NOT EXISTS student_history (
 id text PRIMARY KEY,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 action text NOT NULL,
 details text NOT NULL,
 "previousStatus" text NOT NULL DEFAULT '',
 "newStatus" text NOT NULL DEFAULT '',
 "performedBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS student_history_student_idx ON student_history ("studentId", "createdAt" DESC);
CREATE TABLE IF NOT EXISTS staff_employee_counters (
 year text PRIMARY KEY,
 seq integer NOT NULL DEFAULT 0
);
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "employeeId" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "staffType" text NOT NULL DEFAULT 'Teaching';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "designation" text NOT NULL DEFAULT 'Teacher';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "department" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "employmentType" text NOT NULL DEFAULT 'Full-Time';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "status" text NOT NULL DEFAULT 'Active';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "phone" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "gender" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "dateOfBirth" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "bloodGroup" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "joiningDate" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "qualification" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "experienceYears" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "specialization" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "aadhaarNo" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "panNo" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "address" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "city" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "state" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "postalCode" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "emergencyContactName" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "emergencyContactPhone" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "bankName" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "accountNo" text NOT NULL DEFAULT '';
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS "ifscCode" text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS teachers_employee_id_unique ON teachers ("employeeId") WHERE "employeeId" <> '';
CREATE TABLE IF NOT EXISTS teacher_subjects (
 id text PRIMARY KEY,
 "teacherId" text NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
 subject text NOT NULL,
 "classId" text REFERENCES classes(id) ON DELETE CASCADE,
 "academicYear" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS teacher_subjects_teacher_idx ON teacher_subjects ("teacherId");
CREATE TABLE IF NOT EXISTS teacher_classes (
 id text PRIMARY KEY,
 "teacherId" text NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
 "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 "academicYear" text NOT NULL,
 "isClassTeacher" boolean NOT NULL DEFAULT false,
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 UNIQUE ("teacherId", "classId", "academicYear")
);
CREATE INDEX IF NOT EXISTS teacher_classes_teacher_idx ON teacher_classes ("teacherId", "academicYear");
CREATE TABLE IF NOT EXISTS staff_attendance (
 id text PRIMARY KEY,
 "teacherId" text NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
 date text NOT NULL,
 status text NOT NULL CHECK (status IN ('Present','Absent','Late','Half Day','On Leave')),
 notes text NOT NULL DEFAULT '',
 UNIQUE ("teacherId", date)
);
CREATE INDEX IF NOT EXISTS staff_attendance_date_idx ON staff_attendance (date);
CREATE TABLE IF NOT EXISTS staff_leaves (
 id text PRIMARY KEY,
 "teacherId" text NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
 "leaveType" text NOT NULL CHECK ("leaveType" IN ('Casual','Sick','Earned','Unpaid','Maternity','Other')),
 "startDate" text NOT NULL,
 "endDate" text NOT NULL,
 days integer NOT NULL DEFAULT 1,
 reason text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Approved','Rejected')),
 "reviewNote" text NOT NULL DEFAULT '',
 "reviewedBy" text NOT NULL DEFAULT '',
 "reviewedAt" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS staff_leaves_teacher_idx ON staff_leaves ("teacherId", "createdAt" DESC);
CREATE TABLE IF NOT EXISTS staff_salaries (
 "teacherId" text PRIMARY KEY REFERENCES teachers(id) ON DELETE CASCADE,
 "basicSalary" numeric(12,2) NOT NULL DEFAULT 0,
 hra numeric(12,2) NOT NULL DEFAULT 0,
 allowances numeric(12,2) NOT NULL DEFAULT 0,
 "pfDeduction" numeric(12,2) NOT NULL DEFAULT 0,
 "taxDeduction" numeric(12,2) NOT NULL DEFAULT 0,
 "otherDeduction" numeric(12,2) NOT NULL DEFAULT 0,
 "effectiveFrom" text NOT NULL DEFAULT '',
 "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS staff_payroll (
 id text PRIMARY KEY,
 "teacherId" text NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
 month text NOT NULL,
 "workingDays" integer NOT NULL DEFAULT 26,
 "presentDays" numeric(6,2) NOT NULL DEFAULT 0,
 "paidLeaveDays" numeric(6,2) NOT NULL DEFAULT 0,
 "unpaidLeaveDays" numeric(6,2) NOT NULL DEFAULT 0,
 "basicSalary" numeric(12,2) NOT NULL DEFAULT 0,
 hra numeric(12,2) NOT NULL DEFAULT 0,
 allowances numeric(12,2) NOT NULL DEFAULT 0,
 "grossSalary" numeric(12,2) NOT NULL DEFAULT 0,
 "pfDeduction" numeric(12,2) NOT NULL DEFAULT 0,
 "taxDeduction" numeric(12,2) NOT NULL DEFAULT 0,
 "otherDeduction" numeric(12,2) NOT NULL DEFAULT 0,
 "leaveDeduction" numeric(12,2) NOT NULL DEFAULT 0,
 "totalDeductions" numeric(12,2) NOT NULL DEFAULT 0,
 "netSalary" numeric(12,2) NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Paid')),
 "paymentMode" text NOT NULL DEFAULT '',
 "paidDate" text NOT NULL DEFAULT '',
 "referenceNo" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 UNIQUE ("teacherId", month)
);
CREATE INDEX IF NOT EXISTS staff_payroll_month_idx ON staff_payroll (month);
CREATE TABLE IF NOT EXISTS staff_documents (
 id text PRIMARY KEY,
 "teacherId" text NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
 "docType" text NOT NULL,
 label text NOT NULL,
 "fileName" text NOT NULL,
 "storedName" text NOT NULL,
 "mimeType" text NOT NULL,
 "fileSize" integer NOT NULL,
 "uploadedBy" text NOT NULL DEFAULT '',
 "uploadedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS staff_docs_teacher_idx ON staff_documents ("teacherId");
CREATE TABLE IF NOT EXISTS teacher_evaluations (
 id text PRIMARY KEY,
 "teacherId" text NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
 "academicYear" text NOT NULL,
 period text NOT NULL,
 punctuality integer NOT NULL CHECK (punctuality BETWEEN 1 AND 5),
 "teachingQuality" integer NOT NULL CHECK ("teachingQuality" BETWEEN 1 AND 5),
 "subjectKnowledge" integer NOT NULL CHECK ("subjectKnowledge" BETWEEN 1 AND 5),
 "studentEngagement" integer NOT NULL CHECK ("studentEngagement" BETWEEN 1 AND 5),
 professionalism integer NOT NULL CHECK (professionalism BETWEEN 1 AND 5),
 "overallRating" numeric(4,2) NOT NULL,
 strengths text NOT NULL DEFAULT '',
 improvements text NOT NULL DEFAULT '',
 comments text NOT NULL DEFAULT '',
 "evaluatedBy" text NOT NULL DEFAULT '',
 "evaluatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS teacher_eval_teacher_idx ON teacher_evaluations ("teacherId", "evaluatedAt" DESC);
