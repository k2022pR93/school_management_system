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
CREATE TABLE IF NOT EXISTS academic_years (
 id text PRIMARY KEY,
 name text NOT NULL UNIQUE,
 "startDate" text NOT NULL,
 "endDate" text NOT NULL,
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Upcoming','Closed')),
 "isCurrent" boolean NOT NULL DEFAULT false,
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sections (
 id text PRIMARY KEY,
 "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 name text NOT NULL,
 room text NOT NULL DEFAULT '',
 capacity integer NOT NULL DEFAULT 40,
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Inactive')),
 UNIQUE ("classId", name)
);
CREATE INDEX IF NOT EXISTS sections_class_idx ON sections ("classId");
CREATE TABLE IF NOT EXISTS subjects (
 id text PRIMARY KEY,
 name text NOT NULL,
 code text NOT NULL DEFAULT '',
 type text NOT NULL DEFAULT 'Core' CHECK (type IN ('Core','Elective','Lab','Activity')),
 description text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Inactive'))
);
CREATE UNIQUE INDEX IF NOT EXISTS subjects_name_lower_idx ON subjects (lower(name));
CREATE TABLE IF NOT EXISTS student_enrollments (
 id text PRIMARY KEY,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "academicYear" text NOT NULL,
 "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 section text NOT NULL DEFAULT '',
 "rollNo" text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Promoted','Transferred','Completed')),
 "enrolledDate" text NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 UNIQUE ("studentId", "academicYear")
);
CREATE INDEX IF NOT EXISTS student_enroll_year_class_idx ON student_enrollments ("academicYear", "classId");
CREATE TABLE IF NOT EXISTS syllabi (
 id text PRIMARY KEY,
 "academicYear" text NOT NULL,
 "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 subject text NOT NULL,
 "unitTitle" text NOT NULL,
 description text NOT NULL DEFAULT '',
 "estimatedPeriods" integer NOT NULL DEFAULT 1,
 "completedPeriods" integer NOT NULL DEFAULT 0,
 "targetDate" text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Planned' CHECK (status IN ('Planned','In Progress','Completed')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS syllabi_class_year_idx ON syllabi ("classId", "academicYear");
CREATE TABLE IF NOT EXISTS lesson_plans (
 id text PRIMARY KEY,
 "academicYear" text NOT NULL,
 "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 subject text NOT NULL,
 "teacherId" text REFERENCES teachers(id) ON DELETE SET NULL,
 "syllabusId" text REFERENCES syllabi(id) ON DELETE SET NULL,
 title text NOT NULL,
 objectives text NOT NULL DEFAULT '',
 "plannedDate" text NOT NULL,
 "durationMinutes" integer NOT NULL DEFAULT 45,
 status text NOT NULL DEFAULT 'Planned' CHECK (status IN ('Planned','Delivered','Postponed')),
 notes text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lesson_plans_date_idx ON lesson_plans ("plannedDate", "classId");
CREATE TABLE IF NOT EXISTS academic_events (
 id text PRIMARY KEY,
 "academicYear" text NOT NULL,
 title text NOT NULL,
 "eventType" text NOT NULL DEFAULT 'Event' CHECK ("eventType" IN ('Exam','Event','Meeting','Deadline','Activity','Other')),
 "startDate" text NOT NULL,
 "endDate" text NOT NULL,
 description text NOT NULL DEFAULT '',
 audience text NOT NULL DEFAULT 'Everyone' CHECK (audience IN ('Everyone','Teachers','Students','Parents')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS academic_events_date_idx ON academic_events ("startDate");
CREATE TABLE IF NOT EXISTS school_holidays (
 id text PRIMARY KEY,
 "academicYear" text NOT NULL,
 name text NOT NULL,
 "startDate" text NOT NULL,
 "endDate" text NOT NULL,
 "holidayType" text NOT NULL DEFAULT 'Festival' CHECK ("holidayType" IN ('National','Festival','Vacation','Emergency','Other')),
 description text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS school_holidays_date_idx ON school_holidays ("startDate");
CREATE TABLE IF NOT EXISTS bell_periods (
 id text PRIMARY KEY,
 name text NOT NULL,
 "startTime" text NOT NULL,
 "endTime" text NOT NULL,
 "periodOrder" integer NOT NULL DEFAULT 1,
 "isBreak" boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS substitute_assignments (
 id text PRIMARY KEY,
 date text NOT NULL,
 "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 subject text NOT NULL,
 "periodTime" text NOT NULL,
 "originalTeacherId" text REFERENCES teachers(id) ON DELETE SET NULL,
 "substituteTeacherId" text NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
 "lessonId" text REFERENCES lessons(id) ON DELETE SET NULL,
 reason text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Assigned' CHECK (status IN ('Assigned','Completed','Cancelled')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS substitute_date_idx ON substitute_assignments (date);
CREATE TABLE IF NOT EXISTS fee_receipt_counters (
 year text PRIMARY KEY,
 seq integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS fee_fines (
 id text PRIMARY KEY,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "feeId" text REFERENCES fees(id) ON DELETE SET NULL,
 "academicYear" text NOT NULL,
 reason text NOT NULL,
 amount numeric(12,2) NOT NULL DEFAULT 0,
 "appliedDate" text NOT NULL,
 status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Paid','Waived')),
 "paidDate" text NOT NULL DEFAULT '',
 "paymentMode" text NOT NULL DEFAULT '',
 "receiptNo" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fee_fines_student_idx ON fee_fines ("studentId", status);
CREATE TABLE IF NOT EXISTS fee_discounts (
 id text PRIMARY KEY,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "academicYear" text NOT NULL,
 title text NOT NULL,
 "discountType" text NOT NULL CHECK ("discountType" IN ('Percentage','Fixed')),
 value numeric(12,2) NOT NULL DEFAULT 0,
 reason text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Revoked')),
 "approvedBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fee_discounts_student_idx ON fee_discounts ("studentId", "academicYear");
CREATE TABLE IF NOT EXISTS fee_installments (
 id text PRIMARY KEY,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "academicYear" text NOT NULL,
 "structureId" text REFERENCES fee_structures(id) ON DELETE SET NULL,
 title text NOT NULL,
 "installmentNo" integer NOT NULL DEFAULT 1,
 amount numeric(12,2) NOT NULL DEFAULT 0,
 "dueDate" text NOT NULL,
 status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Paid')),
 "paidDate" text NOT NULL DEFAULT '',
 "paymentMode" text NOT NULL DEFAULT '',
 "receiptNo" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fee_installments_due_idx ON fee_installments ("dueDate", status);
CREATE TABLE IF NOT EXISTS fee_payments (
 id text PRIMARY KEY,
 "receiptNo" text NOT NULL UNIQUE,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "feeId" text REFERENCES fees(id) ON DELETE SET NULL,
 "installmentId" text REFERENCES fee_installments(id) ON DELETE SET NULL,
 "fineId" text REFERENCES fee_fines(id) ON DELETE SET NULL,
 "academicYear" text NOT NULL,
 description text NOT NULL,
 amount numeric(12,2) NOT NULL DEFAULT 0,
 "discountAmount" numeric(12,2) NOT NULL DEFAULT 0,
 "fineAmount" numeric(12,2) NOT NULL DEFAULT 0,
 "netAmount" numeric(12,2) NOT NULL DEFAULT 0,
 "paymentMode" text NOT NULL CHECK ("paymentMode" IN ('Cash','Online','Cheque','UPI','Card')),
 "referenceNo" text NOT NULL DEFAULT '',
 "chequeNo" text NOT NULL DEFAULT '',
 "bankName" text NOT NULL DEFAULT '',
 "paidDate" text NOT NULL,
 "receivedBy" text NOT NULL DEFAULT '',
 notes text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Completed' CHECK (status IN ('Completed','Refunded')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fee_payments_date_idx ON fee_payments ("paidDate" DESC);
CREATE INDEX IF NOT EXISTS fee_payments_student_idx ON fee_payments ("studentId");
CREATE TABLE IF NOT EXISTS fee_refunds (
 id text PRIMARY KEY,
 "paymentId" text NOT NULL REFERENCES fee_payments(id) ON DELETE CASCADE,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "receiptNo" text NOT NULL,
 amount numeric(12,2) NOT NULL DEFAULT 0,
 "refundDate" text NOT NULL,
 "refundMode" text NOT NULL CHECK ("refundMode" IN ('Cash','Online','Cheque','UPI','Card')),
 "referenceNo" text NOT NULL DEFAULT '',
 reason text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Processed','Rejected')),
 "processedBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fee_refunds_date_idx ON fee_refunds ("refundDate" DESC);
CREATE TABLE IF NOT EXISTS attendance_settings (
 id text PRIMARY KEY,
 "lowAttendanceThreshold" numeric(5,2) NOT NULL DEFAULT 75,
 "lateCutoffTime" text NOT NULL DEFAULT '09:15',
 "halfDayWeight" numeric(4,2) NOT NULL DEFAULT 0.5,
 "lateCountsPresent" boolean NOT NULL DEFAULT true,
 "updatedAt" timestamptz NOT NULL DEFAULT now()
);
INSERT INTO attendance_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS attendance_corrections (
 id text PRIMARY KEY,
 "targetType" text NOT NULL CHECK ("targetType" IN ('student','staff')),
 "personId" text NOT NULL,
 date text NOT NULL,
 "originalStatus" text NOT NULL DEFAULT '',
 "requestedStatus" text NOT NULL,
 reason text NOT NULL,
 status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Approved','Rejected')),
 "requestedBy" text NOT NULL DEFAULT '',
 "reviewedBy" text NOT NULL DEFAULT '',
 "reviewNote" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 "reviewedAt" text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS att_corr_status_idx ON attendance_corrections (status, "createdAt" DESC);
CREATE TABLE IF NOT EXISTS sms_notifications (
 id text PRIMARY KEY,
 "studentId" text REFERENCES students(id) ON DELETE SET NULL,
 "recipientName" text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',
 category text NOT NULL CHECK (category IN ('Low Attendance','Absent Alert','General')),
 message text NOT NULL,
 provider text NOT NULL DEFAULT 'Simulated (Log)',
 status text NOT NULL DEFAULT 'Sent' CHECK (status IN ('Sent','Queued','Failed')),
 "sentBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sms_notif_created_idx ON sms_notifications ("createdAt" DESC);
CREATE TABLE IF NOT EXISTS biometric_devices (
 id text PRIMARY KEY,
 name text NOT NULL,
 "deviceCode" text NOT NULL UNIQUE,
 location text NOT NULL DEFAULT '',
 "targetType" text NOT NULL DEFAULT 'both' CHECK ("targetType" IN ('student','staff','both')),
 "apiKeyHash" text NOT NULL,
 "apiKeyPreview" text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Inactive')),
 "lastSyncAt" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS biometric_logs (
 id text PRIMARY KEY,
 "deviceId" text REFERENCES biometric_devices(id) ON DELETE SET NULL,
 "deviceCode" text NOT NULL DEFAULT '',
 "personCode" text NOT NULL,
 "userType" text NOT NULL DEFAULT 'unknown' CHECK ("userType" IN ('student','staff','unknown')),
 "personId" text,
 direction text NOT NULL DEFAULT 'IN' CHECK (direction IN ('IN','OUT')),
 "punchedAt" text NOT NULL,
 "attendanceDate" text NOT NULL,
 "markedStatus" text NOT NULL DEFAULT '',
 "matchStatus" text NOT NULL CHECK ("matchStatus" IN ('Processed','Unmatched')),
 note text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS bio_logs_date_idx ON biometric_logs ("attendanceDate" DESC, "createdAt" DESC);
CREATE TABLE IF NOT EXISTS qr_sessions (
 id text PRIMARY KEY,
 token text NOT NULL UNIQUE,
 "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 date text NOT NULL,
 "expiresAt" text NOT NULL,
 "createdBy" text NOT NULL DEFAULT '',
 active boolean NOT NULL DEFAULT true,
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS qr_attendance_logs (
 id text PRIMARY KEY,
 "sessionId" text REFERENCES qr_sessions(id) ON DELETE SET NULL,
 "userType" text NOT NULL CHECK ("userType" IN ('student','staff')),
 "personId" text NOT NULL,
 code text NOT NULL,
 "attendanceDate" text NOT NULL,
 "markedStatus" text NOT NULL,
 "scannedBy" text NOT NULL DEFAULT '',
 source text NOT NULL DEFAULT 'QR Scanner',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS qr_logs_date_idx ON qr_attendance_logs ("attendanceDate" DESC, "createdAt" DESC);
CREATE TABLE IF NOT EXISTS grade_scales (
 id text PRIMARY KEY,
 label text NOT NULL UNIQUE,
 "minPercent" numeric(6,2) NOT NULL,
 "maxPercent" numeric(6,2) NOT NULL,
 "gradePoint" numeric(5,2) NOT NULL DEFAULT 0,
 "isPass" boolean NOT NULL DEFAULT true,
 remarks text NOT NULL DEFAULT '',
 "sortOrder" integer NOT NULL DEFAULT 1
);
INSERT INTO grade_scales (id, label, "minPercent", "maxPercent", "gradePoint", "isPass", remarks, "sortOrder") VALUES
 ('gs-ap','A+',90,100,10,true,'Outstanding',1),
 ('gs-a','A',80,89.99,9,true,'Excellent',2),
 ('gs-bp','B+',70,79.99,8,true,'Very Good',3),
 ('gs-b','B',60,69.99,7,true,'Good',4),
 ('gs-c','C',50,59.99,6,true,'Satisfactory',5),
 ('gs-d','D',40,49.99,5,true,'Pass',6),
 ('gs-f','F',0,39.99,0,false,'Needs Improvement',7)
 ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS exams (
 id text PRIMARY KEY,
 name text NOT NULL,
 "examType" text NOT NULL CHECK ("examType" IN ('Unit Test','Mid-Term','Final','Semester','Practical','Internal Assessment')),
 "academicYear" text NOT NULL,
 "classId" text REFERENCES classes(id) ON DELETE SET NULL,
 "startDate" text NOT NULL DEFAULT '',
 "endDate" text NOT NULL DEFAULT '',
 "passPercentage" numeric(5,2) NOT NULL DEFAULT 40,
 status text NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Draft','Scheduled','Ongoing','Completed','Published')),
 notes text NOT NULL DEFAULT '',
 "createdBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS exams_year_idx ON exams ("academicYear", "createdAt" DESC);
CREATE TABLE IF NOT EXISTS exam_schedules (
 id text PRIMARY KEY,
 "examId" text NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
 "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 subject text NOT NULL,
 "examDate" text NOT NULL,
 "startTime" text NOT NULL DEFAULT '09:00',
 "endTime" text NOT NULL DEFAULT '12:00',
 room text NOT NULL DEFAULT '',
 "theoryMax" numeric(6,2) NOT NULL DEFAULT 70,
 "practicalMax" numeric(6,2) NOT NULL DEFAULT 20,
 "internalMax" numeric(6,2) NOT NULL DEFAULT 10,
 "passMarks" numeric(6,2) NOT NULL DEFAULT 40,
 "invigilatorId" text REFERENCES teachers(id) ON DELETE SET NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 UNIQUE ("examId", "classId", subject)
);
CREATE INDEX IF NOT EXISTS exam_sched_exam_idx ON exam_schedules ("examId", "examDate");
CREATE TABLE IF NOT EXISTS exam_marks (
 id text PRIMARY KEY,
 "examId" text NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
 "scheduleId" text REFERENCES exam_schedules(id) ON DELETE SET NULL,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 subject text NOT NULL,
 "theoryMarks" numeric(6,2) NOT NULL DEFAULT 0,
 "theoryMax" numeric(6,2) NOT NULL DEFAULT 70,
 "practicalMarks" numeric(6,2) NOT NULL DEFAULT 0,
 "practicalMax" numeric(6,2) NOT NULL DEFAULT 20,
 "internalMarks" numeric(6,2) NOT NULL DEFAULT 0,
 "internalMax" numeric(6,2) NOT NULL DEFAULT 10,
 "totalObtained" numeric(6,2) NOT NULL DEFAULT 0,
 "totalMax" numeric(6,2) NOT NULL DEFAULT 0,
 "passMarks" numeric(6,2) NOT NULL DEFAULT 40,
 percentage numeric(6,2) NOT NULL DEFAULT 0,
 grade text NOT NULL DEFAULT '',
 "gradePoint" numeric(5,2) NOT NULL DEFAULT 0,
 passed boolean NOT NULL DEFAULT false,
 "isAbsent" boolean NOT NULL DEFAULT false,
 remarks text NOT NULL DEFAULT '',
 "enteredBy" text NOT NULL DEFAULT '',
 "updatedAt" timestamptz NOT NULL DEFAULT now(),
 UNIQUE ("examId", "studentId", subject)
);
CREATE INDEX IF NOT EXISTS exam_marks_exam_class_idx ON exam_marks ("examId", "classId");
CREATE TABLE IF NOT EXISTS result_notifications (
 id text PRIMARY KEY,
 "examId" text NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "recipientName" text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',
 message text NOT NULL,
 provider text NOT NULL DEFAULT 'Simulated (Log)',
 status text NOT NULL DEFAULT 'Sent' CHECK (status IN ('Sent','Queued','Failed')),
 "sentBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS result_notif_exam_idx ON result_notifications ("examId", "createdAt" DESC);
CREATE TABLE IF NOT EXISTS homework (
 id text PRIMARY KEY,
 title text NOT NULL,
 description text NOT NULL DEFAULT '',
 "homeworkType" text NOT NULL DEFAULT 'Homework' CHECK ("homeworkType" IN ('Homework','Assignment','Project','Worksheet')),
 "classId" text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
 subject text NOT NULL,
 "teacherId" text REFERENCES teachers(id) ON DELETE SET NULL,
 "assignedDate" text NOT NULL,
 "dueDate" text NOT NULL,
 "maxMarks" numeric(6,2) NOT NULL DEFAULT 10,
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Closed','Draft')),
 "createdBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS homework_class_idx ON homework ("classId", "dueDate" DESC);
CREATE TABLE IF NOT EXISTS homework_attachments (
 id text PRIMARY KEY,
 "homeworkId" text NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
 "fileName" text NOT NULL,
 "storedName" text NOT NULL,
 "mimeType" text NOT NULL,
 "fileSize" integer NOT NULL DEFAULT 0,
 "uploadedBy" text NOT NULL DEFAULT '',
 "uploadedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hw_att_hw_idx ON homework_attachments ("homeworkId");
CREATE TABLE IF NOT EXISTS homework_submissions (
 id text PRIMARY KEY,
 "homeworkId" text NOT NULL REFERENCES homework(id) ON DELETE CASCADE,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "submissionText" text NOT NULL DEFAULT '',
 "fileName" text NOT NULL DEFAULT '',
 "storedName" text NOT NULL DEFAULT '',
 "mimeType" text NOT NULL DEFAULT '',
 "fileSize" integer NOT NULL DEFAULT 0,
 "submittedAt" text NOT NULL,
 status text NOT NULL DEFAULT 'Submitted' CHECK (status IN ('Submitted','Late','Evaluated','Resubmit')),
 "marksObtained" numeric(6,2),
 feedback text NOT NULL DEFAULT '',
 "evaluatedBy" text NOT NULL DEFAULT '',
 "evaluatedAt" text NOT NULL DEFAULT '',
 UNIQUE ("homeworkId", "studentId")
);
CREATE INDEX IF NOT EXISTS hw_sub_hw_idx ON homework_submissions ("homeworkId", status);
CREATE TABLE IF NOT EXISTS homework_notifications (
 id text PRIMARY KEY,
 "homeworkId" text REFERENCES homework(id) ON DELETE SET NULL,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "recipientName" text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',
 message text NOT NULL,
 provider text NOT NULL DEFAULT 'Simulated (Log)',
 status text NOT NULL DEFAULT 'Sent' CHECK (status IN ('Sent','Queued','Failed')),
 "sentBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hw_notif_created_idx ON homework_notifications ("createdAt" DESC);
CREATE TABLE IF NOT EXISTS library_settings (
 id text PRIMARY KEY,
 "finePerDay" numeric(8,2) NOT NULL DEFAULT 5,
 "studentLoanDays" integer NOT NULL DEFAULT 14,
 "teacherLoanDays" integer NOT NULL DEFAULT 30,
 "studentMaxBooks" integer NOT NULL DEFAULT 3,
 "teacherMaxBooks" integer NOT NULL DEFAULT 5
);
INSERT INTO library_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS library_card_counters (
 key text PRIMARY KEY,
 seq integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS library_categories (
 id text PRIMARY KEY,
 name text NOT NULL UNIQUE,
 description text NOT NULL DEFAULT ''
);
INSERT INTO library_categories (id, name, description) VALUES
 ('cat-fiction','Fiction','Novels, short stories, and literary fiction'),
 ('cat-science','Science','Physics, chemistry, biology, and lab guides'),
 ('cat-math','Mathematics','Textbooks, problem sets, and olympiad prep'),
 ('cat-history','History','World history, civics, and biographies'),
 ('cat-cs','Computer Science','Programming, algorithms, and IT references'),
 ('cat-ref','Reference','Dictionaries, encyclopedias, and atlases')
 ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS library_books (
 id text PRIMARY KEY,
 title text NOT NULL,
 author text NOT NULL,
 isbn text NOT NULL DEFAULT '',
 publisher text NOT NULL DEFAULT '',
 edition text NOT NULL DEFAULT '',
 "categoryId" text REFERENCES library_categories(id) ON DELETE SET NULL,
 "shelfLocation" text NOT NULL DEFAULT '',
 "totalCopies" integer NOT NULL DEFAULT 1,
 "availableCopies" integer NOT NULL DEFAULT 1,
 price numeric(10,2) NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Archived')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS library_books_isbn_unique ON library_books (isbn) WHERE isbn <> '';
CREATE INDEX IF NOT EXISTS library_books_cat_idx ON library_books ("categoryId");
CREATE TABLE IF NOT EXISTS library_cards (
 id text PRIMARY KEY,
 "cardNo" text NOT NULL UNIQUE,
 "memberType" text NOT NULL CHECK ("memberType" IN ('student','teacher')),
 "memberId" text NOT NULL,
 "maxBooks" integer NOT NULL DEFAULT 3,
 "issuedDate" text NOT NULL,
 "expiryDate" text NOT NULL,
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Suspended','Expired')),
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 UNIQUE ("memberType", "memberId")
);
CREATE TABLE IF NOT EXISTS library_issues (
 id text PRIMARY KEY,
 "bookId" text NOT NULL REFERENCES library_books(id) ON DELETE CASCADE,
 "cardId" text REFERENCES library_cards(id) ON DELETE SET NULL,
 "memberType" text NOT NULL CHECK ("memberType" IN ('student','teacher')),
 "memberId" text NOT NULL,
 "issueDate" text NOT NULL,
 "dueDate" text NOT NULL,
 "returnDate" text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Issued' CHECK (status IN ('Issued','Returned','Lost','Damaged')),
 "fineAmount" numeric(10,2) NOT NULL DEFAULT 0,
 "finePaid" boolean NOT NULL DEFAULT false,
 "damageCharge" numeric(10,2) NOT NULL DEFAULT 0,
 notes text NOT NULL DEFAULT '',
 "issuedBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS library_issues_status_idx ON library_issues (status, "dueDate");
CREATE INDEX IF NOT EXISTS library_issues_member_idx ON library_issues ("memberType", "memberId");
CREATE TABLE IF NOT EXISTS transport_drivers (
 id text PRIMARY KEY,
 name text NOT NULL,
 phone text NOT NULL,
 "licenseNo" text NOT NULL UNIQUE,
 "licenseExpiry" text NOT NULL DEFAULT '',
 "emergencyContact" text NOT NULL DEFAULT '',
 address text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','On Leave','Inactive')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS transport_vehicles (
 id text PRIMARY KEY,
 "vehicleNo" text NOT NULL UNIQUE,
 "vehicleType" text NOT NULL DEFAULT 'Bus' CHECK ("vehicleType" IN ('Bus','Mini Bus','Van','Cab')),
 model text NOT NULL DEFAULT '',
 year text NOT NULL DEFAULT '',
 capacity integer NOT NULL DEFAULT 30,
 "gpsDeviceId" text NOT NULL DEFAULT '',
 "gpsKeyHash" text NOT NULL DEFAULT '',
 "gpsKeyPreview" text NOT NULL DEFAULT '',
 "assignedDriverId" text REFERENCES transport_drivers(id) ON DELETE SET NULL,
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Maintenance','Inactive')),
 "lastLat" numeric(10,6),
 "lastLng" numeric(10,6),
 "lastSpeed" numeric(7,2),
 "lastGpsAt" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS transport_routes (
 id text PRIMARY KEY,
 "routeName" text NOT NULL,
 "routeCode" text NOT NULL UNIQUE,
 "vehicleId" text REFERENCES transport_vehicles(id) ON DELETE SET NULL,
 "driverId" text REFERENCES transport_drivers(id) ON DELETE SET NULL,
 "startPoint" text NOT NULL DEFAULT '',
 "endPoint" text NOT NULL DEFAULT '',
 "morningTime" text NOT NULL DEFAULT '07:30',
 "afternoonTime" text NOT NULL DEFAULT '14:30',
 "monthlyFee" numeric(10,2) NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Inactive')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS transport_stops (
 id text PRIMARY KEY,
 "routeId" text NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
 "stopName" text NOT NULL,
 "pickupTime" text NOT NULL DEFAULT '07:45',
 "dropTime" text NOT NULL DEFAULT '14:45',
 landmark text NOT NULL DEFAULT '',
 "stopOrder" integer NOT NULL DEFAULT 1,
 "monthlyFee" numeric(10,2)
);
CREATE INDEX IF NOT EXISTS transport_stops_route_idx ON transport_stops ("routeId", "stopOrder");
CREATE TABLE IF NOT EXISTS transport_assignments (
 id text PRIMARY KEY,
 "studentId" text NOT NULL UNIQUE REFERENCES students(id) ON DELETE CASCADE,
 "routeId" text NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
 "stopId" text REFERENCES transport_stops(id) ON DELETE SET NULL,
 "monthlyFee" numeric(10,2) NOT NULL DEFAULT 0,
 "startDate" text NOT NULL,
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Paused','Cancelled')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS transport_fee_ledger (
 id text PRIMARY KEY,
 "assignmentId" text REFERENCES transport_assignments(id) ON DELETE SET NULL,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "routeName" text NOT NULL DEFAULT '',
 month text NOT NULL,
 amount numeric(10,2) NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Paid')),
 "paidDate" text NOT NULL DEFAULT '',
 "paymentMode" text NOT NULL DEFAULT '',
 "receiptRef" text NOT NULL DEFAULT '',
 UNIQUE ("studentId", month)
);
CREATE TABLE IF NOT EXISTS transport_documents (
 id text PRIMARY KEY,
 "vehicleId" text NOT NULL REFERENCES transport_vehicles(id) ON DELETE CASCADE,
 "docType" text NOT NULL,
 "docNumber" text NOT NULL DEFAULT '',
 "issueDate" text NOT NULL DEFAULT '',
 "expiryDate" text NOT NULL DEFAULT '',
 "fileName" text NOT NULL DEFAULT '',
 "storedName" text NOT NULL DEFAULT '',
 "mimeType" text NOT NULL DEFAULT '',
 "fileSize" integer NOT NULL DEFAULT 0,
 notes text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS transport_maintenance (
 id text PRIMARY KEY,
 "vehicleId" text NOT NULL REFERENCES transport_vehicles(id) ON DELETE CASCADE,
 "serviceDate" text NOT NULL,
 "maintenanceType" text NOT NULL,
 description text NOT NULL,
 vendor text NOT NULL DEFAULT '',
 cost numeric(10,2) NOT NULL DEFAULT 0,
 "odometerKm" integer NOT NULL DEFAULT 0,
 "nextServiceDate" text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Completed' CHECK (status IN ('Scheduled','Completed')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS transport_gps_logs (
 id text PRIMARY KEY,
 "vehicleId" text NOT NULL REFERENCES transport_vehicles(id) ON DELETE CASCADE,
 latitude numeric(10,6) NOT NULL,
 longitude numeric(10,6) NOT NULL,
 "speedKmh" numeric(7,2) NOT NULL DEFAULT 0,
 "statusNote" text NOT NULL DEFAULT '',
 "recordedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transport_gps_vehicle_idx ON transport_gps_logs ("vehicleId", "recordedAt" DESC);
CREATE TABLE IF NOT EXISTS transport_notifications (
 id text PRIMARY KEY,
 "routeId" text REFERENCES transport_routes(id) ON DELETE SET NULL,
 "studentId" text REFERENCES students(id) ON DELETE SET NULL,
 "recipientName" text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',
 category text NOT NULL,
 message text NOT NULL,
 provider text NOT NULL DEFAULT 'Simulated (Log)',
 status text NOT NULL DEFAULT 'Sent' CHECK (status IN ('Sent','Queued','Failed')),
 "sentBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transport_notif_created_idx ON transport_notifications ("createdAt" DESC);
CREATE TABLE IF NOT EXISTS student_leaves (
 id text PRIMARY KEY,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "leaveType" text NOT NULL DEFAULT 'Sick Leave',
 "startDate" text NOT NULL,
 "endDate" text NOT NULL,
 days integer NOT NULL DEFAULT 1,
 reason text NOT NULL,
 status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Approved','Rejected')),
 "appliedBy" text NOT NULL DEFAULT '',
 "reviewedBy" text NOT NULL DEFAULT '',
 "reviewNote" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now(),
 "reviewedAt" text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS student_leaves_student_idx ON student_leaves ("studentId", "createdAt" DESC);
CREATE TABLE IF NOT EXISTS parent_messages (
 id text PRIMARY KEY,
 "studentId" text NOT NULL REFERENCES students(id) ON DELETE CASCADE,
 "teacherId" text NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
 "senderRole" text NOT NULL CHECK ("senderRole" IN ('parent','student','teacher','admin')),
 "senderId" text NOT NULL,
 "senderName" text NOT NULL,
 subject text NOT NULL,
 body text NOT NULL,
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS parent_msg_thread_idx ON parent_messages ("studentId", "teacherId", "createdAt" DESC);
CREATE TABLE IF NOT EXISTS study_materials (
 id text PRIMARY KEY,
 title text NOT NULL,
 description text NOT NULL DEFAULT '',
 "classId" text REFERENCES classes(id) ON DELETE CASCADE,
 subject text NOT NULL,
 "materialType" text NOT NULL DEFAULT 'Notes' CHECK ("materialType" IN ('Notes','Worksheet','Syllabus','Reference','Video Link','Question Bank','Other')),
 "externalUrl" text NOT NULL DEFAULT '',
 "fileName" text NOT NULL DEFAULT '',
 "storedName" text NOT NULL DEFAULT '',
 "mimeType" text NOT NULL DEFAULT '',
 "fileSize" integer NOT NULL DEFAULT 0,
 "uploadedBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS study_mat_class_idx ON study_materials ("classId", "createdAt" DESC);
CREATE TABLE IF NOT EXISTS communication_logs (
 id text PRIMARY KEY,
 channel text NOT NULL CHECK (channel IN ('SMS','Email','WhatsApp','Push')),
 category text NOT NULL DEFAULT 'General' CHECK (category IN ('General','Birthday','Fee Reminder','Attendance','Examination','Holiday','Homework','Notice','Bulk Campaign')),
 audience text NOT NULL DEFAULT 'Individual',
 "recipientType" text NOT NULL DEFAULT 'parent' CHECK ("recipientType" IN ('student','parent','teacher','group')),
 "recipientId" text,
 "recipientName" text NOT NULL DEFAULT '',
 destination text NOT NULL DEFAULT '',
 subject text NOT NULL DEFAULT '',
 message text NOT NULL,
 provider text NOT NULL DEFAULT 'Simulated (Log)',
 status text NOT NULL DEFAULT 'Sent' CHECK (status IN ('Sent','Queued','Failed')),
 "sentBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS comm_logs_created_idx ON communication_logs ("createdAt" DESC);
CREATE TABLE IF NOT EXISTS admission_enquiries (
 id text PRIMARY KEY,
 "enquiryNo" text NOT NULL UNIQUE,
 "academicYear" text NOT NULL,
 "studentName" text NOT NULL,
 "dateOfBirth" text NOT NULL DEFAULT '',
 gender text NOT NULL DEFAULT '',
 "classId" text REFERENCES classes(id) ON DELETE SET NULL,
 "previousSchool" text NOT NULL DEFAULT '',
 "parentName" text NOT NULL,
 "parentPhone" text NOT NULL,
 "parentEmail" text NOT NULL DEFAULT '',
 address text NOT NULL DEFAULT '',
 source text NOT NULL DEFAULT 'Walk-in' CHECK (source IN ('Website','Walk-in','Referral','Social Media','Newspaper','Phone','Other')),
 priority text NOT NULL DEFAULT 'Medium' CHECK (priority IN ('High','Medium','Low')),
 status text NOT NULL DEFAULT 'New' CHECK (status IN ('New','Contacted','Campus Visit','Applied','Waitlisted','Approved','Rejected','Converted')),
 "waitlistNo" integer,
 "docStatus" text NOT NULL DEFAULT 'Pending' CHECK ("docStatus" IN ('Pending','Verified','Incomplete')),
 "docChecklist" text NOT NULL DEFAULT '[]',
 "admissionFeeAmount" numeric(10,2) NOT NULL DEFAULT 0,
 "admissionFeeStatus" text NOT NULL DEFAULT 'Pending' CHECK ("admissionFeeStatus" IN ('Pending','Paid','Waived')),
 "admissionFeeMode" text NOT NULL DEFAULT '',
 "admissionFeeReceipt" text NOT NULL DEFAULT '',
 "admissionFeePaidDate" text NOT NULL DEFAULT '',
 "convertedStudentId" text REFERENCES students(id) ON DELETE SET NULL,
 notes text NOT NULL DEFAULT '',
 "assignedTo" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS adm_enq_status_idx ON admission_enquiries (status, "createdAt" DESC);
CREATE TABLE IF NOT EXISTS admission_followups (
 id text PRIMARY KEY,
 "enquiryId" text NOT NULL REFERENCES admission_enquiries(id) ON DELETE CASCADE,
 "followUpDate" text NOT NULL,
 method text NOT NULL DEFAULT 'Call' CHECK (method IN ('Call','Email','WhatsApp','Campus Visit','Other')),
 outcome text NOT NULL DEFAULT '',
 notes text NOT NULL,
 "nextFollowUpDate" text NOT NULL DEFAULT '',
 "createdBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS adm_fu_enq_idx ON admission_followups ("enquiryId", "createdAt" DESC);
CREATE TABLE IF NOT EXISTS inventory_suppliers (
 id text PRIMARY KEY,
 name text NOT NULL,
 "contactPerson" text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',
 email text NOT NULL DEFAULT '',
 category text NOT NULL DEFAULT 'General',
 "gstNo" text NOT NULL DEFAULT '',
 address text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Inactive')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS inventory_items (
 id text PRIMARY KEY,
 sku text NOT NULL DEFAULT '',
 name text NOT NULL,
 category text NOT NULL CHECK (category IN ('Stationery','Uniform','Sports Equipment','Furniture','Computer & Hardware','Other')),
 unit text NOT NULL DEFAULT 'pcs',
 quantity integer NOT NULL DEFAULT 0,
 "reorderLevel" integer NOT NULL DEFAULT 5,
 "unitPrice" numeric(10,2) NOT NULL DEFAULT 0,
 location text NOT NULL DEFAULT '',
 "supplierId" text REFERENCES inventory_suppliers(id) ON DELETE SET NULL,
 specs text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Damaged','Retired')),
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inv_items_cat_idx ON inventory_items (category);
CREATE TABLE IF NOT EXISTS inventory_transactions (
 id text PRIMARY KEY,
 "itemId" text NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
 "txType" text NOT NULL CHECK ("txType" IN ('IN','OUT','ADJUST','DAMAGED')),
 quantity integer NOT NULL,
 "referenceNo" text NOT NULL DEFAULT '',
 reason text NOT NULL DEFAULT '',
 "txDate" text NOT NULL,
 "createdBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS inv_tx_item_idx ON inventory_transactions ("itemId", "createdAt" DESC);
CREATE TABLE IF NOT EXISTS school_settings (
 id text PRIMARY KEY,
 "schoolName" text NOT NULL DEFAULT 'Oakridge Academy',
 tagline text NOT NULL DEFAULT 'Every school day, connected.',
 email text NOT NULL DEFAULT 'admin@campusly.edu',
 phone text NOT NULL DEFAULT '',
 website text NOT NULL DEFAULT '',
 address text NOT NULL DEFAULT '',
 currency text NOT NULL DEFAULT 'INR',
 timezone text NOT NULL DEFAULT 'Asia/Kolkata',
 "currentAcademicYear" text NOT NULL DEFAULT '2026-2027',
 "dateFormat" text NOT NULL DEFAULT 'YYYY-MM-DD',
 "maintenanceMode" boolean NOT NULL DEFAULT false,
 "updatedAt" timestamptz NOT NULL DEFAULT now()
);
INSERT INTO school_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS role_permissions (
 id text PRIMARY KEY,
 role text NOT NULL CHECK (role IN ('admin','teacher','student','parent')),
 module text NOT NULL,
 "canView" boolean NOT NULL DEFAULT false,
 "canCreate" boolean NOT NULL DEFAULT false,
 "canEdit" boolean NOT NULL DEFAULT false,
 "canDelete" boolean NOT NULL DEFAULT false,
 UNIQUE (role, module)
);
CREATE TABLE IF NOT EXISTS login_history (
 id text PRIMARY KEY,
 "userId" text,
 email text NOT NULL,
 role text NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('Success','Failed')),
 "ipAddress" text NOT NULL DEFAULT '',
 "userAgent" text NOT NULL DEFAULT '',
 reason text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS login_hist_created_idx ON login_history ("createdAt" DESC);
CREATE TABLE IF NOT EXISTS audit_logs (
 id text PRIMARY KEY,
 "actorId" text,
 "actorEmail" text NOT NULL DEFAULT '',
 "actorRole" text NOT NULL DEFAULT '',
 action text NOT NULL,
 target text NOT NULL DEFAULT '',
 details text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_logs_created_idx ON audit_logs ("createdAt" DESC);
CREATE TABLE IF NOT EXISTS api_keys (
 id text PRIMARY KEY,
 name text NOT NULL,
 "keyPrefix" text NOT NULL,
 "keyHash" text NOT NULL UNIQUE,
 scopes text NOT NULL DEFAULT 'read',
 status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Revoked')),
 "createdBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS purchase_orders (
 id text PRIMARY KEY,
 "poNo" text NOT NULL UNIQUE,
 "supplierId" text REFERENCES inventory_suppliers(id) ON DELETE SET NULL,
 "itemId" text REFERENCES inventory_items(id) ON DELETE SET NULL,
 "itemName" text NOT NULL,
 quantity integer NOT NULL DEFAULT 1,
 "unitPrice" numeric(10,2) NOT NULL DEFAULT 0,
 "totalAmount" numeric(12,2) NOT NULL DEFAULT 0,
 "orderDate" text NOT NULL,
 "expectedDate" text NOT NULL DEFAULT '',
 "receivedDate" text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'Ordered' CHECK (status IN ('Draft','Ordered','Received','Cancelled')),
 notes text NOT NULL DEFAULT '',
 "createdBy" text NOT NULL DEFAULT '',
 "createdAt" timestamptz NOT NULL DEFAULT now()
);
