import { useMemo } from 'react';
import { UsersRound, UserCheck, School, CalendarCheck, ArrowUpRight, BookOpen, GraduationCap, Wallet, Megaphone, Clock, TrendingUp } from 'lucide-react';
import { dateKey, dayOffset, type Database, type Entity, type User } from '../shared/model';
import { SchoolArt } from './SchoolArt';
import { weekday } from '../shared/timetable';
import { academicYear } from '../shared/model';
export function initials(name:string) { return name.split(' ').map(n=>n[0]).slice(0,2).join('').toUpperCase(); }
export function displayDate(date:string) { return new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}); }
export function className(db:Database,id:string) { const c=db.classes.find(c=>c.id===id); return c?c.name+' · '+c.section:'—'; }
export function Dashboard({db,user,go}: {db:Database;user:User;go:(e:Entity)=>void}) {
 const today=dateKey(), todays=db.attendance.filter(a=>a.date===today);
 const scheduledToday=db.lessons.filter(l=>academicYear(l.date)===academicYear(today)&&weekday(l.date)===weekday(today)&&(user.role!=='teacher'||l.teacherId===user.teacherId));
 const present=todays.filter(a=>a.status==='Present'||a.status==='Late').length;
 const absent=todays.filter(a=>a.status==='Absent').length;
 const rate=todays.length?Math.round(present/todays.length*100):0;
 const week=useMemo(()=>Array.from({length:7},(_,i)=>{
  const date=dayOffset(i-6), rows=db.attendance.filter(a=>a.date===date);
  const pct=rows.length?Math.round(rows.filter(a=>a.status!=='Absent').length/rows.length*100):0;
  return {date,pct,label:new Date(date+'T12:00:00').toLocaleDateString('en-US',{weekday:'short'})};
 }),[db.attendance]);
 const admin=user.role==='admin';
 const cards=admin?[
  {label:'Total students',value:db.students.length,detail:'Enrolled students',icon:UsersRound,tone:'mint',to:'students' as Entity},
  {label:'Total teachers',value:db.teachers.length,detail:'Teaching staff',icon:UserCheck,tone:'blue',to:'teachers' as Entity},
  {label:'Active classes',value:db.classes.length,detail:'Class groups',icon:School,tone:'amber',to:'classes' as Entity},
  {label:'Attendance today',value:rate+'%',detail:present+' students present',icon:CalendarCheck,tone:'violet',to:'attendance' as Entity}
 ]:user.role==='teacher'?[
  {label:'Assigned classes',value:db.classes.length,detail:'Your class groups',icon:School,tone:'mint',to:'classes' as Entity},
  {label:'Attendance today',value:rate+'%',detail:present+' present',icon:CalendarCheck,tone:'blue',to:'attendance' as Entity},
  {label:'Grade records',value:db.grades.length,detail:'Class results',icon:GraduationCap,tone:'amber',to:'grades' as Entity},
  {label:'Scheduled lessons',value:scheduledToday.length,detail:'Lessons today',icon:BookOpen,tone:'violet',to:'lessons' as Entity}
 ]:[
  {label:'Attendance today',value:rate+'%',detail:present+' present',icon:CalendarCheck,tone:'mint',to:'attendance' as Entity},
  {label:'Subjects graded',value:new Set(db.grades.map(g=>g.subject)).size,detail:'Recorded subjects',icon:GraduationCap,tone:'blue',to:'grades' as Entity},
  {label:'Scheduled lessons',value:scheduledToday.length,detail:'Lessons today',icon:BookOpen,tone:'amber',to:'lessons' as Entity},
  {label:'Pending fees',value:db.fees.filter(f=>f.status==='Pending').length,detail:'Outstanding items',icon:Wallet,tone:'violet',to:'fees' as Entity}
 ];
 return <>
  <section className="dash-hero"><div className="hero-copy"><div className="eyebrow light"><span/> {admin?'SCHOOL OVERVIEW':'YOUR SCHOOL OVERVIEW'}</div>
   <h1>Welcome back, {user.name.split(' ')[0]}.</h1><p>{admin?'Here’s what’s happening across your school today.':'Your learning and school activity at a glance.'}</p></div>
   <div className="hero-art"><SchoolArt/></div>
  </section>
  <div className="metric-grid">{cards.map(({label,value,detail,icon:Icon,tone,to})=><button className="metric-card" key={label} onClick={()=>go(to)}>
   <div className="metric-top"><span className={'metric-icon '+tone}><Icon size={21}/></span><ArrowUpRight size={16} className="muted-icon"/></div>
   <span className="metric-label">{label}</span><strong>{value}</strong><small>{detail}</small>
  </button>)}</div>
  <div className="dashboard-charts">
   <section className="panel chart-panel"><div className="panel-heading"><div><h2>Attendance trend</h2><p>Daily attendance over the last 7 days</p></div><span className="period"><CalendarCheck size={15}/> 7 days</span></div>
    <div className="chart"><div className="axis">{[100,75,50,25,0].map(n=><span key={n}>{n}%</span>)}</div>
     <div className="bars"><div className="grid-lines">{[0,1,2,3,4].map(n=><i key={n}/>)}</div>
      {week.map((d,i)=><div className="bar-column" key={d.date}><div className={'bar '+(i===6?'current':'')} style={{height:d.pct+'%'}} title={d.pct+'%'}><span>{d.pct}%</span></div><small>{d.label}</small></div>)}
     </div>
    </div>
   </section>
   <section className="panel breakdown"><div className="panel-heading"><div><h2>Today’s attendance</h2><p>Daily breakdown</p></div></div>
    <div className="donut-wrap"><div className="donut" style={{background:`conic-gradient(#43846c 0% ${rate}%, #e9ad71 ${rate}% 100%)`}}><div><strong>{todays.length}</strong><small>Marked</small></div></div></div>
    <div className="legend"><span><i className="present"/> Present / late <b>{present}</b></span><span><i className="absent"/> Absent <b>{absent}</b></span></div>
   </section>
  </div>
  {admin?<section className="panel table-panel"><div className="panel-heading"><div><h2>Recent students</h2><p>Latest student enrollments</p></div><button className="text-button" onClick={()=>go('students')}>View all <ArrowUpRight size={15}/></button></div>
   <div className="table-scroll"><table><thead><tr><th>Student</th><th>Class</th><th>Joined</th><th>Status</th></tr></thead><tbody>
    {[...db.students].sort((a,b)=>b.joined.localeCompare(a.joined)).slice(0,5).map((s,i)=><tr key={s.id}><td><div className="person"><span className={'avatar a'+i%5}>{initials(s.name)}</span><div><b>{s.name}</b><small>{s.email}</small></div></div></td><td>{className(db,s.classId)}</td><td>{displayDate(s.joined)}</td><td><span className={'badge '+s.status.toLowerCase()}>{s.status}</span></td></tr>)}
   </tbody></table></div></section>:
   <section className="panel"><div className="panel-heading"><div><h2>School updates</h2><p>Announcements for your portal</p></div><button className="text-button" onClick={()=>go('announcements')}>View all <ArrowUpRight size={15}/></button></div>
    {db.announcements.slice(0,3).map(n=><div className="notice" key={n.id}><span className="metric-icon amber"><Megaphone size={19}/></span><div><b>{n.title}</b><p>{n.body}</p></div></div>)}
   </section>}
 </>;
}
