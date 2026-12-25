import { gradeSummary, type Row } from '../shared/model';
export async function downloadReport(report:{student:string;className:string;year:string;rows:Row[]}) {
 const {jsPDF}=await import('jspdf');
 const pdf=new jsPDF({unit:'mm',format:'a4'});
 const width=210, left=17, right=193;
 let y=0;
 function heading(continued=false) {
  pdf.setFillColor(25,62,51);pdf.rect(0,0,width,continued?20:34,'F');
  pdf.setTextColor(255,255,255);pdf.setFont('helvetica','bold');pdf.setFontSize(continued?13:20);
  pdf.text('Oakridge Academy',left,continued?13:15);
  if(!continued){pdf.setFont('helvetica','normal');pdf.setFontSize(10);pdf.text('Student academic report card',left,24);}
  pdf.setTextColor(32,52,43);y=continued?29:44;
 }
 function space(height:number) {if(y+height>274){pdf.addPage();heading(true);}}
 function text(value:string,x:number,size=10,bold=false) {
  pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);pdf.text(value,x,y);
 }
 heading();
 pdf.setFontSize(16);pdf.setFont('helvetica','bold');
 const nameLines=pdf.splitTextToSize(report.student,176) as string[];
 pdf.text(nameLines,left,y);y+=nameLines.length*7+2;
 text('Class: '+report.className+'     Academic year: '+report.year,left,10);y+=9;
 const total=gradeSummary(report.rows);
 pdf.setFillColor(231,240,226);pdf.roundedRect(left,y,right-left,22,2,2,'F');y+=8;
 text('Total marks: '+total.obtained+' / '+total.maximum,left+4,10,true);
 text('Percentage: '+total.percentage+'%',85,10,true);text('Grade: '+total.grade,154,10,true);y+=21;
 const groups=Array.from(new Set(report.rows.map(r=>JSON.stringify([r.assessmentType,r.assessmentName]))));
 for(const group of groups) {
  const [type,name]=JSON.parse(group) as string[];
  const rows=report.rows.filter(r=>JSON.stringify([r.assessmentType,r.assessmentName])===group);
  const subtotal=gradeSummary(rows);
  space(25);text(type==='Unspecified'?name:type+' - '+name,left,13,true);y+=7;
  function tableHead() {
   pdf.setFillColor(239,244,236);pdf.rect(left,y-4,right-left,8,'F');
   text('Subject',left+2,9,true);text('Obtained',119,9,true);text('Maximum',151,9,true);text('%',183,9,true);y+=9;
  }
  tableHead();
  for(const row of rows) {
   const lines=pdf.splitTextToSize(row.subject,94) as string[];
   const h=Math.max(7,lines.length*5+2);
   if(y+h>274){pdf.addPage();heading(true);tableHead();}
   pdf.setFont('helvetica','normal');pdf.setFontSize(10);pdf.text(lines,left+2,y);
   text(row.score,119);text(row.total,151);text(String(Math.round(Number(row.score)/Number(row.total)*1000)/10),181);
   y+=h;pdf.setDrawColor(222,229,220);pdf.line(left,y-4,right,y-4);
  }
  space(12);text('Assessment total: '+subtotal.obtained+' / '+subtotal.maximum+'  ('+subtotal.percentage+'%)',left,10,true);y+=12;
 }
 space(12);text('Grade scale: A 90+, B 80+, C 70+, D 60+, F below 60%.',left,9);
 const pages=pdf.getNumberOfPages();
 for(let i=1;i<=pages;i++){pdf.setPage(i);pdf.setFontSize(9);pdf.setTextColor(100,115,105);pdf.text('Campusly | Page '+i+' of '+pages,left,287);}
 const safe=report.student.replace(/[^a-zA-Z0-9]+/g,'-').replace(/^-|-$/g,'')||'student';
 pdf.save(safe+'-result-'+report.year+'.pdf');
}
