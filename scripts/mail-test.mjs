import {createApplicationMailerFromEnv} from '../src/notifications/smtp.js';
import {generateApplicationPdf,generateApplicationXlsx} from '../src/applications/documents.js';

const submittedAt=Date.now();
const applicationId=`EMAIL-TEST-${submittedAt}`;
const payload={
  studentName:'EMAIL TEST',studentSurname:'STUDENT 001',homeAddress:'Fictional test address',currentSchool:'Test School',currentGrade:'Grade 10',dateOfBirth:'2010-01-01',homeLanguage:'English',areasFocus:'Email attachment delivery test',specialNeeds:'None',
  parentName:'TimeShift',parentSurname:'Test',parentEmail:'test@example.com',parentContact:'0000000000',parentCell:'0000000000',subjects:'Mathematics',packageRequired:'High School Package 1',sessionType:'One-on-one',location:'Online',modeTuition:'Online',commencementDate:'2026-09-15',times:{monday:'15:00 - 16:00',tuesday:'Not available',wednesday:'Not available',thursday:'Not available',friday:'Not available',saturday:'Not available'}
};
const pdf=generateApplicationPdf({kind:'student',applicationId,payload,submittedAt});
const xlsx=generateApplicationXlsx({kind:'student',applicationId,payload,submittedAt});
const mailer=await createApplicationMailerFromEnv(process.env);
await mailer({kind:'student',applicantName:'EMAIL TEST STUDENT 001',applicationId,pdf,xlsx,pdfFilename:'Target-Tutors-Student-Application-EMAIL-TEST.pdf',xlsxFilename:'Target-Tutors-Student-Application-EMAIL-TEST.xlsx'});
console.log(`MAIL TEST: SENT to ${process.env.APPLICATION_ADMIN_EMAIL||process.env.AGREEMENT_ADMIN_EMAIL||'admin@targettutors.co.za'}`);
console.log('Expected attachments: PDF + XLSX');
