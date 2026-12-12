import {overlaps} from './service.js';

const MIN=60_000;
const DAY=86_400_000;
const timeRe=/^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function validateWeeklyRule(input){
  const dayOfWeek=Number(input.dayOfWeek),startTime=String(input.startTime||''),endTime=String(input.endTime||''),slotMinutes=Number(input.slotMinutes||60);
  if(!Number.isInteger(dayOfWeek)||dayOfWeek<0||dayOfWeek>6)throw Object.assign(new Error('invalid_weekday'),{status:422});
  if(!timeRe.test(startTime)||!timeRe.test(endTime))throw Object.assign(new Error('invalid_availability_time'),{status:422});
  const mins=x=>Number(x.slice(0,2))*60+Number(x.slice(3));
  if(mins(endTime)<=mins(startTime))throw Object.assign(new Error('invalid_availability_window'),{status:422});
  if(![30,45,60,90,120].includes(slotMinutes))throw Object.assign(new Error('invalid_slot_minutes'),{status:422});
  return{dayOfWeek,startTime,endTime,slotMinutes};
}

export function validateBlock(input,{maxDays=31}={}){
  const startAt=new Date(input.startAt),endAt=new Date(input.endAt);
  if(Number.isNaN(+startAt)||Number.isNaN(+endAt)||endAt<=startAt)throw Object.assign(new Error('invalid_block_time'),{status:422});
  if(endAt-startAt>maxDays*DAY)throw Object.assign(new Error('block_too_long'),{status:422});
  return{startAt:startAt.toISOString(),endAt:endAt.toISOString()};
}

function clockParts(s){return [Number(s.slice(0,2)),Number(s.slice(3))];}
function localDateParts(ms,offsetMinutes){const d=new Date(ms+offsetMinutes*MIN);return{year:d.getUTCFullYear(),month:d.getUTCMonth(),day:d.getUTCDate(),weekday:d.getUTCDay()};}
function utcFromLocal(parts,time,offsetMinutes){const[h,m]=clockParts(time);return Date.UTC(parts.year,parts.month,parts.day,h,m)-offsetMinutes*MIN;}
function startOfLocalDayUtc(ms,offsetMinutes){const p=localDateParts(ms,offsetMinutes);return Date.UTC(p.year,p.month,p.day)-offsetMinutes*MIN;}

export function generateAvailabilitySlots({rules=[],blocks=[],lessons=[],from,to,durationMinutes=60,stepMinutes=30,offsetMinutes=120}){
  const start=new Date(from),end=new Date(to);durationMinutes=Number(durationMinutes);stepMinutes=Number(stepMinutes);
  if(Number.isNaN(+start)||Number.isNaN(+end)||end<=start||end-start>45*DAY)throw Object.assign(new Error('invalid_calendar_range'),{status:422});
  if(![30,45,60,90,120].includes(durationMinutes))throw Object.assign(new Error('invalid_duration'),{status:422});
  if(![15,30,45,60].includes(stepMinutes))stepMinutes=30;
  const activeRules=rules.filter(r=>r.active!==false&&r.active!==0);
  const activeLessons=lessons.filter(l=>l.status!=='cancelled');
  const slots=[];let day=startOfLocalDayUtc(+start,offsetMinutes);const final=+end;
  while(day<final){
    const parts=localDateParts(day,offsetMinutes);
    for(const rule of activeRules.filter(r=>Number(r.dayOfWeek)===parts.weekday)){
      const rs=utcFromLocal(parts,rule.startTime,offsetMinutes),re=utcFromLocal(parts,rule.endTime,offsetMinutes);
      const step=Math.min(stepMinutes,Number(rule.slotMinutes||60))*MIN,dur=durationMinutes*MIN;
      for(let t=rs;t+dur<=re;t+=step){
        if(t<+start||t+dur>final)continue;
        const block=blocks.find(b=>overlaps(t,t+dur,b.startAt,b.endAt));
        const lesson=activeLessons.find(l=>overlaps(t,t+dur,l.startAt,l.endAt));
        slots.push({startAt:new Date(t).toISOString(),endAt:new Date(t+dur).toISOString(),status:block||lesson?'busy':'free',busyReason:block?'blocked':lesson?'booked':null});
      }
    }
    day+=DAY;
  }
  const dedupe=new Map();for(const s of slots){const k=`${s.startAt}|${s.endAt}`;const prev=dedupe.get(k);if(!prev||prev.status==='free'&&s.status==='busy')dedupe.set(k,s);}return[...dedupe.values()].sort((a,b)=>new Date(a.startAt)-new Date(b.startAt));
}

export function publicSlot(slot){return{startAt:slot.startAt,endAt:slot.endAt,status:slot.status,available:slot.status==='free'};}
