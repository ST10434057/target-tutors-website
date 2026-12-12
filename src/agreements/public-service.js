import {randomToken,sha256} from '../security/crypto.js';
import {AGREEMENT_VERSION,AGREEMENT_DOCUMENT_SHA256} from './template.js';
import {validateSignatureDrawing} from './signature.js';
import {generateSignedAgreementPdf} from './pdf.js';
import {storeProtectedDocument} from '../documents/storage.js';

const clean=(v,max=180)=>String(v??'').replace(/[\u0000-\u001F\u007F]/g,' ').trim().slice(0,max);
const email=v=>{const x=clean(v,254).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x))throw Object.assign(new Error('invalid_email'),{status:422});return x;};
export function validateAgreementDetails(body){
  const d={parentName:clean(body.parentName,80),parentSurname:clean(body.parentSurname,80),email:email(body.email),cellNumber:clean(body.cellNumber,40),childName:clean(body.childName,80),childSurname:clean(body.childSurname,80),school:clean(body.school,120),grade:clean(body.grade,32),packageName:clean(body.packageName,120),subjects:clean(body.subjects,500),resourceOption:clean(body.resourceOption,120),tutoringPreferences:Array.isArray(body.tutoringPreferences)?body.tutoringPreferences.map(x=>clean(x,60)).filter(Boolean).slice(0,5):[]};
  for(const k of ['parentName','parentSurname','cellNumber','childName','childSurname','school'])if(!d[k])throw Object.assign(new Error(`missing_${k}`),{status:422});
  if(body.accepted!==true)throw Object.assign(new Error('agreement_acceptance_required'),{status:422});
  if(clean(body.typedName,160).toLowerCase()!==`${d.parentName} ${d.parentSurname}`.toLowerCase())throw Object.assign(new Error('typed_name_must_match'),{status:422});
  return d;
}
export async function createSignedPublicAgreement({body,ipHash,userAgentHash,storageRoot}){
  const details=validateAgreementDetails(body);const signature=validateSignatureDrawing(body.signature);const signedAt=Date.now();const id=randomToken(18);
  const evidence={agreementId:id,version:AGREEMENT_VERSION,documentSha256:AGREEMENT_DOCUMENT_SHA256,email:details.email,typedName:clean(body.typedName,160),signedAt,ipHash,userAgentHash,signature};
  const evidenceSha256=sha256(JSON.stringify(evidence));
  const pdf=generateSignedAgreementPdf({details,signature,signedAt,evidenceSha256,agreementId:id});
  const stored=await storeProtectedDocument({buffer:pdf,originalName:`Target-Tutors-2026-Agreement-${details.childName}-${details.childSurname}.pdf`,mimeType:'application/pdf',root:storageRoot,maxBytes:4*1024*1024});
  const downloadToken=randomToken(32),downloadTokenHash=sha256(downloadToken),downloadExpiresAt=signedAt+24*60*60*1000;
  return{record:{id,version:AGREEMENT_VERSION,documentSha256:AGREEMENT_DOCUMENT_SHA256,status:'signed',details,signatureEvidence:evidence,signedAt,pdfStorageKey:stored.storageKey,pdfSha256:stored.sha256,downloadTokenHash,downloadExpiresAt,emailStatus:'pending'},pdf,downloadToken};
}
