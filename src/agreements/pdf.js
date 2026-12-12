import {AGREEMENT_TITLE,AGREEMENT_VERSION,AGREEMENT_DOCUMENT_SHA256,AGREEMENT_SOURCE_TEXT} from './template.js';

// Helvetica/WinAnsi helpers. The agreement contains a few typographic characters from
// the published document; these are mapped to WinAnsi octal escapes so they render reliably.
const WINANSI=new Map([
  ['’','\\222'],['‘','\\221'],['“','\\223'],['”','\\224'],['–','\\226'],['—','\\227'],['●','\\225'],['…','\\205']
]);
const esc=s=>{
  const base=String(s??'').replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)');
  return base.split('').map(ch=>WINANSI.get(ch)??(/[\x20-\x7E]/.test(ch)?ch:'?')).join('');
};
function wrap(text,max=91){const words=String(text||'').split(/\s+/).filter(Boolean),lines=[];let line='';for(const w of words){const next=line?`${line} ${w}`:w;if(next.length>max&&line){lines.push(line);line=w;}else line=next;}if(line)lines.push(line);return lines.length?lines:[''];}
function buildPdf(pages){const objs=[];const add=s=>(objs.push(s),objs.length);const f1=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');const f2=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');const streams=pages.map(c=>add(`<< /Length ${Buffer.byteLength(c)} >>\nstream\n${c}\nendstream`));const pageNos=[];const pagesNo=2+streams.length+pages.length+1;for(const st of streams)pageNos.push(add(`<< /Type /Page /Parent ${pagesNo} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /MediaBox [0 0 595 842] /Contents ${st} 0 R >>`));const pagesObj=add(`<< /Type /Pages /Kids [${pageNos.map(x=>`${x} 0 R`).join(' ')}] /Count ${pageNos.length} >>`);const catalog=add(`<< /Type /Catalog /Pages ${pagesObj} 0 R >>`);let pdf='%PDF-1.4\n';const offs=[0];objs.forEach((o,i)=>{offs.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;});const x=Buffer.byteLength(pdf);pdf+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+offs.slice(1).map(o=>`${String(o).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size ${objs.length+1} /Root ${catalog} 0 R >>\nstartxref\n${x}\n%%EOF`;return Buffer.from(pdf);}

function filledAgreementSource(details){
  const parentFull=`${details.parentName||''} ${details.parentSurname||''}`.trim()||'Not specified';
  const childName=details.childName||'Not specified';
  const childSurname=details.childSurname||'Not specified';
  const school=details.school||'Not specified';
  const cell=details.cellNumber||'Not specified';
  const email=details.email||'Not specified';
  const pkg=details.packageName||'Not specified';
  const subjects=details.subjects||'Not specified';
  const resource=details.resourceOption||'Not specified';
  const prefs=Array.isArray(details.tutoringPreferences)?details.tutoringPreferences:[];
  const hasPref=(...needles)=>prefs.some(p=>needles.some(n=>String(p).toLowerCase().includes(n)));
  return AGREEMENT_SOURCE_TEXT
    .replace('Please select an option from the above: ____________________________________________',`Please select an option from the above: ${resource}`)
    .replace('Tutoring online',`Tutoring online${hasPref('online')?' [SELECTED]':''}`)
    .replace('Tutoring at Home',`Tutoring at Home${hasPref('home')?' [SELECTED]':''}`)
    .replace('Tutoring at the Bedfordview Premises',`Tutoring at the Bedfordview Premises${hasPref('bedfordview','premises')?' [SELECTED]':''}`)
    .replace('Please indicate your selected package:_____________________________________',`Please indicate your selected package: ${pkg}`)
    .replace('Subjects to be tutored: __________________________________________________',`Subjects to be tutored: ${subjects}`)
    .replace('I ____________________________acknowledge and agree to the terms and conditions stated above.',`I ${parentFull} acknowledge and agree to the terms and conditions stated above.`)
    .replace('Child’s Name: _____________________________________',`Child’s Name: ${childName}`)
    .replace('Surname: _________________________________________',`Surname: ${childSurname}`)
    .replace('School: __________________________________________',`School: ${school}`)
    .replace('Parent Name:_____________________________________',`Parent Name: ${details.parentName||'Not specified'}`)
    .replace('Parent Surname:___________________________________',`Parent Surname: ${details.parentSurname||'Not specified'}`)
    .replace('Cell number: ______________________________________',`Cell number: ${cell}`)
    .replace('E-mail address:____________________________________',`E-mail address: ${email}`);
}

