import React, { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { LayoutDashboard, UsersRound, UserCheck, School, CalendarCheck, GraduationCap, Wallet, CalendarDays, Megaphone, KeyRound, ScrollText, BookOpen, Library, Bus, LogOut, Menu, X, Search, Plus, Pencil, Trash2, ChevronRight, ChevronDown, CircleHelp, Check, ShieldCheck } from 'lucide-react';
import { type Database, type Entity, type Row, type User, type Role, entities, fields, labels, dateKey, academicYear, academicYearOptions, defaultFeeCategories, feeCategoryFor, deriveClassSubjects } from '../shared/model';
import { seedData, demoUsers } from '../shared/seed';
import { Login } from './Login';
import { AccountDirectory } from './AccountDirectory';
import { Dashboard, initials, displayDate, className } from './Dashboard';
import { BrandMark } from './SchoolArt';
import { api } from './api';
import { StudentList } from './StudentList';
import { TeacherList } from './TeacherList';
import { ClassList } from './ClassList';
import { AttendanceWorkspace } from './AttendanceWorkspace';
import { GradeReport } from './GradeReport';
import { Timetable } from './Timetable';
import { FeeReport } from './FeeReport';
import { ApiLogs } from './ApiLogs';
import { StudentFormModal } from './students/StudentFormModal';
import { StudentProfileModal } from './students/StudentProfileModal';
import { StudentIdCard } from './students/StudentIdCard';
import { TeacherFormModal } from './teachers/TeacherFormModal';
import { TeacherProfileModal } from './teachers/TeacherProfileModal';
import { EmployeeIdCard } from './teachers/EmployeeIdCard';
import { TeachersWorkspace } from './teachers/StaffOpsTabs';
import { AcademicYearsSection } from './academic/AcademicYearsSection';
import { AcademicSubjectsSection } from './academic/AcademicSubjectsSection';
import { AcademicSyllabusSection } from './academic/AcademicSyllabusSection';
import { AcademicCalendarSection } from './academic/AcademicCalendarSection';
import { AcademicSubstitutesSection } from './academic/AcademicSubstitutesSection';
import { FeePaymentsSection } from './fees/FeePaymentsSection';
import { FeeAdjustmentsSection } from './fees/FeeAdjustmentsSection';
import { FeeRefundsSection } from './fees/FeeRefundsSection';
import { FeeReportsSection } from './fees/FeeReportsSection';
import { StaffAttendanceSection } from './attendance/StaffAttendanceSection';
import { AttendanceCorrectionsSection } from './attendance/AttendanceCorrectionsSection';
import { AttendanceReportsSection } from './attendance/AttendanceReportsSection';
import { AttendanceDevicesSection } from './attendance/AttendanceDevicesSection';
import { ExamManagementSection } from './exams/ExamManagementSection';
import { MarksEntrySection } from './exams/MarksEntrySection';
import { ExamResultsSection } from './exams/ExamResultsSection';
import { PerformanceAnalysisSection } from './exams/PerformanceAnalysisSection';
import { HomeworkListSection } from './homework/HomeworkListSection';
import { HomeworkSubmissionsSection } from './homework/HomeworkSubmissionsSection';
import { HomeworkReportsSection } from './homework/HomeworkReportsSection';
import { LibraryBooksSection } from './library/LibraryBooksSection';
import { LibraryCirculationSection } from './library/LibraryCirculationSection';
import { LibraryCardsSection } from './library/LibraryCardsSection';
import { LibraryReportsSection } from './library/LibraryReportsSection';
import { TransportFleetSection } from './transport/TransportFleetSection';
import { TransportRoutesSection } from './transport/TransportRoutesSection';
import { TransportAssignmentsSection } from './transport/TransportAssignmentsSection';
import { TransportTrackingSection } from './transport/TransportTrackingSection';
import { PortalReceiptsSection } from './portal/PortalReceiptsSection';
import { PortalNotificationsSection } from './portal/PortalNotificationsSection';
import { PortalLeavesSection } from './portal/PortalLeavesSection';
import { PortalMessagesSection } from './portal/PortalMessagesSection';
import { StudyMaterialsSection } from './materials/StudyMaterialsSection';
import { TeacherPortalSection } from './teachers/TeacherPortalSection';
import { CommunicationsHubSection } from './communications/CommunicationsHubSection';
import { CommunicationsBulkSection } from './communications/CommunicationsBulkSection';
import { PublicAdmissionForm } from './admissions/PublicAdmissionForm';
import { AdmissionsListSection } from './admissions/AdmissionsListSection';
import { AdmissionsReportsSection } from './admissions/AdmissionsReportsSection';
import { InventoryItemsSection } from './inventory/InventoryItemsSection';
import { InventoryProcurementSection } from './inventory/InventoryProcurementSection';
import { InventoryReportsSection } from './inventory/InventoryReportsSection';
import { ReportsHubSection } from './reports/ReportsHubSection';
import { SystemSettingsSection } from './system/SystemSettingsSection';
import { SystemSecuritySection } from './system/SystemSecuritySection';
import { SystemLogsSection } from './system/SystemLogsSection';
import './style.css';
import './sidebar.css';
type AcademicPage = 'academicYears'|'academicSubjects'|'academicSyllabus'|'academicCalendar'|'academicSubstitutes';
const academicSubMenu: { page: AcademicPage; label: string }[] = [
 {page:'academicYears',label:'Years, Sections & Periods'},
 {page:'academicSubjects',label:'Subjects & Enrollment'},
 {page:'academicSyllabus',label:'Syllabus & Plans'},
 {page:'academicCalendar',label:'Calendar & Holidays'},
 {page:'academicSubstitutes',label:'Substitutes'}
];
function isAcademicSection(p: Page): p is AcademicPage { return academicSubMenu.some(s=>s.page===p); }
type FeesSubPage = 'fees'|'feePayments'|'feeAdjustments'|'feeRefunds'|'feeReports';
const feesSubMenu: { page: FeesSubPage; label: string }[] = [
 {page:'fees',label:'Fee structure'},
 {page:'feePayments',label:'Collect & Receipts'},
 {page:'feeAdjustments',label:'Installments & Fines'},
 {page:'feeRefunds',label:'Refunds'},
 {page:'feeReports',label:'Reports & Defaulters'}
];
function isFeesSection(p: Page): p is FeesSubPage { return feesSubMenu.some(s=>s.page===p); }
type AttendanceSubPage = 'attendance'|'attendanceStaff'|'attendanceCorrections'|'attendanceReports'|'attendanceDevices';
const attendanceSubMenu: { page: AttendanceSubPage; label: string }[] = [
 {page:'attendance',label:'Daily register'},
 {page:'attendanceStaff',label:'Teacher & Staff'},
 {page:'attendanceCorrections',label:'Corrections'},
 {page:'attendanceReports',label:'Reports & Alerts'},
 {page:'attendanceDevices',label:'QR & Biometric'}
];
function isAttendanceSection(p: Page): p is AttendanceSubPage { return attendanceSubMenu.some(s=>s.page===p); }
type ExamsSubPage = 'grades'|'examManage'|'examMarks'|'examResults'|'examAnalytics';
const examsSubMenu: { page: ExamsSubPage; label: string }[] = [
 {page:'grades',label:'Student results'},
 {page:'examManage',label:'Exams & Schedule'},
 {page:'examMarks',label:'Marks Entry'},
 {page:'examResults',label:'Results & Marksheets'},
 {page:'examAnalytics',label:'Performance Analysis'}
];
function isExamsSection(p: Page): p is ExamsSubPage { return examsSubMenu.some(s=>s.page===p); }
type HomeworkSubPage = 'homework'|'homeworkSubmissions'|'homeworkReports';
const homeworkSubMenu: { page: HomeworkSubPage; label: string }[] = [
 {page:'homework',label:'Homework list'},
 {page:'homeworkSubmissions',label:'Submissions & Grading'},
 {page:'homeworkReports',label:'Pending & Alerts'}
];
function isHomeworkSection(p: Page): p is HomeworkSubPage { return homeworkSubMenu.some(s=>s.page===p); }
type LibrarySubPage = 'library'|'libraryCirculation'|'libraryCards'|'libraryReports';
const librarySubMenu: { page: LibrarySubPage; label: string }[] = [
 {page:'library',label:'Books & Categories'},
 {page:'libraryCirculation',label:'Issue & Return'},
 {page:'libraryCards',label:'Library Cards'},
 {page:'libraryReports',label:'Overdue & Lost Reports'}
];
function isLibrarySection(p: Page): p is LibrarySubPage { return librarySubMenu.some(s=>s.page===p); }
type TransportSubPage = 'transport'|'transportRoutes'|'transportAssignments'|'transportTracking';
const transportSubMenu: { page: TransportSubPage; label: string }[] = [
 {page:'transport',label:'Fleet & Drivers'},
 {page:'transportRoutes',label:'Routes & Stops'},
 {page:'transportAssignments',label:'Students & Fees'},
 {page:'transportTracking',label:'GPS & Bus Alerts'}
];
function isTransportSection(p: Page): p is TransportSubPage { return transportSubMenu.some(s=>s.page===p); }
type PortalHubPage = 'portalReceipts'|'portalNotifications'|'portalLeaves'|'portalMessages';
const portalHubSubMenu: { page: PortalHubPage; label: string }[] = [
 {page:'portalReceipts',label:'Receipts & Results'},
 {page:'portalNotifications',label:'Notifications Inbox'},
 {page:'portalLeaves',label:'Leave Requests'},
 {page:'portalMessages',label:'Teacher Messages'}
];
function isPortalHubSection(p: Page): p is PortalHubPage { return portalHubSubMenu.some(s=>s.page===p); }
type CommSubPage = 'communications'|'communicationsBulk';
const commSubMenu: { page: CommSubPage; label: string }[] = [
 {page:'communications',label:'Compose & Logs'},
 {page:'communicationsBulk',label:'Bulk SMS / Email'}
];
function isCommSection(p: Page): p is CommSubPage { return commSubMenu.some(s=>s.page===p); }
type AdmissionsSubPage = 'admissions'|'admissionsReports';
const admissionsSubMenu: { page: AdmissionsSubPage; label: string }[] = [
 {page:'admissions',label:'Enquiries & Leads'},
 {page:'admissionsReports',label:'Admission Reports'}
];
function isAdmissionsSection(p: Page): p is AdmissionsSubPage { return admissionsSubMenu.some(s=>s.page===p); }
type InventorySubPage = 'inventory'|'inventoryProcurement'|'inventoryReports';
const inventorySubMenu: { page: InventorySubPage; label: string }[] = [
 {page:'inventory',label:'Items & Stock'},
 {page:'inventoryProcurement',label:'Suppliers & Orders'},
 {page:'inventoryReports',label:'Inventory Reports'}
];
function isInventorySection(p: Page): p is InventorySubPage { return inventorySubMenu.some(s=>s.page===p); }
type SystemSubPage = 'systemSettings'|'systemSecurity'|'systemLogs';
const systemSubMenu: { page: SystemSubPage; label: string }[] = [
 {page:'systemSettings',label:'School & Settings'},
 {page:'systemSecurity',label:'Roles & Security'},
 {page:'systemLogs',label:'Audit, Error & Msg Logs'}
];
function isSystemSection(p: Page): p is SystemSubPage { return systemSubMenu.some(s=>s.page===p); }
type Page = 'dashboard'|'accounts'|'apiLogs'|'registration'|'studentProfile'|'studentEdit'|'teacherRegistration'|'teacherProfile'|'teacherEdit'|AcademicPage|'feePayments'|'feeAdjustments'|'feeRefunds'|'feeReports'|'attendanceStaff'|'attendanceCorrections'|'attendanceReports'|'attendanceDevices'|'examManage'|'examMarks'|'examResults'|'examAnalytics'|HomeworkSubPage|LibrarySubPage|TransportSubPage|PortalHubPage|CommSubPage|AdmissionsSubPage|InventorySubPage|SystemSubPage|'materials'|'teacherMy'|'reports'|Entity;
const icons: Record<Page, typeof LayoutDashboard> = {dashboard:LayoutDashboard,students:UsersRound,registration:Plus,studentProfile:UsersRound,studentEdit:Pencil,teachers:UserCheck,teacherRegistration:Plus,teacherProfile:UserCheck,teacherEdit:Pencil,classes:School,academicYears:School,academicSubjects:School,academicSyllabus:School,academicCalendar:CalendarDays,academicSubstitutes:UserCheck,attendance:CalendarCheck,attendanceStaff:UserCheck,attendanceCorrections:Pencil,attendanceReports:CalendarDays,attendanceDevices:CalendarCheck,grades:GraduationCap,examManage:GraduationCap,examMarks:Pencil,examResults:GraduationCap,examAnalytics:GraduationCap,homework:BookOpen,homeworkSubmissions:Pencil,homeworkReports:CalendarDays,materials:BookOpen,teacherMy:UserCheck,library:Library,libraryCirculation:BookOpen,libraryCards:KeyRound,libraryReports:CalendarDays,transport:Bus,transportRoutes:Bus,transportAssignments:UsersRound,transportTracking:Bus,portalReceipts:Wallet,portalNotifications:Megaphone,portalLeaves:CalendarDays,portalMessages:Megaphone,communications:Megaphone,communicationsBulk:Megaphone,admissions:UsersRound,admissionsReports:CalendarDays,inventory:School,inventoryProcurement:School,inventoryReports:CalendarDays,systemSettings:ShieldCheck,systemSecurity:KeyRound,systemLogs:ScrollText,reports:ScrollText,fees:Wallet,feePayments:Wallet,feeAdjustments:Wallet,feeRefunds:Wallet,feeReports:Wallet,lessons:CalendarDays,announcements:Megaphone,accounts:KeyRound,apiLogs:ScrollText};
type Account = User & {studentIds:string[]};
const adminPages:Page[]=['dashboard','admissions','admissionsReports','students','registration','studentProfile','studentEdit','teachers','teacherRegistration','teacherProfile','teacherEdit','classes','academicYears','academicSubjects','academicSyllabus','academicCalendar','academicSubstitutes','attendance','attendanceStaff','attendanceCorrections','attendanceReports','attendanceDevices','grades','examManage','examMarks','examResults','examAnalytics','homework','homeworkSubmissions','homeworkReports','materials','library','libraryCirculation','libraryCards','libraryReports','transport','transportRoutes','transportAssignments','transportTracking','inventory','inventoryProcurement','inventoryReports','communications','communicationsBulk','portalLeaves','portalMessages','reports','lessons','fees','feePayments','feeAdjustments','feeRefunds','feeReports','announcements','systemSettings','systemSecurity','systemLogs','accounts','apiLogs'];
const portalPages:Page[]=['dashboard','attendance','grades','homework','materials','library','transport','portalReceipts','portalNotifications','portalLeaves','portalMessages','lessons','fees','announcements'];
const teacherPages:Page[]=['dashboard','teacherMy','classes','attendance','grades','examMarks','examAnalytics','homework','homeworkSubmissions','homeworkReports','materials','library','portalLeaves','portalMessages','lessons','announcements'];
const pagePaths:Record<Page,string> = {
 dashboard:'/dashboard',admissions:'/admissions',admissionsReports:'/admissions/reports',students:'/students',registration:'/students/register',studentProfile:'/students',studentEdit:'/students',
 teachers:'/teachers',teacherRegistration:'/teachers/register',teacherProfile:'/teachers',teacherEdit:'/teachers',teacherMy:'/teacher/my',
 classes:'/classes',academicYears:'/academic',academicSubjects:'/academic/subjects',academicSyllabus:'/academic/syllabus',
 academicCalendar:'/academic/calendar',academicSubstitutes:'/academic/substitutes',
 attendance:'/attendance',attendanceStaff:'/attendance/staff',attendanceCorrections:'/attendance/corrections',attendanceReports:'/attendance/reports',attendanceDevices:'/attendance/devices',
 grades:'/grades',examManage:'/grades/exams',examMarks:'/grades/marks',examResults:'/grades/results',examAnalytics:'/grades/analytics',
 homework:'/homework',homeworkSubmissions:'/homework/submissions',homeworkReports:'/homework/reports',materials:'/materials',
 library:'/library',libraryCirculation:'/library/circulation',libraryCards:'/library/cards',libraryReports:'/library/reports',
 transport:'/transport',transportRoutes:'/transport/routes',transportAssignments:'/transport/assignments',transportTracking:'/transport/tracking',
 inventory:'/inventory',inventoryProcurement:'/inventory/procurement',inventoryReports:'/inventory/reports',
 communications:'/communications',communicationsBulk:'/communications/bulk',
 systemSettings:'/system/settings',systemSecurity:'/system/security',systemLogs:'/system/logs',
 reports:'/reports',
 portalReceipts:'/portal/receipts',portalNotifications:'/portal/notifications',portalLeaves:'/portal/leaves',portalMessages:'/portal/messages',
 lessons:'/timetable',fees:'/fees',
 feePayments:'/fees/payments',feeAdjustments:'/fees/adjustments',feeRefunds:'/fees/refunds',feeReports:'/fees/reports',
 announcements:'/announcements',accounts:'/accounts',apiLogs:'/api-logs'
};
function pageFromPath():Page {
 const path=window.location.pathname.replace(/\/+$/,'') || '/';
 if(/^\/students\/[^/]+\/edit$/.test(path)) return 'studentEdit';
 if(/^\/students\/[^/]+$/.test(path)&&path!=='/students/register') return 'studentProfile';
 if(/^\/teachers\/[^/]+\/edit$/.test(path)) return 'teacherEdit';
 if(/^\/teachers\/[^/]+$/.test(path)&&path!=='/teachers/register') return 'teacherProfile';
 return (Object.keys(pagePaths) as Page[]).find(p=>pagePaths[p]===path) || 'dashboard';
}
function studentIdFromPath() {
 const match=window.location.pathname.match(/^\/students\/([^/]+)(?:\/edit)?\/?$/);
 return match&&match[1]!=='register'?decodeURIComponent(match[1]):'';
}
function teacherIdFromPath() {
 const match=window.location.pathname.match(/^\/teachers\/([^/]+)(?:\/edit)?\/?$/);
 return match&&match[1]!=='register'?decodeURIComponent(match[1]):'';
}
function allowedPage(page:Page, user:User):Page {
 if(user.role==='teacher') return teacherPages.includes(page)?page:'dashboard';
 return (user.role==='admin'?adminPages:portalPages).includes(page)?page:'dashboard';
}
function pageLabel(page:Page) {
 const acad=academicSubMenu.find(s=>s.page===page);
 if(acad) return 'Academic / '+acad.label;
 const feeSub=feesSubMenu.find(s=>s.page===page);
 if(feeSub&&page!=='fees') return 'Fees / '+feeSub.label;
 const attSub=attendanceSubMenu.find(s=>s.page===page);
 if(attSub&&page!=='attendance') return 'Attendance / '+attSub.label;
 const examSub=examsSubMenu.find(s=>s.page===page);
 if(examSub&&page!=='grades') return 'Exams / '+examSub.label;
 const hwSub=homeworkSubMenu.find(s=>s.page===page);
 if(hwSub) return page==='homework'?'Homework':'Homework / '+hwSub.label;
 const libSub=librarySubMenu.find(s=>s.page===page);
 if(libSub) return page==='library'?'Library':'Library / '+libSub.label;
 const trSub=transportSubMenu.find(s=>s.page===page);
 if(trSub) return page==='transport'?'Transport':'Transport / '+trSub.label;
 const phSub=portalHubSubMenu.find(s=>s.page===page);
 if(phSub) return phSub.label;
 if(page==='materials') return 'Study Materials';
 if(page==='teacherMy') return 'My Subjects & Leave';
 const cmSub=commSubMenu.find(s=>s.page===page);
 if(cmSub) return page==='communications'?'Communications':'Communications / '+cmSub.label;
 const admSub=admissionsSubMenu.find(s=>s.page===page);
 if(admSub) return page==='admissions'?'Admissions':'Admissions / '+admSub.label;
 const invSub=inventorySubMenu.find(s=>s.page===page);
 if(invSub) return page==='inventory'?'Inventory':'Inventory / '+invSub.label;
 if(page==='reports') return 'Reports & Analytics';
 const sysSub=systemSubMenu.find(s=>s.page===page);
 if(sysSub) return 'System / '+sysSub.label;
 return page==='dashboard'?'Dashboard':page==='accounts'?'Portal accounts':page==='apiLogs'?'API logs':page==='registration'?'Student registration':page==='studentProfile'?'Student profile':page==='studentEdit'?'Edit student':page==='teacherRegistration'?'Teacher registration':page==='teacherProfile'?'Teacher profile':page==='teacherEdit'?'Edit teacher':labels[page as Entity];
}
function readDemo(): Database {
 try {
  const saved=localStorage.getItem('campusly-data-v1');
  if(saved) {
   const db=JSON.parse(saved) as Database;
   db.grades=db.grades.map(g=>({...g,classId:g.classId||db.students.find(s=>s.id===g.studentId)?.classId||'',
    academicYear:g.academicYear||academicYear(g.date),assessmentType:g.assessmentType||'Unspecified',assessmentName:g.assessmentName||'Unspecified'}));
   if(!db.feeStructures) {
    db.feeStructures=[];
    db.fees=db.fees.map(f=>{
     const classId=f.classId||db.students.find(s=>s.id===f.studentId)?.classId||'', year=f.academicYear||academicYear(f.date);
     let item=db.feeStructures.find(s=>s.classId===classId&&s.academicYear===year&&s.description===f.description&&s.amount===f.amount&&s.date===f.date);
     if(!item) {item={id:'demo-fee-'+f.id,classId,academicYear:year,description:f.description,amount:f.amount,date:f.date};db.feeStructures.push(item);}
     return {...f,classId,academicYear:year,structureId:item.id};
    });
   }
   if(!db.feeCategories) db.feeCategories=defaultFeeCategories.map(c=>({...c}));
   if(!db.classSubjects) db.classSubjects=deriveClassSubjects(db.lessons,db.grades);
   db.feeStructures=db.feeStructures.map(f=>({...f,categoryId:f.categoryId||feeCategoryFor(f.description)}));
   return db;
  }
 } catch { /* use fresh sample data */ }
 return seedData();
}
function scopedDemo(db:Database,u:User):Database {
 if(u.role==='admin') return db;
 if(u.role==='teacher') {
  const ids=db.lessons.filter(l=>l.teacherId===u.teacherId).map(l=>l.classId);
  const lessons=db.lessons.filter(l=>ids.includes(l.classId));
  const grades=db.grades.filter(g=>ids.includes(g.classId));
  return {...db,lessons,grades,classSubjects:db.classSubjects.filter(s=>ids.includes(s.classId)),classes:db.classes.filter(c=>ids.includes(c.id)),
   students:db.students.filter(s=>ids.includes(s.classId)||grades.some(g=>g.studentId===s.id)),
   teachers:db.teachers.filter(t=>lessons.some(l=>l.teacherId===t.id)),
   attendance:db.attendance.filter(a=>db.students.some(s=>s.id===a.studentId&&ids.includes(s.classId))),
   fees:[],feeStructures:[],feeCategories:[],announcements:db.announcements.filter(a=>a.audience==='Everyone'||a.audience==='Teachers')};
 }
 const students=db.students.filter(s=>s.id===u.studentId), classIds=students.map(s=>s.classId);
 const lessons=db.lessons.filter(l=>classIds.includes(l.classId));
 return {...db,students,classes:db.classes.filter(c=>classIds.includes(c.id)),classSubjects:db.classSubjects.filter(s=>classIds.includes(s.classId)),lessons,
  feeStructures:db.feeStructures.filter(f=>classIds.includes(f.classId)||db.fees.some(r=>r.studentId===u.studentId&&r.structureId===f.id)),
  teachers:db.teachers.filter(t=>lessons.some(l=>l.teacherId===t.id)),
  attendance:db.attendance.filter(r=>r.studentId===u.studentId),grades:db.grades.filter(r=>r.studentId===u.studentId),
  fees:db.fees.filter(r=>r.studentId===u.studentId),
  announcements:db.announcements.filter(r=>r.audience==='Everyone'||r.audience===(u.role==='student'?'Students':'Parents'))};
}
function App() {
 const [user,setUser]=useState<User|null>(null), [demo,setDemo]=useState(false), [ready,setReady]=useState(false), [dataReady,setDataReady]=useState(false);
 const [db,setDb]=useState<Database>(()=>({students:[],teachers:[],classes:[],attendance:[],grades:[],fees:[],feeStructures:[],feeCategories:[],classSubjects:[],lessons:[],announcements:[]})), [page,setPage]=useState<Page>(pageFromPath);
 const [menu,setMenu]=useState(false), [search,setSearch]=useState(''), [error,setError]=useState('');
 const [sidebarCollapsed,setSidebarCollapsed]=useState(false);
 const [mobileNav,setMobileNav]=useState(()=>window.matchMedia('(max-width: 800px)').matches);
 const [studentsExpanded,setStudentsExpanded]=useState(()=>['students','registration','studentProfile','studentEdit'].includes(pageFromPath()));
 const [teachersExpanded,setTeachersExpanded]=useState(()=>['teachers','teacherRegistration','teacherProfile','teacherEdit'].includes(pageFromPath()));
 const [academicExpanded,setAcademicExpanded]=useState(()=>isAcademicSection(pageFromPath()));
 const [feesExpanded,setFeesExpanded]=useState(()=>isFeesSection(pageFromPath()));
 const [attendanceExpanded,setAttendanceExpanded]=useState(()=>isAttendanceSection(pageFromPath()));
 const [examsExpanded,setExamsExpanded]=useState(()=>isExamsSection(pageFromPath()));
 const [homeworkExpanded,setHomeworkExpanded]=useState(()=>isHomeworkSection(pageFromPath()));
 const [libraryExpanded,setLibraryExpanded]=useState(()=>isLibrarySection(pageFromPath()));
 const [transportExpanded,setTransportExpanded]=useState(()=>isTransportSection(pageFromPath()));
 const [portalHubExpanded,setPortalHubExpanded]=useState(()=>isPortalHubSection(pageFromPath()));
 const [commExpanded,setCommExpanded]=useState(()=>isCommSection(pageFromPath()));
 const [admissionsExpanded,setAdmissionsExpanded]=useState(()=>isAdmissionsSection(pageFromPath()));
 const [inventoryExpanded,setInventoryExpanded]=useState(()=>isInventorySection(pageFromPath()));
 const [systemExpanded,setSystemExpanded]=useState(()=>isSystemSection(pageFromPath()));
 const [publicApply,setPublicApply]=useState(()=>window.location.pathname.replace(/\/+$/,'')==='/apply');
 useEffect(()=>{
  const media=window.matchMedia('(max-width: 800px)');
  const change=()=>{setMobileNav(media.matches);setMenu(false);};
  media.addEventListener('change',change);return()=>media.removeEventListener('change',change);
 },[]);
 useEffect(()=>{
  if(!menu) return;
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape') setMenu(false);};
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
 },[menu]);
 function toggleSidebar() {
  if(mobileNav) setMenu(v=>!v);
  else setSidebarCollapsed(v=>!v);
 }
 const [editing,setEditing]=useState<{entity:Entity;row?:Row;defaults?:Record<string,string>}|null>(null), [deleting,setDeleting]=useState<{entity:Entity;row:Row}|null>(null);
 const [accounts,setAccounts]=useState<Account[]>([]), [accountOpen,setAccountOpen]=useState(false);
 const [selectedStudentId,setSelectedStudentId]=useState(studentIdFromPath), [studentIdCard,setStudentIdCard]=useState<Row|null>(null);
 const [selectedTeacherId,setSelectedTeacherId]=useState(teacherIdFromPath), [employeeIdCard,setEmployeeIdCard]=useState<Row|null>(null);
 useEffect(()=>{
  const role=sessionStorage.getItem('campusly-demo-role');
  if(role && Object.prototype.hasOwnProperty.call(demoUsers,role)) {
   const restored=demoUsers[role];
   setDemo(true);setDb(scopedDemo(readDemo(),restored));setUser(restored);setDataReady(true);setReady(true);
   return;
  }
  api<User>('/me').then(setUser).catch(()=>{}).finally(()=>setReady(true));
 },[]);
 useEffect(()=>{
  const onPop=()=>{setPage(pageFromPath());setSelectedStudentId(studentIdFromPath());setSelectedTeacherId(teacherIdFromPath());setSearch('');setMenu(false);setError('');setEditing(null);setDeleting(null);setAccountOpen(false);};
  window.addEventListener('popstate',onPop);
  return ()=>window.removeEventListener('popstate',onPop);
 },[]);
 useEffect(()=>{
  if(!ready || !user) return;
  const target=allowedPage(page,user);
  if(target!==page) setPage(target);
  const path=(target==='studentProfile'||target==='studentEdit')&&selectedStudentId
   ?'/students/'+encodeURIComponent(selectedStudentId)+(target==='studentEdit'?'/edit':''):pagePaths[target];
  if(window.location.pathname!==path) window.history.replaceState(null,'',path);
 },[ready,user,page,selectedStudentId]);
 useEffect(()=>{
  if(user&&!demo) {
   setDataReady(false);
   api<Database>('/data').then(setDb).catch(e=>setError(e.message)).finally(()=>setDataReady(true));
  }
 },[user,demo]);
 useEffect(()=>{
  if(page==='accounts'&&user?.role==='admin') {
   if(demo) { try {setAccounts(JSON.parse(localStorage.getItem('campusly-accounts-v1')||JSON.stringify(Object.values(demoUsers).map(u=>({...u,studentIds:u.studentId?[u.studentId]:[]})))));} catch {setAccounts([]);} }
   else api<Account[]>('/accounts').then(setAccounts).catch(e=>setError(e.message));
  }
 },[page,user,demo]);
 async function logout() {
  if(!demo) { try {await api('/logout','POST');} catch(e) {setError((e as Error).message);return;} }
  sessionStorage.removeItem('campusly-demo-role');window.history.replaceState(null,'','/');
  setUser(null);setDemo(false);setDataReady(false);setPage('dashboard');setSearch('');setMenu(false);setError('');
 }
 function go(p:Page) {
  if(p!==page) window.history.pushState(null,'',pagePaths[p]);
  setPage(p);setSearch('');setMenu(false);setError('');window.scrollTo(0,0);
  if(p==='students'||p==='registration') setStudentsExpanded(true);
  if(p==='teachers'||p==='teacherRegistration') setTeachersExpanded(true);
  if(isAcademicSection(p)) setAcademicExpanded(true);
  if(isFeesSection(p)) setFeesExpanded(true);
  if(isAttendanceSection(p)) setAttendanceExpanded(true);
  if(isExamsSection(p)) setExamsExpanded(true);
  if(isHomeworkSection(p)) setHomeworkExpanded(true);
  if(isLibrarySection(p)) setLibraryExpanded(true);
  if(isTransportSection(p)) setTransportExpanded(true);
  if(isPortalHubSection(p)) setPortalHubExpanded(true);
  if(isCommSection(p)) setCommExpanded(true);
  if(isAdmissionsSection(p)) setAdmissionsExpanded(true);
  if(isInventorySection(p)) setInventoryExpanded(true);
  if(isSystemSection(p)) setSystemExpanded(true);
 }
 function goStudent(id:string,mode:'studentProfile'|'studentEdit') {
  window.history.pushState(null,'','/students/'+encodeURIComponent(id)+(mode==='studentEdit'?'/edit':''));
  setSelectedStudentId(id);setPage(mode);setMenu(false);setError('');window.scrollTo(0,0);
 }
 async function saveRecord(entity:Entity,values:Record<string,string>,id?:string) {
  if(demo) {
   const row={...values,id:id||crypto.randomUUID()};
   const full=readDemo();
   const next={...full,[entity]:id?full[entity].map(r=>r.id===id?row:r):[...full[entity],row]};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {
   await api('/records/'+entity+(id?'/'+id:''),id?'PUT':'POST',values);
   setDb(await api<Database>('/data'));
  }
  setEditing(null);
 }
 async function deleteRecord() {
  if(!deleting) return;
  const {entity,row}=deleting;
  try {
   if(demo) {
    const full=readDemo();
    const next={...full,[entity]:full[entity].filter(r=>r.id!==row.id)};
    if(entity==='classes'&&db.students.some(s=>s.classId===row.id) || entity==='teachers'&&db.lessons.some(l=>l.teacherId===row.id)) throw new Error('This record is still linked to another record.');
    if(entity==='students') for(const e of ['attendance','grades','fees'] as Entity[]) next[e]=next[e].filter(r=>r.studentId!==row.id);
    if(entity==='classes') {next.lessons=next.lessons.filter(r=>r.classId!==row.id);next.classSubjects=next.classSubjects.filter(r=>r.classId!==row.id);}
    setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
   } else {await api('/records/'+entity+'/'+row.id,'DELETE');setDb(await api<Database>('/data'));}
   setDeleting(null);
  } catch(e) {setError((e as Error).message);setDeleting(null);}
 }
 async function saveAccount(values:Record<string,string>,studentIds:string[]) {
  const body={...values,studentIds};
  if(demo) {
   if(accounts.some(a=>a.email.toLowerCase()===values.email.toLowerCase())) throw new Error('Email already exists.');
   const next=[...accounts,{id:crypto.randomUUID(),name:values.name,email:values.email,role:values.role as Role,studentIds,teacherId:values.teacherId}];
   setAccounts(next);localStorage.setItem('campusly-accounts-v1',JSON.stringify(next));
  } else {await api('/accounts','POST',body);setAccounts(await api<Account[]>('/accounts'));}
  setAccountOpen(false);
 }
 async function saveRegister(date:string,marks:{studentId:string;status:string}[]) {
  if(demo) {
   const full=readDemo();
   const next={...full,attendance:[...full.attendance.filter(a=>a.date!==date||!marks.some(m=>m.studentId===a.studentId)),
    ...marks.map(m=>({id:crypto.randomUUID(),date,...m}))]};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {await api('/attendance/batch','POST',{date,marks});setDb(await api<Database>('/data'));}
 }
 async function saveFeeStructure(values:Record<string,string>,id?:string) {
  if(demo) {
   const full=readDemo();
   if(id&&full.fees.some(f=>f.structureId===id)) {
    const current=full.feeStructures.find(f=>f.id===id);
    if(!current||['classId','academicYear','description','amount','date'].some(k=>current[k]!==values[k])) throw new Error('Only the category can be changed for an item with student records.');
   }
   const row={...values,id:id||crypto.randomUUID()};
   const next={...full,feeStructures:id?full.feeStructures.map(f=>f.id===id?row:f):[...full.feeStructures,row]};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {
   await api('/fee-structures'+(id?'/'+id:''),id?'PUT':'POST',values);
   setDb(await api<Database>('/data'));
  }
 }
 async function removeFeeStructure(id:string) {
  if(demo) {
   const full=readDemo();
   if(full.fees.some(f=>f.structureId===id)) throw new Error('This fee item has student records and cannot be deleted.');
   const next={...full,feeStructures:full.feeStructures.filter(f=>f.id!==id)};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {await api('/fee-structures/'+id,'DELETE');setDb(await api<Database>('/data'));}
 }
 async function saveFeeCategory(name:string,id?:string) {
  if(demo) {
   const full=readDemo();
   if(full.feeCategories.some(c=>c.id!==id&&c.name.toLowerCase()===name.toLowerCase())) throw new Error('This category already exists.');
   const row={id:id||crypto.randomUUID(),name};
   const next={...full,feeCategories:id?full.feeCategories.map(c=>c.id===id?row:c):[...full.feeCategories,row]};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {
   await api('/fee-categories'+(id?'/'+id:''),id?'PUT':'POST',{name});setDb(await api<Database>('/data'));
  }
 }
 async function removeFeeCategory(id:string) {
  if(demo) {
   const full=readDemo();
   if(defaultFeeCategories.some(c=>c.id===id)||full.feeStructures.some(f=>f.categoryId===id)) throw new Error('This category cannot be deleted.');
   const next={...full,feeCategories:full.feeCategories.filter(c=>c.id!==id)};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {await api('/fee-categories/'+id,'DELETE');setDb(await api<Database>('/data'));}
 }
 async function saveClassSubject(classId:string,name:string,id?:string) {
  name=name.trim();
  if(!name||name.length>100) throw new Error('Enter a subject name of up to 100 characters.');
  if(demo) {
   const full=readDemo(), current=full.classSubjects.find(s=>s.id===id);
   if(full.classSubjects.some(s=>s.id!==id&&s.classId===classId&&s.name.toLowerCase()===name.toLowerCase())) throw new Error('This class already has that subject.');
   const row={id:id||crypto.randomUUID(),classId,name};
   const rename=(r:Row)=>current&&r.classId===classId&&r.subject.trim().toLowerCase()===current.name.toLowerCase()?{...r,subject:name}:r;
   const next={...full,classSubjects:id?full.classSubjects.map(s=>s.id===id?row:s):[...full.classSubjects,row],lessons:full.lessons.map(rename),grades:full.grades.map(rename)};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {
   await api('/class-subjects'+(id?'/'+id:''),id?'PUT':'POST',{classId,name});setDb(await api<Database>('/data'));
  }
 }
 async function removeClassSubject(id:string) {
  if(demo) {
   const full=readDemo(), subject=full.classSubjects.find(s=>s.id===id);
   if(subject&&[...full.lessons,...full.grades].some(r=>r.classId===subject.classId&&r.subject.trim().toLowerCase()===subject.name.toLowerCase())) throw new Error('This subject is used in a timetable or grade record.');
   const next={...full,classSubjects:full.classSubjects.filter(s=>s.id!==id)};
   setDb(scopedDemo(next,user!));localStorage.setItem('campusly-data-v1',JSON.stringify(next));
  } else {await api('/class-subjects/'+id,'DELETE');setDb(await api<Database>('/data'));}
 }
 if(publicApply) return <PublicAdmissionForm onBack={()=>{window.history.pushState(null,'','/');setPublicApply(false);}}/>;
 if(!ready) return <div className="loading"><BrandMark/> Loading Campusly…</div>;
 if(!user) return <Login onLogin={u=>{sessionStorage.removeItem('campusly-demo-role');setUser(u);setDemo(false);}}/>;
 const pages=user.role==='admin'?adminPages:user.role==='teacher'?teacherPages:portalPages;
 function goTeacher(id:string,target:'teacherProfile'|'teacherEdit') {
  const path='/teachers/'+encodeURIComponent(id)+(target==='teacherEdit'?'/edit':'');
  if(window.location.pathname!==path) window.history.pushState(null,'',path);
  setSelectedTeacherId(id);setPage(target);setSearch('');setMenu(false);setError('');window.scrollTo(0,0);
 }
 const activeEntity=entities.find(e=>e===page);
 const rows=activeEntity?db[activeEntity].filter(r=>Object.values(r).some(v=>String(v??'').toLowerCase().includes(search.toLowerCase()))):[];
 return <div className={'app-shell '+(sidebarCollapsed&&!mobileNav?'sidebar-collapsed':'')}>
  {menu&&<div className="scrim" onClick={()=>setMenu(false)}/>}
  <aside className={'sidebar '+(menu?'open':'')}>
   <div className="brand side-brand"><BrandMark/><span>Campusly</span><button className="mobile-close icon-button" aria-label="Close navigation" onClick={()=>setMenu(false)}><X size={20}/></button></div>
   <div className="school-switch"><span className="school-icon"><School size={20}/></span><div><b>Oakridge Academy</b><small>School workspace</small></div></div>
   <div className="nav-caption">WORKSPACE</div>
   <nav>{pages.filter(p=>p!=='registration'&&p!=='studentProfile'&&p!=='studentEdit'&&p!=='teacherRegistration'&&p!=='teacherProfile'&&p!=='teacherEdit'&&!(isAcademicSection(p)&&p!=='academicYears')&&!(isFeesSection(p)&&p!=='fees')&&!(isAttendanceSection(p)&&p!=='attendance')&&!(isExamsSection(p)&&p!=='grades')&&!(isHomeworkSection(p)&&p!=='homework')&&!(isLibrarySection(p)&&p!=='library')&&!(isTransportSection(p)&&p!=='transport')&&!(isCommSection(p)&&p!=='communications')&&!(isAdmissionsSection(p)&&p!=='admissions')&&!(isInventorySection(p)&&p!=='inventory')&&!(isSystemSection(p)&&p!=='systemSettings')&&!((user.role==='parent'||user.role==='student')&&isPortalHubSection(p)&&p!=='portalReceipts')).map(p=>{const Icon=icons[p];const hwCanExpand=p==='homework'&&(user.role==='admin'||user.role==='teacher');const exCanExpand=p==='grades'&&(user.role==='admin'||user.role==='teacher');const phCanExpand=(user.role==='parent'||user.role==='student')&&p==='portalReceipts';return <React.Fragment key={p}><div className="nav-group"><button className={'nav-item '+(page===p||(p==='students'&&['registration','studentProfile','studentEdit'].includes(page))||(p==='teachers'&&['teacherRegistration','teacherProfile','teacherEdit'].includes(page))||(p==='academicYears'&&isAcademicSection(page))||(p==='fees'&&user.role==='admin'&&isFeesSection(page))||(p==='attendance'&&user.role==='admin'&&isAttendanceSection(page))||(exCanExpand&&isExamsSection(page))||(hwCanExpand&&isHomeworkSection(page))||(p==='library'&&user.role==='admin'&&isLibrarySection(page))||(p==='transport'&&user.role==='admin'&&isTransportSection(page))||(p==='communications'&&user.role==='admin'&&isCommSection(page))||(p==='admissions'&&user.role==='admin'&&isAdmissionsSection(page))||(p==='inventory'&&user.role==='admin'&&isInventorySection(page))||(p==='systemSettings'&&user.role==='admin'&&isSystemSection(page))||(phCanExpand&&isPortalHubSection(page))?'active':'')} onClick={()=>go(p)}><Icon size={19}/><span>{p==='academicYears'?'Academic':p==='systemSettings'?'System':exCanExpand?'Exams & Grades':phCanExpand?(user.role==='parent'?'Parent Hub':'Student Hub'):p==='portalLeaves'?'Student Leaves':p==='portalMessages'?'Parent Messages':pageLabel(p)}</span></button>
    {p==='systemSettings'&&user.role==='admin'&&<button className="nav-expand" aria-label={systemExpanded?'Collapse System submenu':'Expand System submenu'} aria-expanded={systemExpanded} onClick={()=>setSystemExpanded(v=>!v)}>{systemExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {p==='inventory'&&user.role==='admin'&&<button className="nav-expand" aria-label={inventoryExpanded?'Collapse Inventory submenu':'Expand Inventory submenu'} aria-expanded={inventoryExpanded} onClick={()=>setInventoryExpanded(v=>!v)}>{inventoryExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {p==='admissions'&&user.role==='admin'&&<button className="nav-expand" aria-label={admissionsExpanded?'Collapse Admissions submenu':'Expand Admissions submenu'} aria-expanded={admissionsExpanded} onClick={()=>setAdmissionsExpanded(v=>!v)}>{admissionsExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {p==='students'&&user.role==='admin'&&<button className="nav-expand" aria-label={studentsExpanded?'Collapse Students submenu':'Expand Students submenu'} aria-expanded={studentsExpanded} onClick={()=>setStudentsExpanded(v=>!v)}>{studentsExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {p==='teachers'&&user.role==='admin'&&<button className="nav-expand" aria-label={teachersExpanded?'Collapse Teachers submenu':'Expand Teachers submenu'} aria-expanded={teachersExpanded} onClick={()=>setTeachersExpanded(v=>!v)}>{teachersExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {p==='academicYears'&&user.role==='admin'&&<button className="nav-expand" aria-label={academicExpanded?'Collapse Academic submenu':'Expand Academic submenu'} aria-expanded={academicExpanded} onClick={()=>setAcademicExpanded(v=>!v)}>{academicExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {p==='attendance'&&user.role==='admin'&&<button className="nav-expand" aria-label={attendanceExpanded?'Collapse Attendance submenu':'Expand Attendance submenu'} aria-expanded={attendanceExpanded} onClick={()=>setAttendanceExpanded(v=>!v)}>{attendanceExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {exCanExpand&&<button className="nav-expand" aria-label={examsExpanded?'Collapse Exams submenu':'Expand Exams submenu'} aria-expanded={examsExpanded} onClick={()=>setExamsExpanded(v=>!v)}>{examsExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {hwCanExpand&&<button className="nav-expand" aria-label={homeworkExpanded?'Collapse Homework submenu':'Expand Homework submenu'} aria-expanded={homeworkExpanded} onClick={()=>setHomeworkExpanded(v=>!v)}>{homeworkExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {p==='library'&&user.role==='admin'&&<button className="nav-expand" aria-label={libraryExpanded?'Collapse Library submenu':'Expand Library submenu'} aria-expanded={libraryExpanded} onClick={()=>setLibraryExpanded(v=>!v)}>{libraryExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {p==='transport'&&user.role==='admin'&&<button className="nav-expand" aria-label={transportExpanded?'Collapse Transport submenu':'Expand Transport submenu'} aria-expanded={transportExpanded} onClick={()=>setTransportExpanded(v=>!v)}>{transportExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {p==='communications'&&user.role==='admin'&&<button className="nav-expand" aria-label={commExpanded?'Collapse Communications submenu':'Expand Communications submenu'} aria-expanded={commExpanded} onClick={()=>setCommExpanded(v=>!v)}>{commExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {phCanExpand&&<button className="nav-expand" aria-label={portalHubExpanded?'Collapse Hub submenu':'Expand Hub submenu'} aria-expanded={portalHubExpanded} onClick={()=>setPortalHubExpanded(v=>!v)}>{portalHubExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}
    {p==='fees'&&user.role==='admin'&&<button className="nav-expand" aria-label={feesExpanded?'Collapse Fees submenu':'Expand Fees submenu'} aria-expanded={feesExpanded} onClick={()=>setFeesExpanded(v=>!v)}>{feesExpanded?<ChevronDown size={16}/>:<ChevronRight size={16}/>}</button>}</div>
    {p==='systemSettings'&&user.role==='admin'&&systemExpanded&&<div className="student-subnav">
     {systemSubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {p==='inventory'&&user.role==='admin'&&inventoryExpanded&&<div className="student-subnav">
     {inventorySubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {p==='admissions'&&user.role==='admin'&&admissionsExpanded&&<div className="student-subnav">
     {admissionsSubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {p==='students'&&user.role==='admin'&&studentsExpanded&&<div className="student-subnav">
     <button className={page==='students'?'selected':''} onClick={()=>go('students')}>Student list</button>
     <button className={page==='registration'?'selected':''} onClick={()=>go('registration')}>Registration</button>
    </div>}
    {p==='teachers'&&user.role==='admin'&&teachersExpanded&&<div className="student-subnav">
     <button className={page==='teachers'?'selected':''} onClick={()=>go('teachers')}>Teacher list</button>
     <button className={page==='teacherRegistration'?'selected':''} onClick={()=>go('teacherRegistration')}>Registration</button>
    </div>}
    {p==='academicYears'&&user.role==='admin'&&academicExpanded&&<div className="student-subnav">
     {academicSubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {p==='attendance'&&user.role==='admin'&&attendanceExpanded&&<div className="student-subnav">
     {attendanceSubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {exCanExpand&&examsExpanded&&<div className="student-subnav">
     {examsSubMenu.filter(sub=>pages.includes(sub.page)).map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {hwCanExpand&&homeworkExpanded&&<div className="student-subnav">
     {homeworkSubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {p==='library'&&user.role==='admin'&&libraryExpanded&&<div className="student-subnav">
     {librarySubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {p==='transport'&&user.role==='admin'&&transportExpanded&&<div className="student-subnav">
     {transportSubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {p==='communications'&&user.role==='admin'&&commExpanded&&<div className="student-subnav">
     {commSubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {phCanExpand&&portalHubExpanded&&<div className="student-subnav">
     {portalHubSubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}
    {p==='fees'&&user.role==='admin'&&feesExpanded&&<div className="student-subnav">
     {feesSubMenu.map(sub=><button key={sub.page} className={page===sub.page?'selected':''} onClick={()=>go(sub.page)}>{sub.label}</button>)}
    </div>}</React.Fragment>;})}</nav>
   <div className="sidebar-bottom"><div className="profile"><span className="avatar a0">{initials(user.name)}</span><div><b>{user.name}</b><small>{user.role==='admin'?'School Admin':user.role==='teacher'?'Teacher':user.role==='student'?'Student':'Parent'}</small></div></div>
    <button className="logout" onClick={logout}><LogOut size={17}/> {demo?'Exit demo':'Sign out'}</button></div>
  </aside>
  <div className="workspace">
   <header className="topbar"><div className="crumb"><button className="icon-button menu-button" onClick={toggleSidebar} aria-label={(mobileNav?menu:!sidebarCollapsed)?'Close navigation':'Open navigation'} aria-expanded={mobileNav?menu:!sidebarCollapsed}><Menu size={21}/></button><span>Workspace</span><ChevronRight size={15}/><b>{pageLabel(page)}</b></div>
    <div className="top-meta">{demo&&<span className="demo-pill"><i/> Demo mode</span>}<span className="today"><CalendarDays size={16}/>{new Date().toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'})}</span><span className="avatar a0">{initials(user.name)}</span></div>
   </header>
   <main className="content">
    {error&&<div className="error dismiss">{error}<button className="icon-button" onClick={()=>setError('')}><X size={16}/></button></div>}
    {page==='dashboard'?<Dashboard db={db} user={user} go={go}/>:page==='apiLogs'?<ApiLogs demo={demo}/>:page==='accounts'?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Portal accounts</h1><p>Manage access for school administrators, students and parents.</p></div><button className="primary" onClick={()=>setAccountOpen(true)}><Plus size={18}/> Add account</button></div>
     <AccountDirectory accounts={accounts} db={db}/>
    </>:page==='studentProfile'?<>
     <div className="page-heading"><h1>Student profile</h1><button className="secondary" onClick={()=>go('students')}>Back to students</button></div>
     {dataReady&&selectedStudentId?<StudentProfileModal page key={selectedStudentId} studentId={selectedStudentId} db={db}
      close={()=>go('students')} onEdit={row=>goStudent(row.id,'studentEdit')}
      onChanged={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Loading profile…</div>}
    </>:page==='studentEdit'?<>
     <div className="page-heading"><h1>Edit student</h1><button className="secondary" onClick={()=>goStudent(selectedStudentId,'studentProfile')}>Back to profile</button></div>
     {dataReady?(db.students.find(s=>s.id===selectedStudentId)?<StudentFormModal page key={selectedStudentId} db={db} row={db.students.find(s=>s.id===selectedStudentId)}
      close={()=>go('students')} onSaved={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Student not found.</div>):<div className="panel muted">Loading student…</div>}
    </>:page==='registration'?<>
     <div className="page-heading"><h1>Student registration</h1></div>
     {dataReady?<StudentFormModal page db={db} close={()=>go('students')} onSaved={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Loading registration…</div>}
    </>:page==='students'?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Students</h1><p>Manage school student records.</p></div>
      {user.role==='admin'&&<button className="primary" onClick={()=>demo?setEditing({entity:'students'}):go('registration')}><Plus size={18}/> Add student</button>}</div>
     {dataReady?<StudentList db={db} admin={user.role==='admin'} edit={row=>demo?setEditing({entity:'students',row}):goStudent(row.id,'studentEdit')} remove={row=>setDeleting({entity:'students',row})} viewProfile={demo?undefined:row=>goStudent(row.id,'studentProfile')} openIdCard={demo?undefined:row=>setStudentIdCard(row)}/>:<div className="panel muted">Loading students…</div>}
    </>:page==='teacherProfile'?<>
     <div className="page-heading"><h1>Teacher profile</h1><button className="secondary" onClick={()=>go('teachers')}>Back to teachers</button></div>
     {dataReady&&selectedTeacherId?<TeacherProfileModal page key={selectedTeacherId} teacherId={selectedTeacherId} db={db}
      close={()=>go('teachers')} onEdit={row=>goTeacher(row.id,'teacherEdit')}
      onChanged={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Loading profile…</div>}
    </>:page==='teacherEdit'?<>
     <div className="page-heading"><h1>Edit teacher</h1><button className="secondary" onClick={()=>goTeacher(selectedTeacherId,'teacherProfile')}>Back to profile</button></div>
     {dataReady?(db.teachers.find(t=>t.id===selectedTeacherId)?<TeacherFormModal page key={selectedTeacherId} row={db.teachers.find(t=>t.id===selectedTeacherId)}
      close={()=>go('teachers')} onSaved={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Teacher not found.</div>):<div className="panel muted">Loading teacher…</div>}
    </>:page==='teacherRegistration'?<>
     <div className="page-heading"><h1>Teacher registration</h1></div>
     {dataReady?<TeacherFormModal page close={()=>go('teachers')} onSaved={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Loading registration…</div>}
    </>:page==='teachers'?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Teachers</h1><p>Manage school teacher records.</p></div>
      {user.role==='admin'&&<button className="primary" onClick={()=>demo?setEditing({entity:'teachers'}):go('teacherRegistration')}><Plus size={18}/> Add teacher</button>}</div>
     {dataReady?<TeachersWorkspace db={db} admin={user.role==='admin'} edit={row=>demo?setEditing({entity:'teachers',row}):goTeacher(row.id,'teacherEdit')} remove={row=>setDeleting({entity:'teachers',row})} viewProfile={demo?undefined:row=>goTeacher(row.id,'teacherProfile')} openIdCard={demo?undefined:row=>setEmployeeIdCard(row)}/>:<div className="panel muted">Loading teachers…</div>}
    </>:page==='classes'?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Classes</h1><p>Manage school class records.</p></div>
      {user.role==='admin'&&<button className="primary" onClick={()=>setEditing({entity:'classes'})}><Plus size={18}/> Add class</button>}</div>
     {dataReady?<ClassList rows={db.classes} students={db.students} admin={user.role==='admin'} edit={row=>setEditing({entity:'classes',row})} remove={row=>setDeleting({entity:'classes',row})}/>:<div className="panel muted">Loading classes…</div>}
    </>:page==='academicYears'?<AcademicYearsSection db={db} go={go}/>:
     page==='academicSubjects'?<AcademicSubjectsSection db={db} saveClassSubject={saveClassSubject} removeClassSubject={removeClassSubject} onDataChanged={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:
     page==='academicSyllabus'?<AcademicSyllabusSection db={db}/>:
     page==='academicCalendar'?<AcademicCalendarSection/>:
     page==='academicSubstitutes'?<AcademicSubstitutesSection db={db}/>:
     page==='attendance'?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>Attendance</h1><p>{user.role==='admin'||user.role==='teacher'?'Manage class attendance records.':'View your attendance records.'}</p></div>
     </div>
     {dataReady?<AttendanceWorkspace db={db} canMark={user.role==='admin'||user.role==='teacher'} save={saveRegister} edit={row=>setEditing({entity:'attendance',row})} remove={row=>setDeleting({entity:'attendance',row})}/>:<div className="panel muted">Loading attendance…</div>}
    </>:page==='attendanceStaff'?<>
     {dataReady?<StaffAttendanceSection db={db}/>:<div className="panel muted">Loading staff attendance…</div>}
    </>:page==='attendanceCorrections'?<>
     {dataReady?<AttendanceCorrectionsSection db={db} onDataChanged={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Loading corrections…</div>}
    </>:page==='attendanceReports'?<>
     {dataReady?<AttendanceReportsSection db={db}/>:<div className="panel muted">Loading reports &amp; alerts…</div>}
    </>:page==='attendanceDevices'?<>
     {dataReady?<AttendanceDevicesSection db={db} onDataChanged={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Loading QR &amp; biometric…</div>}
    </>:page==='fees'?<>
     {dataReady?<FeeReport db={db} user={user} saveStructure={saveFeeStructure} removeStructure={removeFeeStructure}
      saveFee={(v,id)=>saveRecord('fees',v,id)} saveCategory={saveFeeCategory} removeCategory={removeFeeCategory}/>:<div className="panel muted">Loading fees…</div>}
    </>:page==='feePayments'?<>
     {dataReady?<FeePaymentsSection db={db} onDataChanged={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Loading fee payments…</div>}
    </>:page==='feeAdjustments'?<>
     {dataReady?<FeeAdjustmentsSection db={db}/>:<div className="panel muted">Loading installments &amp; fines…</div>}
    </>:page==='feeRefunds'?<>
     {dataReady?<FeeRefundsSection db={db} onDataChanged={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Loading refunds…</div>}
    </>:page==='feeReports'?<>
     {dataReady?<FeeReportsSection db={db}/>:<div className="panel muted">Loading fee reports…</div>}
    </>:page==='lessons'?<>
     {dataReady?<Timetable db={db} user={user} save={(v,id)=>saveRecord('lessons',v,id)} remove={row=>setDeleting({entity:'lessons',row})}
      saveSubject={saveClassSubject} removeSubject={removeClassSubject}/>:<div className="panel muted">Loading timetable…</div>}
    </>:page==='grades'?<>
     {dataReady?<GradeReport db={db} user={user} add={defaults=>setEditing({entity:'grades',defaults})}
      edit={row=>setEditing({entity:'grades',row})} remove={row=>setDeleting({entity:'grades',row})}/>:<div className="panel muted">Loading grades…</div>}
    </>:page==='examManage'?<>
     {dataReady?<ExamManagementSection db={db}/>:<div className="panel muted">Loading exams…</div>}
    </>:page==='examMarks'?<>
     {dataReady?<MarksEntrySection db={db}/>:<div className="panel muted">Loading marks entry…</div>}
    </>:page==='examResults'?<>
     {dataReady?<ExamResultsSection db={db}/>:<div className="panel muted">Loading exam results…</div>}
    </>:page==='examAnalytics'?<>
     {dataReady?<PerformanceAnalysisSection db={db}/>:<div className="panel muted">Loading analytics…</div>}
    </>:page==='homework'?<>
     {dataReady?<HomeworkListSection db={db} user={user}/>:<div className="panel muted">Loading homework…</div>}
    </>:page==='homeworkSubmissions'?<>
     {dataReady?<HomeworkSubmissionsSection db={db}/>:<div className="panel muted">Loading submissions…</div>}
    </>:page==='homeworkReports'?<>
     {dataReady?<HomeworkReportsSection db={db}/>:<div className="panel muted">Loading pending homework reports…</div>}
    </>:page==='library'?<>
     {dataReady?<LibraryBooksSection user={user}/>:<div className="panel muted">Loading library…</div>}
    </>:page==='libraryCirculation'?<>
     {dataReady?<LibraryCirculationSection db={db}/>:<div className="panel muted">Loading circulation…</div>}
    </>:page==='libraryCards'?<>
     {dataReady?<LibraryCardsSection db={db}/>:<div className="panel muted">Loading library cards…</div>}
    </>:page==='libraryReports'?<>
     {dataReady?<LibraryReportsSection/>:<div className="panel muted">Loading library reports…</div>}
    </>:page==='transport'?<>
     {dataReady?<TransportFleetSection user={user}/>:<div className="panel muted">Loading transport…</div>}
    </>:page==='transportRoutes'?<>
     {dataReady?<TransportRoutesSection/>:<div className="panel muted">Loading routes…</div>}
    </>:page==='transportAssignments'?<>
     {dataReady?<TransportAssignmentsSection db={db}/>:<div className="panel muted">Loading assignments…</div>}
    </>:page==='transportTracking'?<>
     {dataReady?<TransportTrackingSection/>:<div className="panel muted">Loading GPS tracking…</div>}
    </>:page==='portalReceipts'?<>
     {dataReady?<PortalReceiptsSection db={db}/>:<div className="panel muted">Loading receipts &amp; results…</div>}
    </>:page==='portalNotifications'?<>
     {dataReady?<PortalNotificationsSection/>:<div className="panel muted">Loading notifications…</div>}
    </>:page==='portalLeaves'?<>
     {dataReady?<PortalLeavesSection db={db} user={user}/>:<div className="panel muted">Loading leave requests…</div>}
    </>:page==='portalMessages'?<>
     {dataReady?<PortalMessagesSection db={db} user={user}/>:<div className="panel muted">Loading messages…</div>}
    </>:page==='materials'?<>
     {dataReady?<StudyMaterialsSection db={db} user={user}/>:<div className="panel muted">Loading study materials…</div>}
    </>:page==='teacherMy'?<>
     {dataReady?<TeacherPortalSection db={db}/>:<div className="panel muted">Loading teacher portal…</div>}
    </>:page==='communications'?<>
     {dataReady?<CommunicationsHubSection db={db} go={go as never}/>:<div className="panel muted">Loading communications…</div>}
    </>:page==='communicationsBulk'?<>
     {dataReady?<CommunicationsBulkSection db={db}/>:<div className="panel muted">Loading bulk campaigns…</div>}
    </>:page==='admissions'?<>
     {dataReady?<AdmissionsListSection db={db} onDataChanged={async()=>{if(!demo) setDb(await api<Database>('/data'));}}/>:<div className="panel muted">Loading enquiries…</div>}
    </>:page==='admissionsReports'?<>
     {dataReady?<AdmissionsReportsSection/>:<div className="panel muted">Loading admission reports…</div>}
    </>:page==='inventory'?<>
     {dataReady?<InventoryItemsSection/>:<div className="panel muted">Loading inventory…</div>}
    </>:page==='inventoryProcurement'?<>
     {dataReady?<InventoryProcurementSection/>:<div className="panel muted">Loading suppliers &amp; orders…</div>}
    </>:page==='inventoryReports'?<>
     {dataReady?<InventoryReportsSection/>:<div className="panel muted">Loading inventory reports…</div>}
    </>:page==='reports'?<>
     {dataReady?<ReportsHubSection go={go as never}/>:<div className="panel muted">Loading analytics…</div>}
    </>:page==='systemSettings'?<>
     {dataReady?<SystemSettingsSection go={go as never}/>:<div className="panel muted">Loading system settings…</div>}
    </>:page==='systemSecurity'?<>
     {dataReady?<SystemSecuritySection go={go as never}/>:<div className="panel muted">Loading roles &amp; security…</div>}
    </>:page==='systemLogs'?<>
     {dataReady?<SystemLogsSection go={go as never}/>:<div className="panel muted">Loading logs…</div>}
    </>:activeEntity?<>
     <div className="page-heading"><div><div className="eyebrow"><span/> SCHOOL WORKSPACE</div><h1>{labels[activeEntity]}</h1><p>{user.role==='admin'?'Manage school '+labels[activeEntity].toLowerCase()+' records.':'View your '+labels[activeEntity].toLowerCase()+' records.'}</p></div>
      {user.role==='admin'&&<div className="heading-actions"><button className="primary" onClick={()=>setEditing({entity:activeEntity})}><Plus size={18}/> Add {singular(activeEntity)}</button></div>}</div>
     <section className="panel table-panel"><div className="list-toolbar"><div className="search-box"><Search size={18}/><input placeholder={'Search '+labels[activeEntity].toLowerCase()+'…'} value={search} onChange={e=>setSearch(e.target.value)}/></div><span className="muted">{rows.length} records</span></div>
      <div className="table-scroll"><table><thead><tr>{fields[activeEntity].map(f=><th key={f.key}>{f.label}</th>)}{user.role==='admin'&&<th>Actions</th>}</tr></thead><tbody>{rows.map(r=><tr key={r.id}>{fields[activeEntity].map(f=><td key={f.key}>
       {f.ref?(f.ref==='classes'?className(db,r[f.key]):db[f.ref].find(x=>x.id===r[f.key])?.name||'—'):
       f.key==='status'?<span className={'badge '+r[f.key].toLowerCase()}>{r[f.key]}</span>:
       f.type==='date'?displayDate(r[f.key]):
       r[f.key]}
      </td>)}{user.role==='admin'&&<td><div className="actions"><button className="icon-button" aria-label="Edit record" onClick={()=>setEditing({entity:activeEntity,row:r})}><Pencil size={16}/></button><button className="icon-button danger" aria-label="Delete record" onClick={()=>setDeleting({entity:activeEntity,row:r})}><Trash2 size={16}/></button></div></td>}</tr>)}</tbody></table>
       {!rows.length&&<div className="empty">No records found.</div>}</div>
     </section>
    </>:null}
   </main>
  </div>
  {editing&&<RecordModal entity={editing.entity} row={editing.row} defaults={editing.defaults} db={db} close={()=>setEditing(null)} save={saveRecord}/>}
  {deleting&&<Modal title="Delete record?" close={()=>setDeleting(null)}><p className="muted">This will permanently delete the record and any dependent records.</p><div className="modal-actions"><button className="secondary" onClick={()=>setDeleting(null)}>Cancel</button><button className="delete-button" onClick={deleteRecord}>Delete record</button></div></Modal>}
  {accountOpen&&<AccountModal db={db} close={()=>setAccountOpen(false)} save={saveAccount} demo={demo}/>}
  {studentIdCard&&<StudentIdCard student={studentIdCard} db={db} close={()=>setStudentIdCard(null)}/>}
  {employeeIdCard&&<EmployeeIdCard teacher={employeeIdCard} close={()=>setEmployeeIdCard(null)}/>}
 </div>;
}
function singular(e:Entity) { return ({students:'student',teachers:'teacher',classes:'class',attendance:'attendance record',grades:'grade',fees:'fee',lessons:'lesson',announcements:'announcement'})[e]; }
function Modal({title,close,children}:{title:string;close:()=>void;children:React.ReactNode}) {
 useEffect(()=>{const fn=(e:KeyboardEvent)=>{if(e.key==='Escape') close();};window.addEventListener('keydown',fn);return()=>window.removeEventListener('keydown',fn);},[close]);
 return <div className="modal-overlay" onMouseDown={close}><section className="modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={e=>e.stopPropagation()}><div className="modal-heading"><h2>{title}</h2><button className="icon-button" onClick={close} aria-label="Close"><X size={20}/></button></div>{children}</section></div>;
}
function RecordModal({entity,row,defaults,db,close,save}:{entity:Entity;row?:Row;defaults?:Record<string,string>;db:Database;close:()=>void;save:(e:Entity,v:Record<string,string>,id?:string)=>Promise<void>}) {
 const [values,setValues]=useState<Record<string,string>>(()=>{
  const initial=Object.fromEntries(fields[entity].map(f=>[f.key,row?.[f.key]||defaults?.[f.key]|| (f.key==='academicYear'?academicYear():f.type==='date'?dateKey():f.type==='time'?'09:00':f.options?.[0]||'')]));
  if(entity==='grades'&&initial.subject) initial.subject=db.classSubjects.find(s=>s.classId===initial.classId&&s.name.toLowerCase()===initial.subject.trim().toLowerCase())?.name||'';
  return initial;
 });
 function change(key:string,value:string) {
  setValues(v=>{
   const next={...v,[key]:value};
   if(entity==='grades'&&key==='studentId') next.classId=db.students.find(s=>s.id===value)?.classId||'';
   if(entity==='grades'&&key==='classId'&&db.students.find(s=>s.id===v.studentId)?.classId!==value) next.studentId='';
   if(entity==='grades'&&next.classId!==v.classId&&!db.classSubjects.some(s=>s.classId===next.classId&&s.name===v.subject)) next.subject='';
   return next;
  });
 }
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent) {e.preventDefault();setBusy(true);try {await save(entity,values,row?.id);} catch(e) {setError((e as Error).message);} finally {setBusy(false);} }
 return <Modal title={(row?'Edit ':'Add ')+singular(entity)} close={close}><form className="record-form" onSubmit={submit}>
  {fields[entity].map(f=><label key={f.key}>{f.label}
   {entity==='grades'&&f.key==='subject'?<select required value={values.subject} onChange={e=>change('subject',e.target.value)}>
    <option value="">Select class subject</option>{db.classSubjects.filter(s=>s.classId===values.classId).sort((a,b)=>a.name.localeCompare(b.name)).map(s=><option key={s.id} value={s.name}>{s.name}</option>)}
   </select>:f.key==='academicYear'?<select required value={academicYearOptions([values[f.key]]).includes(values[f.key])?values[f.key]:''} onChange={e=>change(f.key,e.target.value)}>
    <option value="" disabled>Select academic year</option>
    {academicYearOptions([values[f.key],...db.grades.map(g=>g.academicYear)]).map(y=><option key={y} value={y}>{y}</option>)}</select>:
    f.ref||f.options?<select required value={values[f.key]} onChange={e=>change(f.key,e.target.value)}><option value="">Select {f.label.toLowerCase()}</option>
    {f.ref?(entity==='grades'&&f.key==='studentId'&&values.classId?db.students.filter(s=>s.classId===values.classId||s.id===values.studentId):db[f.ref]).map(r=><option key={r.id} value={r.id}>{f.ref==='classes'?className(db,r.id):r.name}</option>):f.options?.map(o=><option key={o}>{o}</option>)}</select>:
    f.type==='textarea'?<textarea required value={values[f.key]} onChange={e=>setValues({...values,[f.key]:e.target.value})}/>:
    <input required type={f.type||'text'} min={f.type==='number'?0:undefined} step={f.type==='number'?'any':undefined} value={values[f.key]} onChange={e=>change(f.key,e.target.value)}/>}
  </label>)}
  {error&&<div className="error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}><Check size={17}/> Save record</button></div>
 </form></Modal>;
}
function AccountModal({db,close,save,demo}:{db:Database;close:()=>void;save:(v:Record<string,string>,ids:string[])=>Promise<void>;demo:boolean}) {
 const [v,setV]=useState({name:'',email:'',password:'',role:'student',teacherId:''}), [ids,setIds]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function submit(e:FormEvent) {e.preventDefault();if((v.role==='student'||v.role==='parent')&&(!ids.length||v.role==='student'&&ids.length!==1)){setError('Select linked students.');return;}setBusy(true);try{await save(v,ids);}catch(e){setError((e as Error).message);}finally{setBusy(false);} }
 return <Modal title="Add portal account" close={close}><form className="record-form" onSubmit={submit}>
  {(['name','email','password'] as const).map(k=><label key={k}>{k[0].toUpperCase()+k.slice(1)}<input required type={k==='password'?'password':k==='email'?'email':'text'} minLength={k==='password'?8:undefined} value={v[k]} onChange={e=>setV({...v,[k]:e.target.value})}/></label>)}
  <label>Portal<select value={v.role} onChange={e=>{setV({...v,role:e.target.value,teacherId:''});setIds([]);}}>{['admin','teacher','student','parent'].map(r=><option key={r}>{r}</option>)}</select></label>
  {v.role==='teacher'&&<label>Linked teacher<select required value={v.teacherId} onChange={e=>setV({...v,teacherId:e.target.value})}><option value="">Select teacher</option>{db.teachers.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
  {(v.role==='student'||v.role==='parent')&&<label>Linked student{v.role==='parent'?'s':''}<select required multiple={v.role==='parent'} value={v.role==='parent'?ids:ids[0]||''} onChange={e=>setIds(Array.from(e.target.selectedOptions).map(o=>o.value).filter(Boolean))}>
   {v.role==='student'&&<option value="">Select student</option>}{db.students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
  {demo&&<small className="muted">Demo accounts are local examples and cannot sign in to the server.</small>}
  {error&&<div className="error">{error}</div>}<div className="modal-actions"><button type="button" className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy}>Create account</button></div>
 </form></Modal>;
}
createRoot(document.getElementById('root')!).render(<App/>);
