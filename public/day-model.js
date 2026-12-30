import {fresh, instant, dateKey, timeLabel, allEvents, horizonFor, uvDayFor, MINUTE} from './attention.js';

export function lightingFor(entry, now=Date.now()) {
  const lights=fresh(entry,'lights',now)?entry.data?.lights:[];
  return [['light.hue_go_1','Go'],['light.hue_iris_1','Iris'],['light.bedroom_lamp','Lamp'],['light.bedroom_lantern','Lantern']].map(([id,name])=>{
    const light=lights?.find(light=>light.entityId===id);
    const status=light?.on===true?'on':light?.on===false?'off':'unknown';
    const percent=status==='on'&&Number.isFinite(light.brightness)?Math.round(Math.max(0,Math.min(255,light.brightness))/255*100):null;
    return {id,name:light?.name??name,status,percent};
  });
}

export function localInstant(day, hour, zone, minute = 0) {
  const [y,m,d]=day.split('-').map(Number);
  const target=Date.UTC(y,m-1,d,hour,minute);
  let value=target;
  for(let i=0;i<3;i++){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(value).filter(p=>p.type!=='literal').map(p=>[p.type,Number(p.value)]));
    const rendered=Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second);
    value+=target-rendered;
  }
  return value;
}
const nextDay=day=>new Date(Date.parse(day+'T12:00:00Z')+86400000).toISOString().slice(0,10);

const NON_MEETING = /\b(?:workout|gym|lift|strength training|weight training|cardio|yoga|pilates|run(?:ning)?|zone\s*2|bouldering|climb(?:ing)?|dance(?:\s+practice)?|laundry|shower|drive|commute|walk|breakfast|lunch|dinner|appointment|reservation|errand|sleep|bed|mirror work)\b/i;

function likelyMeeting(event) {
  return Boolean(event && !event.allDay && event.busy !== false && event.optional !== true
    && Number.isFinite(instant(event.start)) && !NON_MEETING.test(String(event.title ?? '').trim()));
}

// A sleep supplement is timed from the next meeting rather than bed: the
// evening before an early start lands in the wind-down, before lights out.
export const MEETING_CUTOFFS = [
  { id:'magnesium', label:'Magnesium glycinate', hoursBefore:10 },
];

export function nextMeeting(calendarEntry, now=Date.now(), zone='America/Los_Angeles') {
  const data=calendarEntry?.data ?? calendarEntry;
  if(!data || data.configured===false || data.coverageComplete===false) return null;
  return allEvents(data)
    .filter(event=>instant(event.start)>now && likelyMeeting(event))
    .sort((a,b)=>instant(a.start)-instant(b.start))[0] ?? null;
}

export function firstMeetingTomorrow(calendarEntry, now=Date.now(), zone='America/Los_Angeles') {
  const data=calendarEntry?.data ?? calendarEntry;
  if(!data || data.configured===false || data.coverageComplete===false) return null;
  const tomorrow=nextDay(dateKey(now,zone));
  return allEvents(data)
    .filter(event=>dateKey(instant(event.start),zone)===tomorrow && likelyMeeting(event))
    .sort((a,b)=>instant(a.start)-instant(b.start))[0] ?? null;
}

// Sleep hygiene cutoffs, counted back from the bed time the guard enforces.
// Caffeine is a window (the last cup lands somewhere inside it), the rest are
// deadlines.
export function nightSkincareFor(dayKey) {
  const dayOfWeek = new Date(dayKey + 'T12:00:00Z').getUTCDay();
  if (dayOfWeek === 0) {
    return {
      title: 'Dokdo · Pen 0.5mm · Illiyoon',
      sub: 'Pure HA glide · no tretinoin/minox 24h',
    };
  }
  if (dayOfWeek === 5 || dayOfWeek === 6) {
    return {
      title: 'Dokdo · Barrier · Illiyoon',
      sub: 'Pre-pen: tretinoin paused 48h',
    };
  }
  if (dayOfWeek === 1) {
    return {
      title: 'Dokdo · Barrier · Illiyoon',
      sub: 'Post-pen: 24h recovery, no tretinoin/minox',
    };
  }
  return {
    title: 'Dokdo · Tretinoin · Illiyoon',
    sub: 'Pea-sized, buffer with cream',
  };
}

