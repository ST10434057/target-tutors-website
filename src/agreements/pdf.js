import {AGREEMENT_TITLE,AGREEMENT_VERSION,AGREEMENT_DOCUMENT_SHA256,AGREEMENT_SECTIONS} from './template.js';

const esc=s=>String(s??'').replace(/([\\()])/g,'\\$1').replace(/[^\x20-\x7E]/g,'?');
function wrap(text,max=88){const words=String(text||'').split(/\s+/).filter(Boolean),lines=[];let line='';for(const w of words){const next=line?`${line} ${w}`:w;if(next.length>max&&line){lines.push(line);line=w;}else line=next;}if(line)lines.push(line);return lines.length?lines:[''];}
function addTextOps(ops,text,{x=50,y,size=10,leading=14,bold=false}={}){const font=bold?'F2':'F1';const lines=wrap(text,size>=14?70:92);ops.push('BT',`/${font} ${size} Tf`,`${x} ${y} Td`);lines.forEach((l,i)=>{if(i)ops.push(`0 -${leading} Td`);ops.push(`(${esc(l)}) Tj`);});ops.push('ET');return y-lines.length*leading;}
function addSignatureOps(ops,signature,{x=70,y=105,w=220,h=70}={}){if(!signature?.strokes?.length)return;ops.push('q','1.5 w','0.15 0.15 0.15 RG');for(const stroke of signature.strokes){if(stroke.length<2)continue;const first=stroke[0];ops.push(`${(x+first.x*w).toFixed(2)} ${(y+(1-first.y)*h).toFixed(2)} m`);for(const p of stroke.slice(1))ops.push(`${(x+p.x*w).toFixed(2)} ${(y+(1-p.y)*h).toFixed(2)} l`);ops.push('S');}ops.push('Q');}
function buildPdf(pages){const objs=[];const add=s=>(objs.push(s),objs.length);const f1=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');const f2=add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>');const pageRefs=[];const streams=[];for(const content of pages){streams.push(add(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`));pageRefs.push(null);}const pagesObjIndex=objs.length+streams.length+1;for(let i=0;i<streams.length;i++){pageRefs[i]=add(`<< /Type /Page /Parent ${pagesObjIndex} 0 R /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /MediaBox [0 0 595 842] /Contents ${streams[i]} 0 R >>`);}const pagesObj=add(`<< /Type /Pages /Kids [${pageRefs.map(x=>`${x} 0 R`).join(' ')}] /Count ${pageRefs.length} >>`);const catalog=add(`<< /Type /Catalog /Pages ${pagesObj} 0 R >>`);let pdf='%PDF-1.4\n';const off=[0];objs.forEach((o,i)=>{off.push(Buffer.byteLength(pdf));pdf+=`${i+1} 0 obj\n${o}\nendobj\n`;});const x=Buffer.byteLength(pdf);pdf+=`xref\n0 ${objs.length+1}\n0000000000 65535 f \n`+off.slice(1).map(o=>`${String(o).padStart(10,'0')} 00000 n \n`).join('')+`trailer\n<< /Size ${objs.length+1} /Root ${catalog} 0 R >>\nstartxref\n${x}\n%%EOF`;return Buffer.from(pdf);}

export function generateSignedAgreementPdf({details,signature,signedAt,evidenceSha256,agreementId}){
  const pages=[];let ops=[],y=790;const flush=()=>{pages.push(ops.join('\n'));ops=[];y=790;};
  const ensure=(needed=70)=>{if(y<needed)flush();};
  y=addTextOps(ops,AGREEMENT_TITLE,{x:48,y,size:18,leading:22,bold:true});
  y=addTextOps(ops,`Agreement ID: ${agreementId}`,{x:48,y:y-8,size:9,leading:12});
  y=addTextOps(ops,`Version: ${AGREEMENT_VERSION}  |  Document SHA-256: ${AGREEMENT_DOCUMENT_SHA256}`,{x:48,y:y-2,size:8,leading:11});
  for(const section of AGREEMENT_SECTIONS){ensure(120);y=addTextOps(ops,section.heading,{x:48,y:y-10,size:12,leading:16,bold:true});for(const p of section.paragraphs||[]){ensure(100);y=addTextOps(ops,p,{x:48,y:y-3,size:9.5,leading:13});}for(const b of section.bullets||[]){ensure(90);y=addTextOps(ops,`• ${b}`,{x:62,y:y-2,size:9.2,leading:13});}}
  ensure(360);y=addTextOps(ops,'Selected client details',{x:48,y:y-15,size:12,leading:16,bold:true});
  const rows=[['Parent / Guardian',`${details.parentName} ${details.parentSurname}`],['Email',details.email],['Cell number',details.cellNumber],['Child',`${details.childName} ${details.childSurname}`],['School',details.school],['Grade',details.grade],['Selected package',details.packageName||'Not specified'],['Subjects',details.subjects||'Not specified'],['Resource option',details.resourceOption||'Not specified'],['Tutoring preference',(details.tutoringPreferences||[]).join(', ')||'Not specified']];
  for(const [k,v] of rows){ensure(60);y=addTextOps(ops,`${k}: ${v}`,{x:48,y:y-3,size:9.5,leading:13});}
  ensure(250);y=addTextOps(ops,'Electronic acceptance',{x:48,y:y-14,size:12,leading:16,bold:true});
  y=addTextOps(ops,`I, ${details.parentName} ${details.parentSurname}, acknowledge that I have read and agree to the Target Tutors 2026 terms and conditions shown in this document.`,{x:48,y:y-4,size:9.5,leading:13});
  y=addTextOps(ops,`Signed at: ${new Date(signedAt).toISOString()}`,{x:48,y:y-4,size:9.5,leading:13});
  y=addTextOps(ops,`Signature evidence SHA-256: ${evidenceSha256}`,{x:48,y:y-4,size:8,leading:11});
  y=addTextOps(ops,'Signature:',{x:48,y:y-10,size:10,leading:13,bold:true});
  addSignatureOps(ops,signature,{x:60,y:65,w:250,h:80});
  ops.push('0.7 w','0.6 0.6 0.6 RG','55 60 m','330 60 l','S');
  y=48; y=addTextOps(ops,`${details.parentName} ${details.parentSurname}`,{x:60,y,size:8.5,leading:11});
  flush();
  return buildPdf(pages);
}
