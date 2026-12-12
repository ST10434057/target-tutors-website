import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {generateApplicationPdf,generateApplicationXlsx} from '../src/applications/documents.js';

test('student application PDF/XLSX are valid attachment types and package is a dropdown',()=>{
  const payload={studentName:'Sample',studentSurname:'Learner',parentName:'Sample',parentSurname:'Parent',parentEmail:'parent@example.com',subjects:['Mathematics'],packageRequired:'High School Package 1 - 1 Subject - 4 Hours - R1560',times:{monday:'15:00-16:00'}};
  const pdf=generateApplicationPdf({kind:'student',applicationId:'sample1',payload});
  const xlsx=generateApplicationXlsx({kind:'student',applicationId:'sample1',payload});
  assert.equal(pdf.subarray(0,4).toString(),'%PDF');
  assert.equal(xlsx.subarray(0,2).toString(),'PK');
  const html=fs.readFileSync(new URL('../public/site/student-application.html',import.meta.url),'utf8');
  assert.match(html,/name="package_required" required/);
  assert.match(html,/High School Package 2 - 2 Subjects - 8 Hours - R3000/);
  assert.doesNotMatch(html,/<input name="package_required"/);
  assert.match(html,/name="current_grade"/);
  assert.match(html,/Other \/ type manually/);
  assert.match(html,/data-other-select="1"/);
});


test('tutor application uses guided dropdowns with manual fallback',()=>{
  const html=fs.readFileSync(new URL('../public/site/become-a-tutor.html',import.meta.url),'utf8');
  assert.match(html,/name="drivers_license"/);
  assert.match(html,/name="home_language"/);
  assert.match(html,/name="teaching_area"/);
  assert.match(html,/Other \/ type manually/);
  assert.match(html,/data-other-select="1"/);
});
