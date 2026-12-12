export async function createSmtpSenderFromEnv(env=process.env){
  const required=['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM'];for(const k of required)if(!env[k])throw new Error(`missing_${k}`);
  const nodemailer=await import('nodemailer');const transport=nodemailer.createTransport({host:env.SMTP_HOST,port:Number(env.SMTP_PORT),secure:String(env.SMTP_SECURE||'false')==='true',auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD},pool:true,maxConnections:3,maxMessages:100});
  return async({to,code})=>{await transport.sendMail({from:env.SMTP_FROM,to,subject:'Your Target Tutors HQ verification code',text:`Your Target Tutors verification code is ${code}. It expires in 10 minutes. If you did not request this code, do not share it.`});};
}

export async function createAgreementMailerFromEnv(env=process.env){
  const required=['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM'];for(const k of required)if(!env[k])throw new Error(`missing_${k}`);
  const nodemailer=await import('nodemailer');const transport=nodemailer.createTransport({host:env.SMTP_HOST,port:Number(env.SMTP_PORT),secure:String(env.SMTP_SECURE||'false')==='true',auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD},pool:true,maxConnections:3,maxMessages:100});
  const adminEmail=env.AGREEMENT_ADMIN_EMAIL||'admin@targettutors.co.za';
  return async({clientEmail,parentName,childName,pdf,filename})=>{
    const subject=`Signed Target Tutors 2026 Agreement - ${childName}`;
    const text=`Dear ${parentName},\n\nThank you for completing the Target Tutors 2026 Parent and Student Agreement. Your signed copy is attached for your records.\n\nA copy has also been sent to Target Tutors administration.\n\nKind regards\nTarget Tutors`;
    await transport.sendMail({from:env.SMTP_FROM,to:clientEmail,cc:adminEmail,subject,text,attachments:[{filename,content:pdf,contentType:'application/pdf'}]});
  };
}

export async function createApplicationMailerFromEnv(env=process.env){
  const required=['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM'];for(const k of required)if(!env[k])throw new Error(`missing_${k}`);
  const nodemailer=await import('nodemailer');const transport=nodemailer.createTransport({host:env.SMTP_HOST,port:Number(env.SMTP_PORT),secure:String(env.SMTP_SECURE||'false')==='true',auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD},pool:true,maxConnections:3,maxMessages:100});
  const adminEmail=env.APPLICATION_ADMIN_EMAIL||env.AGREEMENT_ADMIN_EMAIL||'admin@targettutors.co.za';
  return async({kind,applicantName,applicationId,pdf,xlsx,pdfFilename,xlsxFilename})=>{
    const label=kind==='tutor'?'Tutor Application':'Student Application';
    const subject=`New Target Tutors ${label} - ${applicantName}`;
    const text=`A new ${label.toLowerCase()} has been submitted through the Target Tutors website.\n\nApplicant: ${applicantName}\nApplication ID: ${applicationId}\n\nThe completed application is attached as both PDF and Excel for your records.\n\nTarget Tutors Website`;
    await transport.sendMail({from:env.SMTP_FROM,to:adminEmail,subject,text,attachments:[{filename:pdfFilename,content:pdf,contentType:'application/pdf'},{filename:xlsxFilename,content:xlsx,contentType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}]});
  };
}
