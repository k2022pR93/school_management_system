import { academicYear, dayOffset, defaultFeeCategories, deriveClassSubjects, feeCategoryFor, type Database, type User } from './model';
export const demoUsers: Record<string,User> = {
 admin:{id:'u-admin',name:'Alex Morgan',email:'admin@campusly.edu',role:'admin'},
 teacher:{id:'u-teacher',name:'Eleanor Davis',email:'teacher@campusly.edu',role:'teacher',teacherId:'t1'},
 student:{id:'u-student',name:'Olivia Bennett',email:'student@campusly.edu',role:'student',studentId:'s1'},
 parent:{id:'u-parent',name:'Emma Bennett',email:'parent@campusly.edu',role:'parent',studentId:'s1'}
};
export function seedData(): Database {
 const names = ['Olivia Bennett','Noah Williams','Amelia Parker','Liam Carter','Sophia Mitchell','Ethan Brooks','Isabella Reed','Lucas Hayes','Mia Foster','Ava Collins','Oliver James','Harper Lee'];
 const classes = ['Grade 10','Grade 9','Grade 11','Grade 8'].map((name,i)=>({id:'c'+(i+1),name,section:['A','B','A','C'][i],room:String(201+i)}));
 const teachers = ['Eleanor Davis','Henry Wilson','Grace Taylor','Daniel Moore'].map((name,i)=>({id:'t'+(i+1),name,email:name.toLowerCase().replace(' ','.')+'@campusly.edu',subject:['Mathematics','Science','English','History'][i]}));
 const students = names.map((name,i)=>({id:'s'+(i+1),name,email:name.toLowerCase().replace(' ','.')+'@campusly.edu',classId:'c'+(i%4+1),joined:dayOffset(-80+i*3),status:'Active'}));
 const attendance = Array.from({length:7},(_,d)=>students.map((s,i)=>({id:'a'+d+'-'+i,studentId:s.id,date:dayOffset(d-6),status:(i+d*3)%11===0?'Absent':(i+d)%17===0?'Late':'Present'}))).flat();
 const feeStructures=classes.map((c,i)=>({id:'fs'+i,classId:c.id,academicYear:academicYear(),categoryId:feeCategoryFor('Term tuition'),description:'Term tuition',amount:'450',date:dayOffset(12)}));
 const grades=students.map((s,i)=>({id:'g'+i,studentId:s.id,classId:s.classId,academicYear:academicYear(dayOffset(-2)),assessmentType:'Unit test',assessmentName:'Unit 1',subject:teachers[i%4].subject,score:String(78+i%5*4),total:'100',date:dayOffset(-2)}));
 const lessons=classes.map((c,i)=>({id:'l'+i,classId:c.id,teacherId:teachers[i].id,subject:teachers[i].subject,date:dayOffset(0),time:['09:00','10:30','12:00','14:00'][i]}));
 return { classes,teachers,students,attendance,grades,lessons,classSubjects:deriveClassSubjects(lessons,grades),feeStructures,feeCategories:defaultFeeCategories.map(c=>({...c})),
 fees:students.map((s,i)=>({id:'f'+i,studentId:s.id,classId:s.classId,academicYear:academicYear(),structureId:feeStructures.find(f=>f.classId===s.classId)!.id,description:'Term tuition',amount:'450',status:i%4===0?'Pending':'Paid',date:dayOffset(12)})),
 announcements:[{id:'n1',title:'Annual sports day',body:'Sports day preparations are underway. Class teachers will share the schedule this week.',date:dayOffset(0),audience:'Everyone'},{id:'n2',title:'Parent teacher conferences',body:'Conference appointments are now available for the upcoming term.',date:dayOffset(-2),audience:'Parents'}]
 };
}