export const SLEEP_CUTOFFS = [
  { id:'caffeine', label:'Last caffeine', offsetMinutes:12*60, untilOffsetMinutes:10*60, rule:'10–12h before bed' },
  { id:'exercise', label:'Finish exercise', offsetMinutes:4*60, rule:'4h before bed' },
  { id:'food', label:'Last meal', offsetMinutes:4*60, rule:'4h before bed' },
  { id:'blue-light', label:'Warm light only', offsetMinutes:2*60, rule:'2h before bed' },
  { id:'screens', label:'Screens away', offsetMinutes:60, rule:'1h before bed' },
  { id:'skincare', label:'Night skincare', offsetMinutes:45, rule:'45m before bed' },
];

export function cutoffsFor(bedAt, now=Date.now(), zone='America/Los_Angeles') {
  if(!Number.isFinite(bedAt))return {cutoffs:[],next:null};
  const skin = nightSkincareFor(dateKey(bedAt - 45 * MINUTE, zone));
  const cutoffs=SLEEP_CUTOFFS.map(d=>{
    const c = {
      ...d,
      at:bedAt-d.offsetMinutes*MINUTE,
      atEnd:d.untilOffsetMinutes!=null?bedAt-d.untilOffsetMinutes*MINUTE:null,
    };
    if (d.id === 'skincare') {
      c.label = skin.title;
      c.sub = skin.sub;
    }
    return c;
  }).map(c=>({...c,past:(c.atEnd??c.at)<now}));
  // A window stays live between its two ends; a deadline until it passes.
  // Exercise and food share a time, so they read as one row.
  const next=cutoffs.find(c=>!c.past)??null;
  return {cutoffs,next};
}

const calendarReady=(m,now)=>fresh(m.calendar,'calendar',now)&&m.calendar.data?.configured!==false&&m.calendar.data?.coverageComplete!==false;
const timedEvents=(m,now)=>calendarReady(m,now)
  ?allEvents(m.calendar.data).filter(e=>!e.allDay&&e.busy!==false&&e.transparency!=='transparent'&&Number.isFinite(instant(e.start)))
  :[];

/**
 * Everything between now and bed, in the order it happens: the current event,
 * what's next, the open stretches between them, the next sleep cutoff, bed.
 * One list, one row grammar — nothing on the glass says the same thing twice.
 *
 * Rows: {kind:'event'|'gap'|'cutoff'|'bed'|'tomorrow', at, end?, title, ...}
 */
export function streamFor(state, now=Date.now(), sleep=null, {allCutoffs=false}={}) {
  const m=state?.modules??{},zone=m.calendar?.data?.timeZone??'America/Los_Angeles';
  const ready=calendarReady(m,now);
  const bedAt=sleep?.bedAt;
  const horizon=Number.isFinite(bedAt)&&bedAt>now?bedAt:localInstant(dateKey(now,zone),24,zone);
  const events=timedEvents(m,now).filter(e=>{
    const start=instant(e.start),end=instant(e.end);
    return (Number.isFinite(end)?end:start+30*MINUTE)>now&&start<horizon;
  });
  const rows=[];
  let cursor=now;
  for(const e of events){
    const start=instant(e.start),end=Number.isFinite(instant(e.end))?instant(e.end):start+30*MINUTE;
    // Stretches of an hour or more between two commitments; the stretch
    // before the first one is what the headline already says.
    if(rows.length&&start-cursor>=60*MINUTE)rows.push({kind:'gap',at:cursor,end:start});
    rows.push({kind:'event',id:e.id,at:start,end,title:e.title,location:e.location??null,now:start<=now&&end>now});
    cursor=Math.max(cursor,end);
  }
  if(ready&&rows.length&&Number.isFinite(bedAt)&&bedAt-cursor>=60*MINUTE)rows.push({kind:'gap',at:cursor,end:bedAt,beforeBed:true});
  if(ready){
    const meeting=nextMeeting(m.calendar,now,zone),meetingAt=meeting?instant(meeting.start):NaN;
    if(Number.isFinite(meetingAt)){
      for(const c of MEETING_CUTOFFS){
        const at=meetingAt-c.hoursBefore*60*MINUTE;
        if(at>now&&at<=horizon)
          rows.push({kind:'cutoff',id:c.id,at,title:c.label,rule:`${c.hoursBefore}h before next meeting`,sub:`${c.hoursBefore}h before next meeting`,live:false});
      }
    }
  }
  if(Number.isFinite(bedAt)&&bedAt>now){
    const {cutoffs,next}=cutoffsFor(bedAt,now,zone);
    const shown=allCutoffs?cutoffs.filter(c=>!c.past):next?[next]:[];
    const seen=new Set();
    for(const c of shown){
      if(seen.has(c.at)){rows.find(r=>r.kind==='cutoff'&&r.at===c.at).title+=` · ${c.label.toLowerCase()}`;continue;}
      seen.add(c.at);
      rows.push({kind:'cutoff',id:c.id,at:c.at,end:c.atEnd,title:c.label,rule:c.rule,sub:c.sub,live:c.at<=now});
    }
    rows.push({kind:'bed',at:bedAt,title:'Bed',basis:sleep.bedBasis,firstMeeting:sleep.firstMeeting});
  }
  rows.sort((a,b)=>(a.kind==='event'&&a.now?-1:0)-(b.kind==='event'&&b.now?-1:0)||a.at-b.at||(a.kind==='bed')-(b.kind==='bed'));
  // Nothing left before bed: the next day's first commitments earn the space.
  const upcoming=rows.some(r=>r.kind==='event');
  const tomorrow=ready&&!upcoming?timedEvents(m,now).filter(e=>instant(e.start)>=horizon).slice(0,2)
    .map(e=>({kind:'tomorrow',id:e.id,at:instant(e.start),end:instant(e.end),title:e.title,location:e.location??null})):[];
  // A months-long booking is where he lives, not what today is.
  const allDay=ready?allEvents(m.calendar.data).filter(e=>e.allDay&&!/^stay at /i.test(e.title)&&dateKey(instant(e.start),zone)<=dateKey(now,zone)
    &&dateKey(Number.isFinite(instant(e.end))?instant(e.end)-1:instant(e.start),zone)>=dateKey(now,zone)).map(e=>e.title):[];
  return {rows,tomorrow,allDay,calendarReady:ready,zone};
}