export function generateSignedAgreementPdf({details,signature,signedAt,evidenceSha256,agreementId}){
  const C={charcoal:'0.14 0.14 0.16',muted:'0.42 0.42 0.46',red:'0.68 0.15 0.12',light:'0.965 0.956 0.952',line:'0.88 0.86 0.85',white:'1 1 1',green:'0.16 0.43 0.22'};
  const pages=[];let ops=[],y=0,pageNo=0;
  const txt=(x,yy,text,{size=9.2,bold=false,color=C.charcoal}={})=>ops.push('BT',`${color} rg`,`/${bold?'F2':'F1'} ${size} Tf`,`${x} ${yy} Td`,`(${esc(text)}) Tj`,'ET');
  const rect=(x,yy,w,h,{fill=null,stroke=null,width=1}={})=>{if(fill)ops.push(`${fill} rg`,`${x} ${yy} ${w} ${h} re f`);if(stroke)ops.push(`${stroke} RG`,`${width} w`,`${x} ${yy} ${w} ${h} re S`);};
  const line=(x1,y1,x2,y2,color=C.line,width=.8)=>ops.push(`${color} RG`,`${width} w`,`${x1} ${y1} m ${x2} ${y2} l S`);
  const header=()=>{pageNo++;ops=[];rect(0,0,595,842,{fill:C.white});txt(48,808,'TARGET',{size:11,bold:true});txt(95,808,'TUTORS',{size:11,bold:true,color:C.red});txt(48,785,AGREEMENT_TITLE,{size:18,bold:true});txt(48,765,`Signed agreement | Version ${AGREEMENT_VERSION}`,{size:8.5,color:C.muted});line(48,752,547,752,C.red,1.6);y=730;};
  const footer=()=>{line(48,45,547,45,C.line,.7);txt(48,29,`Original signed record | Agreement ID ${agreementId}`,{size:7.2,color:C.muted});txt(48,18,`Document fingerprint: ${AGREEMENT_DOCUMENT_SHA256}`,{size:6.4,color:C.muted});txt(508,29,`Page ${pageNo}`,{size:7.2,color:C.muted});};
  const flush=()=>{footer();pages.push(ops.join('\n'));header();};
  const ensure=n=>{if(y-n<68)flush();};
  const paragraph=text=>{if(String(text).startsWith('Child’s Name:'))ensure(190);const bullet=String(text).startsWith('● ');const numbered=/^(?:\d+\.|[abc]\))\s/.test(String(text));const heading=/^(?:Fees for Resources|WHO ARE WE\?|Subjects we offer tutoring in:|Online Tutoring Option:|Tutoring preferences|I agree to the following terms and conditions stipulated below:)$/.test(String(text));const label=/^(?:1\. Scheduling Lessons:|2\. Admin Fee:|3\. Resources:|4\. Packages:|1\. Scheduling of Lessons:|2\. Tutor Responsibilities:|3\. Student\/Parent responsibilities:|4\. Payment Information:|3 Discounts:)/.test(String(text));const lines=wrap(text,bullet?82:91);const lead=12.5;ensure(lines.length*lead+(heading||label?18:8));if(heading){txt(48,y,text,{size:11.5,bold:true,color:C.red});y-=20;return;}if(label){for(let i=0;i<lines.length;i++){txt(i===0?48:48,y,lines[i],{size:9.5,bold:i===0});y-=lead;}y-=5;return;}for(const l of lines){txt(bullet?62:48,y,l,{size:9.1});y-=lead;}y-=numbered?2:5;};
  header();
  for(const block of filledAgreementSource(details).split(/\n\n+/)){const trimmed=block.trim();if(!trimmed)continue;for(const lineText of trimmed.split(/\n/)){paragraph(lineText.trim());}}
  // Electronic completion record is deliberately separate from the verbatim agreement body.
  ensure(420);rect(48,y-24,499,30,{fill:C.light});rect(48,y-24,4,30,{fill:C.red});txt(62,y-14,'Electronic completion record',{size:11.5,bold:true});y-=42;
  const rows=[['Parent / Guardian',`${details.parentName} ${details.parentSurname}`],['Email',details.email],['Cell number',details.cellNumber],['Child',`${details.childName} ${details.childSurname}`],['School',details.school],['Grade',details.grade||'Not specified'],['Selected package',details.packageName||'Not specified'],['Subjects',details.subjects||'Not specified'],['Resource option',details.resourceOption||'Not specified'],['Tutoring preference',(details.tutoringPreferences||[]).join(', ')||'Not specified']];
  for(const [k,v] of rows){ensure(42);const valueLines=wrap(v,58);txt(58,y,k,{size:8.2,bold:true,color:C.muted});for(const [i,l] of valueLines.entries())txt(190,y-i*11,l,{size:8.8});y-=Math.max(26,valueLines.length*11+10);}
  ensure(250);txt(48,y-6,'Electronic acceptance',{size:11.5,bold:true,color:C.red});y-=27;for(const l of wrap(`I, ${details.parentName} ${details.parentSurname}, acknowledge and agree to the terms and conditions stated above.`,86)){txt(48,y,l,{size:9.2});y-=12.5;}y-=3;txt(48,y,`Signed at: ${new Date(signedAt).toISOString()}`,{size:8.5,color:C.muted});y-=14;txt(48,y,`Signature evidence SHA-256: ${evidenceSha256}`,{size:7.2,color:C.muted});y-=24;txt(48,y,'Signature:',{size:9,bold:true});y-=10;
  // Signature strokes are flattened into the page content (no AcroForm/fillable fields).
  const sx=62,sy=Math.max(82,y-92),sw=250,sh=72;ops.push('q','1.5 w','0.14 0.14 0.16 RG');for(const stroke of signature?.strokes||[]){if(stroke.length<2)continue;const first=stroke[0];ops.push(`${(sx+first.x*sw).toFixed(2)} ${(sy+(1-first.y)*sh).toFixed(2)} m`);for(const p of stroke.slice(1))ops.push(`${(sx+p.x*sw).toFixed(2)} ${(sy+(1-p.y)*sh).toFixed(2)} l`);ops.push('S');}ops.push('Q');line(58,sy-6,335,sy-6,C.line,.8);txt(62,sy-20,`${details.parentName} ${details.parentSurname}`,{size:8.4,color:C.muted});txt(350,sy+34,'FLATTENED SIGNED RECORD',{size:8,bold:true,color:C.green});txt(350,sy+19,'No interactive form fields',{size:7.5,color:C.muted});
  footer();pages.push(ops.join('\n'));
  return buildPdf(pages);
}
