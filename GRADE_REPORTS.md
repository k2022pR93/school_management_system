# Student report cards

For an existing database, run `npm run db:migrate` and restart the Node server. This updates the schema without creating sample accounts.

Existing grades receive the student's current class, an academic year calculated from the result date, and an Unspecified assessment label. Review those fields in Grades.

Create a teacher portal account under Portal accounts and link it to a teacher record. Teachers can manage grades for classes where they have timetable lessons. Fresh sample databases include `teacher@campusly.edu` with the usual sample password.

Academic years run July through June for automatic date assignment. Overall grades use A ≥ 90%, B ≥ 80%, C ≥ 70%, D ≥ 60%, and F below 60%. PDF totals divide the sum of marks obtained by the sum of maximum marks.