export function durationLabel(ms) {
  const minutes=Math.max(0,Math.round(ms/MINUTE)),h=Math.floor(minutes/60),r=minutes%60;
  return h?`${h}h${r?` ${r}m`:''}`:`${r} min`;
}

/** Last night's own numbers, only while they're news (the morning after). */
export function lastNightFor(state, now=Date.now()) {
  const w=state?.modules?.wellness;
  const night=fresh(w,'wellness',now)?w.data?.dayWindow?.lastNight:null;
  if(!night)return null;
  const wake=instant(night.wakeAt);
  if(!Number.isFinite(wake)||now-wake>6*60*MINUTE||now<wake)return null;
  return {hours:night.durationHours,score:night.score,wakeAt:wake,
    asleep:Number.isFinite(night.durationHours)?durationLabel(night.durationHours*60*MINUTE):null};
}

/**
 * What wakes him from the night `sleep` describes. Null when Home Assistant can't
 * say. `how` names the second device, or that there isn't one.
 */
export function alarmFor(state, now, sleep, zone) {
  const entry=state?.modules?.alarm,a=fresh(entry,'alarm',now)?entry.data:null;
  if(!a?.known)return null;
  const at=instant(a.at),t=v=>timeLabel(instant(v),zone);
  if(!(at>Math.max(now,sleep.bedAt)&&at-sleep.bedAt<=16*60*MINUTE))return {at:null};
  const how=a.alone?`${a.echo?'Echo':'Eight Sleep'} only`:a.at===a.echo?a.bed&&`Eight Sleep ${t(a.bed)}`:a.echo&&`Echo ${t(a.echo)}`;
  return {at,how:[how,a.lampsAt&&instant(a.lampsAt)>now?`lights ${t(a.lampsAt)}`:null].filter(Boolean).join(' · ')};
}

const DAY_MS=86400000,noon=day=>Date.parse(`${day}T12:00:00Z`);
const monthDay=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric'});
/** Flights, milestones, trips, weddings and birthdays, soonest first. Nothing that has started: today has its own list. */
export function aheadFor(state, now, zone, {limit=3,skip=[]}={}) {
  const m=state?.modules??{},today=dateKey(now,zone);
  const name=label=>String(label).toLowerCase().replace(/\b\w/g,c=>c.toUpperCase()).replace(/\bSf\b/g,'SF');
  const counted=(horizonFor(m.countdown,now,zone)?.items??[]).map(i=>({days:i.days,title:name(i.label),
    kind:i.kind==='flight'?['Trip',...(i.via?.length?[`via ${i.via.map(name).join(', ')}`]:[])].join(' · '):'Milestone'}));
  const plans=(fresh(m.year,'year',now)?m.year.data?.plans??[]:[]).filter(p=>p.from>today&&!skip.includes(p.title)).map(p=>{
    const from=monthDay.format(noon(p.from)),to=monthDay.format(noon(p.to)),same=from.split(' ')[0]===to.split(' ')[0];
    return {days:Math.round((noon(p.from)-noon(today))/DAY_MS),title:p.title,
      kind:[p.to>p.from?`${from}–${same?to.split(' ')[1]:to}`:from,p.tentative?'maybe':null].filter(Boolean).join(' · ')};
  });
  return [...counted,...plans].sort((a,b)=>a.days-b.days).slice(0,limit);
}

