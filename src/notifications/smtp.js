export async function createSmtpSenderFromEnv(env=process.env){
  const required=['SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM'];for(const k of required)if(!env[k])throw new Error(`missing_${k}`);
  const nodemailer=await import('nodemailer');const transport=nodemailer.createTransport({host:env.SMTP_HOST,port:Number(env.SMTP_PORT),secure:String(env.SMTP_SECURE||'false')==='true',auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD},pool:true,maxConnections:3,maxMessages:100});
  return async({to,code})=>{await transport.sendMail({from:env.SMTP_FROM,to,subject:'Your Target Tutors HQ verification code',text:`Your Target Tutors verification code is ${code}. It expires in 10 minutes. If you did not request this code, do not share it.`});};
}
