import { useState, type FormEvent } from 'react';
import { ArrowRight, GraduationCap, LockKeyhole, Mail, ShieldCheck, UsersRound, BookOpen, Eye, EyeOff, Sparkles, Presentation } from 'lucide-react';
import { BrandMark, SchoolArt } from './SchoolArt';
import type { Role, User } from '../shared/model';
import { demoUsers } from '../shared/seed';
import { api } from './api';
const portals = [
 {role:'admin' as Role, label:'School Admin', icon:ShieldCheck},
 {role:'teacher' as Role, label:'Teacher', icon:Presentation},
 {role:'student' as Role, label:'Student', icon:GraduationCap},
 {role:'parent' as Role, label:'Parent', icon:UsersRound}
];
export function Login({onLogin,onDemo}: {onLogin:(u:User)=>void;onDemo:(u:User)=>void}) {
 const [role,setRole]=useState<Role>('admin'), [email,setEmail]=useState(''), [password,setPassword]=useState('');
 const [show,setShow]=useState(false), [error,setError]=useState(''), [busy,setBusy]=useState(false);
 async function submit(e:FormEvent) {
  e.preventDefault(); setBusy(true); setError('');
  try { onLogin(await api<User>('/login','POST',{email,password,role})); }
  catch(e) { setError(e instanceof Error?e.message:'Unable to sign in.'); } finally {setBusy(false);}
 }
 return <main className="login-page">
  <header className="login-header"><div className="brand"><BrandMark/><span>Campusly</span></div><div className="header-note"><span className="live-dot"/> School Management Portal</div></header>
  <div className="login-layout">
   <section className="welcome-panel">
    <div className="welcome-copy"><div className="eyebrow light"><span/> CAMPUS WORKSPACE</div>
     <h1>Every school day,<br/><em>connected.</em></h1>
     <p>A shared space for schools, students, and families to stay on top of learning.</p>
    </div>
    <SchoolArt/>
    <div className="welcome-footer"><span className="welcome-icon"><BookOpen size={19}/></span><div><strong>One school workspace</strong><small>Attendance, academics and school life</small></div></div>
   </section>
   <section className="login-card">
    <div className="eyebrow"><span/> PORTAL ACCESS</div>
    <h2>Welcome back</h2><p className="muted intro">Select your portal to sign in to Campusly.</p>
    <div className="portal-options" aria-label="Choose your portal">{portals.map(({role:r,label,icon:Icon})=><button key={r} className={'portal-option '+(role===r?'selected':'')} onClick={()=>{setRole(r);setError('');}}><Icon size={22}/><span>{label}</span></button>)}</div>
    <form onSubmit={submit} className="login-form">
     <label>Email address<div className="input-wrap"><Mail size={18}/><input type="email" required placeholder="you@school.edu" value={email} onChange={e=>setEmail(e.target.value)}/></div></label>
     <label>Password<div className="input-wrap"><LockKeyhole size={18}/><input type={show?'text':'password'} required placeholder="Enter your password" value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="icon-button" aria-label={show?'Hide password':'Show password'} onClick={()=>setShow(!show)}>{show?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></label>
     {error&&<div className="error">{error}</div>}
     <button className="primary sign-in" disabled={busy}>{busy?'Signing in…':'Sign in to portal'} <ArrowRight size={18}/></button>
    </form>
    <div className="demo-divider"><span/>or explore<span/></div>
    <button className="demo-button" onClick={()=>onDemo(demoUsers[role])}><Sparkles size={17}/> Explore {portals.find(p=>p.role===role)?.label} demo <ArrowRight size={16}/></button>
   </section>
  </div>
  <footer className="login-footer"><span>© {new Date().getFullYear()} Campusly</span><span>School management workspace</span></footer>
 </main>;
}