/**
 * The one sentence at the top of the glass. Returns {tone,label,title,detail}
 * where tone is 'now' | 'soon' | 'next' | 'calm' | 'night'.
 */
export function headlineFor(state, now=Date.now(), sleep=null, stream=streamFor(state,now,sleep)) {
  const zone=stream.zone,t=v=>timeLabel(v,zone);
  const phase=sleep?.phase??'day';
  const current=stream.rows.find(r=>r.kind==='event'&&r.now);
  const next=stream.rows.find(r=>r.kind==='event'&&!r.now);
  const alarm=sleep?alarmFor(state,now,sleep,zone):null;
  const leave=fresh(state?.modules?.leaveby,'leaveby',now)?state.modules.leaveby.data:null;
  if(next&&leave&&leave.eventTitle===next.title&&leave.leaveByMs-now<=60*MINUTE&&leave.driveMin<=180){
    const left=leave.leaveByMs-now;
    return {tone:'soon',eventId:next.id,label:left<=MINUTE?'Leave now':`Leave in ${durationLabel(left)}`,
      title:next.title,detail:[t(next.at),`${leave.driveMin} min drive`,next.location].filter(Boolean).join(' · ')};
  }
  if(next&&next.at-now<=15*MINUTE)
    return {tone:'soon',eventId:next.id,label:next.at-now<=MINUTE?'Starting':`In ${Math.max(1,Math.ceil((next.at-now)/MINUTE))} min`,
      title:next.title,detail:[t(next.at),next.location].filter(Boolean).join(' · ')};
  if(current)
    return {tone:'now',eventId:current.id,label:'Now',title:current.title,
      detail:`until ${t(current.end)} · ${durationLabel(current.end-now)} left`};
  if(phase==='bedtime'||phase==='night')
    return {tone:'night',label:phase==='night'?'Night':'Past bedtime',
      title:`Sleep now: ${durationLabel((alarm?.at??sleep.wakeAt)-now)}`,
      detail:[alarm?.at?`alarm ${t(alarm.at)}`:alarm?'no alarm set':`${sleep.wakeBasis==='alarm'?'alarm':'up'} ${t(sleep.wakeAt)}`,
        sleep.firstMeeting?`${t(sleep.firstMeeting.at)} ${sleep.firstMeeting.title}`:null].filter(Boolean).join(' · ')};
  if(phase==='winddown'){
    // The list below has the rest of the evening; only a missing alarm has to be said here.
    return {tone:alarm&&!alarm.at?'soon':'calm',label:'Wind down',title:`Bed in ${durationLabel(sleep.bedAt-now)}`,
      detail:alarm&&!alarm.at?'No alarm set. Say “wake me up at 8”':sleep.firstMeeting?null:'nothing early tomorrow'};
  }
  if(phase==='morning'){
    // Last night's numbers open the stream below; the headline is the day.
    return {tone:'calm',eventId:next?.id,label:'Good morning',title:next?`${t(next.at)} ${next.title}`:'Nothing on the calendar',
      detail:next?`first up in ${durationLabel(next.at-now)}${next.location?` · ${next.location}`:''}`:'a clear day'};
  }
  if(next)
    return {tone:'next',eventId:next.id,label:'Next',title:next.title,
      detail:[t(next.at),`in ${durationLabel(next.at-now)}`,next.location].filter(Boolean).join(' · ')};
  if(!stream.calendarReady)return {tone:'calm',label:'Calendar',title:'Calendar is catching up',detail:'events return when it reconnects'};
  // Nothing to say: the list below already shows a free evening.
  return {tone:'none'};
}

export function prioritiesFor(state,now=Date.now()) {
  const m=state?.modules??{},zone=m.calendar?.data?.timeZone??'America/Los_Angeles',today=dateKey(now,zone);
  const tasks=[];
  for(const [module,source] of [['notion','personal'],['workboard','work']]){
    const entry=m[module];
    if(!fresh(entry,module,now)||entry.data?.configured===false)continue;
    for(const item of entry.data?.items??[]){
      const status=String(item.status??'').trim().toLowerCase();
      if(item.done||/^(done|completed|trashed|archived|blocked|agent working|backlog)$/.test(status))continue;
      const due=item.due&&Number.isFinite(instant(item.due))?(String(item.due).length===10?item.due:dateKey(instant(item.due),zone)):null;
      const delta=due?(Date.parse(due)-Date.parse(today))/86400000:NaN;
      let score=20,reason=source==='work'?'Command Board':'Personal task';
      if(/active|in progress/.test(status)){score=70;reason='In progress';}
      if(status==='review'){score=85;reason='Ready for your review';}
      if(delta===0){score=95;reason='Due today';}
      else if(delta<0&&delta>=-7&&75+delta>score){score=75+delta;reason='Recent overdue task';}
      else if(delta>0&&delta<=2&&score<60){score=60-delta;reason=delta===1?'Due tomorrow':'Due soon';}
      else if(delta<-14&&score<70){score=5;reason='Older reminder';}
      if(item.priority && /urgent|high|p0|p1/i.test(item.priority)){score+=10;reason='High priority';}
      tasks.push({...item,source,score,reason});
    }
  }
  return tasks.sort((a,b)=>b.score-a.score||String(a.due??'9999').localeCompare(String(b.due??'9999'))||String(a.id).localeCompare(String(b.id)));
}

