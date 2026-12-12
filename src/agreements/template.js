import {sha256} from '../security/crypto.js';

export const AGREEMENT_VERSION='2026.1';
export const AGREEMENT_TITLE='Target Tutors Parent and Student Agreement 2026';

export const AGREEMENT_SECTIONS=[
  {heading:'Welcome',paragraphs:[
    'Dear Parents',
    'Thank you for choosing Target Tutors for extra tuition.'
  ]},
  {heading:'1. Scheduling Lessons',paragraphs:[
    'Lessons take place between Monday to Friday from 13h30-18h00 and Saturdays from 08h00-15h00 either via our online platform (Zoom and TeamViewer), in person at your home or at the Bedfordview premises (8 Protea Road, Bedfordview). Public Holidays and Sundays are by arrangement only or if needed.'
  ]},
  {heading:'2. Admin Fee',paragraphs:[
    'New clients will need to pay an initial once-off administration fee of R400.00. This includes an introductory lesson with a baseline assessment to determine a working plan going forward. Each assessment will be billed per subject.',
    'Example: Cost for the assessment per subject is R350.00.'
  ]},
  {heading:'3. Resources',paragraphs:[
    'There will be a cost for resources per subject belonging to Target Tutors. Resources can be emailed directly for printing or Target Tutors can bind the note pack. Students must bring these bound packs to every lesson. Target Tutors is customising its own book packs and resources can be accessed on www.targettutors.co.za. Other resources may be available on Google Classroom.',
    'For Google Classroom access, a parent email address and student email address are required. An invitation will be sent and both parents and students will have access to the resources. Tutors will also have access to Google Classroom.'
  ],bullets:[
    'Option One: Notes emailed to the client for printing and binding - R380.00',
    'Option Two: Target Tutors arranges a work pack with printing - R450.00',
    'Option Three: Google Classroom access and monitoring of tutor-assigned work - R500.00'
  ]},
  {heading:'Who are we?',paragraphs:[
    'Target Tutors is a tutoring company that offers an enriching learning environment which encourages and motivates students to achieve their academic goals. We aim to provide a high standard of quality education for our students in order to equip them with the necessary skills, knowledge and attitudes to succeed at school. Our tutors follow a conceptual and innovative approach to teaching that assists students to connect to subject knowledge. In addition, we offer improved study skills, exam revision and tutoring across grades.'
  ],bullets:[
    'English','Afrikaans','Mathematics','Mathematical Literacy','English Remedial Support','Mathematics Remedial Support','Physical Science','Life Sciences','Accounting','Business Studies','IT and CAT','English for Foreigners','Study Skills','Exam Revision'
  ]},
  {heading:'4. Packages',paragraphs:[
    'Packages may comprise multiple subjects and tutors. Lessons are generally between 1-2 hours long. Target Tutors offers one-on-one, dual and group sessions.',
    'Dual lessons may take place Monday-Saturday. Two students from the same school, grade and subject may be tutored together.',
    'Group sessions normally run in school holidays, weekends, and during exam/test season. Groups generally consist of 4-6 students per hour where students are in the same grade, subject and school context. Revision packs may be supplied at an additional cost of R150.00 per subject workbook.',
    'Workshops of more than 6 students can take place at a venue during school holidays and/or mid-term breaks for catch-up work and interactive revision.',
    'Package options are available on www.targettutors.co.za. For more information email admin@targettutors.co.za or contact Danica on 076 714 6854.'
  ]},
  {heading:'2026 Fees',paragraphs:[
    'There will not be an increase in fees in 2026 for existing and new clients. The cost is not calculated monthly, but by the number of hours in the package. Should there be an extra week during the month, those lessons will be added to the invoice. Once the number of hours in the chosen package has been completed, a new invoice will be sent out.'
  ]},
  {heading:'Online Tutoring Option',bullets:[
    'Download TeamViewer and Zoom. Both tutor and student need access to a laptop or tablet.',
    'The tutor will send a Zoom link before the lesson. The student uses the link to enter the lesson.',
    'Tutors will provide TeamViewer access details when needed.',
    'Notebook or Microsoft Word may be used to generate exercises and summarised notes.',
    'Both tutor and student can view the learning document during the lesson.',
    'Lesson work can be saved in a folder for the student as a record of work completed.',
    'Homework may be assigned to prevent learning gaps.'
  ]},
  {heading:'Terms and Conditions - Scheduling',paragraphs:[
    'All lessons are scheduled. Please notify us at least 24 hours in advance if a session must be rescheduled and we will do our best to accommodate you. If you do not notify us or cancel on the day of the scheduled lesson, you will be charged for the missed lesson and the lesson will be forfeited. Lessons rescheduled in advance need to be made up within 4-8 weeks.'
  ]},
  {heading:'Tutor Responsibilities',bullets:[
    'Be a positive role model for the student.',
    'Encourage and respect the individuality of the student\'s learning style.',
    'Consult with parents on the student\'s progress.',
    'While Target Tutors is confident in its teaching abilities, no promise or guarantee is made regarding a student\'s academic performance as a result of tutoring.'
  ]},
  {heading:'Student / Parent Responsibilities',bullets:[
    'Attend lessons on time and be ready to learn.',
    'Complete homework assigned.',
    'Inform the tutor at least 24 hours before the lesson if the student cannot attend.'
  ]},
  {heading:'Payment Information',paragraphs:[
    'Invoices will be sent out on the 25th of each month and fees are payable in advance. Please settle payment by the 3rd of the following month. Banking details will be printed on the invoice. Please use your child\'s name as the payment reference and send proof of payment to admin@targettutors.co.za. Once payment has been received, lessons will commence.'
  ]},
  {heading:'Discounts',paragraphs:[
    'Discounts do not apply where a Black Friday special applies. Sibling discounts are available. The first child pays the normal package rate. A 5% discount applies to the chosen package for the second sibling and a 7% discount applies to the chosen package for the third sibling. Term-in-advance discounts may be quoted according to the number of lessons booked. Enquiries can be sent to admin@targettutors.co.za.'
  ]},
  {heading:'Termination',paragraphs:[
    'Either party may terminate this contract at any time by giving the other party one calendar month notice.'
  ]}
];

export function canonicalAgreementText(){
  const body=AGREEMENT_SECTIONS.map(s=>[s.heading,...(s.paragraphs||[]),...(s.bullets||[]).map(x=>`- ${x}`)].join('\n')).join('\n\n');
  return `${AGREEMENT_TITLE}\nVersion ${AGREEMENT_VERSION}\n\n${body}`;
}
export const AGREEMENT_DOCUMENT_SHA256=sha256(canonicalAgreementText());
