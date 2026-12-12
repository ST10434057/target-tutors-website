export const notificationKey=n=>`${n.type}:${n.userId}:${n.referenceId||''}:${n.dueAt||''}`;
export function enqueue(q,n){const key=notificationKey(n);if(q.some(x=>x.key===key&&!x.cancelledAt))return{queue:q,duplicate:true};return{queue:[...q,{...n,key,id:key,createdAt:Date.now(),attempts:0,sentAt:null}],duplicate:false};}
export const dueNotifications=(q,now=Date.now(),limit=100)=>q.filter(x=>!x.cancelledAt&&!x.sentAt&&new Date(x.dueAt).getTime()<=now&&x.attempts<5).sort((a,b)=>new Date(a.dueAt)-new Date(b.dueAt)).slice(0,limit);