export function comfortFor(entry,now=Date.now(),zone='America/Los_Angeles') {
  if(!fresh(entry,'weather',now))return null;
  const d=entry.data??{},current=d.current?.temp;
  const hours=(d.hours??[]).filter(h=>instant(h.at)>=now&&dateKey(instant(h.at),zone)===dateKey(now,zone));
  const wet=code=>code>=51&&code<=99;
  const kind=code=>code>=95?'Thunderstorms':(code>=71&&code<=77)||code===85||code===86?'Snow':'Rain';
  // Once it is falling, the question is when it stops.
  if(wet(d.current?.code)){
    const dry=hours.find(h=>!wet(h.code));
    return dry?`${kind(d.current.code)} until ${timeLabel(instant(dry.at),zone)}`:null;
  }
  const precipitation=hours.find(h=>wet(h.code));
  if(precipitation)
    return `${kind(precipitation.code)} ${instant(precipitation.at)-now<60*MINUTE?'soon':`around ${timeLabel(instant(precipitation.at),zone)}`}`;
  const temperatures=hours.map(h=>h.temp).filter(Number.isFinite);
  if(!Number.isFinite(current)||!temperatures.length)return null;
  const high=Math.max(...temperatures),low=Math.min(...temperatures);
  if(high-current>=5)return `Warming to ${Math.round(high)}° later`;
  if(current-low>=5)return `Cooling to ${Math.round(low)}° later`;
  return null;
}

/**
 * The weather worth a glance right now, two lines at most. `more` is for someone
 * who stays. From wind-down on, outside means tomorrow.
 */
export function skyFor(state,now,zone,phase) {
  const m=state?.modules??{},d=fresh(m.weather,'weather',now)?m.weather.data:null;
  if(!d?.current)return null;
  const hour=v=>timeLabel(v,zone).replace(':00','');
  if(phase==='winddown'){
    // Past midnight "tomorrow" is the day after the one he wakes up to.
    if(!d.tomorrow||Number(new Date(now).toLocaleString('en-US',{timeZone:zone,hour:'numeric',hourCycle:'h23'}))<12)return null;
    return {code:d.tomorrow.code,temp:d.tomorrow.hi,lines:[{tone:'plain',text:'high tomorrow'}],more:d.tomorrow.text??null};
  }
  const range=Number.isFinite(d.today?.hi)?`H ${Math.round(d.today.hi)}° L ${Math.round(d.today.lo)}°`:null;
  const call=comfortFor(m.weather,now,zone)?.replace(':00',''),uv=uvDayFor(m.astro,now,zone);
  const sun=uv?.state==='now'?`UV ${Math.round(uv.peak)} until ${hour(uv.to)}`:uv?.state==='ahead'&&uv.from-now<=3*60*MINUTE?`UV 3+ from ${hour(uv.from)}`:null;
  const lines=[call&&{tone:'call',text:call},sun&&{tone:'uv',text:sun}].filter(Boolean);
  // The day's range is for getting dressed.
  const dress=phase==='morning'&&!lines.length&&range;
  if(dress)lines.push({tone:'plain',text:range});
  return {code:d.current.code,temp:d.current.temp,lines,more:dress?d.current.text:range};
}

// Keep both boards visible when their priorities are close; a clearly more
// urgent task still wins. No user-maintained mirror tags are required.
export function focusTasks(state,now=Date.now(),limit=2) {
  const ranked=prioritiesFor(state,now);
  if(limit<2||ranked.length<2)return ranked.slice(0,limit);
  const other=ranked.find(t=>t.source!==ranked[0].source&&t.score>=ranked[1].score-15);
  return (other?[ranked[0],other,...ranked.filter(t=>t!==ranked[0]&&t!==other)]:ranked).slice(0,limit);
}
