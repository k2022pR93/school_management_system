import { academicYear, dateKey, type Row } from './model';
export const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
export function shiftDate(value:string,days:number) {
 const d=new Date(value+'T12:00:00');d.setDate(d.getDate()+days);return dateKey(d);
}
export function weekday(value:string) {
 const day=new Date(value+'T12:00:00').getDay();return day===0?7:day;
}
export function monday(value:string) {return shiftDate(value,1-weekday(value));}
export function yearStart(year:string) {return year.slice(0,4)+'-07-01';}
export function yearEnd(year:string) {return year.slice(5,9)+'-06-30';}
export function lessonDate(year:string,day:number,week:string) {
 const date=shiftDate(week,day-1);
 if(academicYear(date)===year) return date;
 const first=yearStart(year);
 return shiftDate(first,(day-weekday(first)+7)%7);
}
export function lessonsForDay(rows:Row[],year:string,classId:string,day:number) {
 return rows.filter(r=>r.classId===classId&&academicYear(r.date)===year&&weekday(r.date)===day)
  .sort((a,b)=>a.time.localeCompare(b.time)||a.subject.localeCompare(b.subject));
}
