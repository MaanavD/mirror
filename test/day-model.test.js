import test from 'node:test';
import assert from 'node:assert/strict';
import {skyFor,aheadFor,alarmFor,lightingFor,localInstant,prioritiesFor,comfortFor,focusTasks,firstMeetingTomorrow,cutoffsFor,streamFor,headlineFor,lastNightFor,nightSkincareFor} from '../public/day-model.js';
import {nightFor,parseSleepPlan,sleepSchedule} from '../public/sleep-model.js';
import {taskRecords,pickProperties} from '../src/modules/notion.js';
import {shapeAgenda} from '../src/modules/calendar.js';
const zone='America/Los_Angeles',now=Date.parse('2026-09-06T18:00:00Z');
const entry=data=>({data,stale:false,fetchedAt:now});
const at=hour=>new Date(localInstant('2026-09-06',hour,zone)).toISOString();
const event=(id,start,end,extra={})=>({id,title:id,start:at(start),end:at(end),...extra});
const state=events=>({modules:{calendar:entry({configured:true,timeZone:zone,events}),wellness:entry({dayWindow:{wakeAt:at(8),bedtimeAt:at(23),wakeSource:'eight_sleep',bedtimeSource:'estimated',estimated:true}})}});
test('civil conversion follows DST and midnight rollover',()=>{
 assert.equal(new Date(localInstant('2026-03-08',8,zone)).toISOString(),'2026-03-08T15:00:00.000Z');
 assert.equal(new Date(localInstant('2026-11-01',8,zone)).toISOString(),'2026-11-01T16:00:00.000Z');
 assert.equal(new Date(localInstant('2026-09-06',24,zone)).toISOString(),'2026-09-07T07:00:00.000Z');
});


test('first meeting tomorrow skips a dance practice',()=>{
 const meeting={id:'meeting',title:'Standup',allDay:false,start:new Date(localInstant('2026-09-07',9,zone)).toISOString(),end:new Date(localInstant('2026-09-07',10,zone)).toISOString(),busy:true};
 const dance={id:'dance',title:'Raj Dance practice',allDay:false,start:new Date(localInstant('2026-09-07',8,zone)).toISOString(),end:new Date(localInstant('2026-09-07',9,zone)).toISOString(),busy:true};
 assert.equal(firstMeetingTomorrow(entry({configured:true,timeZone:zone,events:[dance,meeting]}),now,zone).title,'Standup');
});

test('cutoffs count back from bed; caffeine is a window',()=>{
 const bed=localInstant('2026-09-07',0,zone,30);
 const {cutoffs,next}=cutoffsFor(bed,localInstant('2026-09-06',13,zone,30));
 assert.deepEqual(cutoffs.map(c=>[c.id,c.at]),[
  ['caffeine',localInstant('2026-09-06',12,zone,30)],['exercise',localInstant('2026-09-06',20,zone,30)],
  ['food',localInstant('2026-09-06',20,zone,30)],['blue-light',localInstant('2026-09-06',22,zone,30)],
  ['screens',localInstant('2026-09-06',23,zone,30)],
  ['skincare',localInstant('2026-09-06',23,zone,45)]]);
 assert.equal(cutoffs[0].atEnd,localInstant('2026-09-06',14,zone,30));
 assert.equal(next.id,'caffeine','inside the window it is still the live cutoff');
 assert.equal(cutoffsFor(bed,localInstant('2026-09-06',21,zone,15)).next.id,'blue-light');
});

test('nightSkincareFor rotates across weekly treatment phases',()=>{
 // 2026-10-04 is Sunday (pen night)
 assert.match(nightSkincareFor('2026-10-04').title, /Pen 0\.5mm/);
 assert.match(nightSkincareFor('2026-10-04').sub, /Pure HA/);
 // 2026-10-05 is Monday (post-pen barrier rest)
 assert.match(nightSkincareFor('2026-10-05').title, /Barrier/);
 assert.match(nightSkincareFor('2026-10-05').sub, /Post-pen/);
 // 2026-10-06 is Tuesday (tretinoin active)
 assert.match(nightSkincareFor('2026-10-06').title, /Tretinoin/);
 // 2026-10-09 is Friday (pre-pen pause)
 assert.match(nightSkincareFor('2026-10-09').title, /Barrier/);
 assert.match(nightSkincareFor('2026-10-09').sub, /Pre-pen/);
});

// Fixtures are stamped as just fetched at whatever instant a test asks about.
const at_=(s,t)=>{for(const e of Object.values(s.modules))if(!e.stale)e.fetchedAt=t;return s;};
const sched=(s,t)=>sleepSchedule({now:t,zone,calendar:at_(s,t).modules.calendar,wellness:s.modules.wellness});

test('stream: one chronological list with gaps, the next cutoff and bed',()=>{
 const s=state([event('a',10,12),event('b',11,13),event('free',15,16,{busy:false}),event('dinner',19,20),event('day',8,23,{allDay:true})]);
 const t=localInstant('2026-09-06',11,zone,30),st=streamFor(s,t,sched(s,t));
 assert.deepEqual(st.rows.map(r=>r.kind+(r.id?':'+r.id:'')),['event:a','event:b','cutoff:caffeine','gap','event:dinner','gap','cutoff:magnesium','bed']);
 assert.equal(st.rows[0].now,true);
 assert.deepEqual(st.allDay,['day']);
});

test('stream: magnesium glycinate sits 10h before getting up, whatever the calendar says',()=>{
 const t=localInstant('2026-09-06',11,zone,30),s=state([]),sleep=sched(s,t);
 const row=streamFor(s,t,sleep).rows.find(r=>r.id==='magnesium');
 assert.equal(row.title,'Magnesium glycinate');
 assert.equal(row.at,sleep.wakeAt-10*60*60000);
 // An alarm moves it, and the meal and exercise rows it can land on keep their own names.
 const early={...sleep,wakeAt:sleep.bedAt+6*60*60000},rows=streamFor(s,t,early,{allCutoffs:true}).rows;
 assert.equal(rows.find(r=>r.id==='magnesium').at,early.bedAt-4*60*60000);
 assert.equal(rows.find(r=>r.id==='magnesium').title,'Magnesium glycinate');
 assert.equal(rows.find(r=>r.id==='exercise').title,'Finish exercise · last meal');
 // Once due it stays until bed, and is gone after that.
 const due=streamFor(s,row.at+30*60000,sleep).rows.find(r=>r.id==='magnesium');
 assert.equal(due.live,true);
 assert.equal(streamFor(s,sleep.bedAt+60000,sleep).rows.some(r=>r.id==='magnesium'),false);
});

test('stream: a stale calendar never claims free time',()=>{
 const s=state([event('a',14,15)]);s.modules.calendar.stale=true;
 const st=streamFor(s,now,sched(s,now));
 assert.equal(st.calendarReady,false);
 assert.deepEqual(st.rows.filter(r=>r.kind==='gap'||r.kind==='event'),[]);
});

test('stream: nothing left today brings tomorrow forward',()=>{
 const s=state([{id:'t',title:'Planning',allDay:false,start:new Date(localInstant('2026-09-07',10,zone)).toISOString(),end:new Date(localInstant('2026-09-07',11,zone)).toISOString()}]);
 const st=streamFor(s,now,sched(s,now));
 assert.equal(st.tomorrow[0].title,'Planning');
});

test('headline: soon beats now; next otherwise',()=>{
 const s=state([event('current',10,12),event('review',12,13)]);
 const at1150=localInstant('2026-09-06',11,zone,50),sc=sched(s,at1150);
 assert.equal(headlineFor(s,at1150,sc).tone,'soon');
 const at11=localInstant('2026-09-06',11,zone);
 const h=headlineFor(s,at11,sched(s,at11));
 assert.equal(h.tone,'now');assert.equal(h.eventId,'current');assert.equal(h.detail,'until 12:00 PM · 1h left');
 const at9=localInstant('2026-09-06',9,zone);
 assert.equal(headlineFor(s,at9,{...sched(s,at9),phase:'day'}).title,'current');
});

test('headline: wind-down, bedtime and morning speak about sleep',()=>{
 const s=state([]);
 const wind=localInstant('2026-09-06',23,zone);
 assert.equal(headlineFor(s,wind,sched(s,wind)).title,'Bed in 1h 30m');
 const late=localInstant('2026-09-07',0,zone,45);
 assert.equal(headlineFor(s,late,sched(s,late)).title,'Sleep now: 7h 45m');
 const morning=localInstant('2026-09-06',9,zone);
 s.modules.wellness=entry({dayWindow:{lastNight:{wakeAt:at(8),durationHours:7.5,score:88}}});
 const sc=sched(s,morning);
 const h=headlineFor(s,morning,sc);
 assert.equal(h.label,'Good morning');
 assert.equal(lastNightFor(s,morning).asleep,'7h 30m');
});

test('priorities exclude agent work, respect local dates and review status',()=>{
 const s=state([]);s.modules.workboard=entry({items:[{id:'agent',title:'Agent',status:'Agent working',due:'2026-09-06'},{id:'blocked',title:'Blocked',status:'Blocked'},{id:'review',title:'Review',status:'Review',due:'2026-09-05'},{id:'done',title:'Done',status:'Done'}]});
 s.modules.notion=entry({items:[{id:'due',title:'Due',due:'2026-09-07T01:00:00Z'},{id:'old',title:'Old',due:'2026-08-01'}]});
 const tasks=prioritiesFor(s,now);assert.deepEqual(tasks.map(t=>t.id),['due','review','old']);assert.equal(tasks[0].reason,'Due today');assert.equal(tasks[1].reason,'Ready for your review');
});

test('comfort handles snow, invalid dates and stale data',()=>{
 assert.equal(comfortFor(entry({current:{temp:2},hours:[{at:'bad',code:61},{at:at(12),code:73}]}),now,zone),'Snow around 12:00 PM');
 const e=entry({current:{temp:10},hours:[{at:at(12),temp:16,code:1}]});assert.equal(comfortFor(e,now,zone),'Warming to 16° later');e.stale=true;assert.equal(comfortFor(e,now,zone),null);
});

test('personal records retain true status, due date and done rows',()=>{
 const props=pickProperties({properties:{Task:{type:'title'},Status:{type:'status'},Due:{type:'date'}}});
 const row=(id,status)=>({id,properties:{Task:{title:[{plain_text:id}]},Status:{status:{name:status}},Due:{date:{start:'2026-09-06'}}}});
 const records=taskRecords([row('open','In progress'),row('done','Done'),{...row('deleted','Done'),in_trash:true}],props);
 assert.equal(records.length,2);assert.equal(records[0].status,'In progress');assert.equal(records[1].done,true);assert.equal(records[0].due,'2026-09-06');
});

test('calendar retains previous day and transparency for overnight timeline',()=>{
 const result=shapeAgenda([{id:'free',summary:'Free reminder',transparency:'transparent',start:{dateTime:'2026-09-05T15:00:00-07:00'},end:{dateTime:'2026-09-05T16:00:00-07:00'}}],{now:new Date('2026-09-06T02:00:00-07:00'),timeZone:zone});
 assert.equal(result.events.length,1);assert.equal(result.events[0].busy,false);assert.equal(result.today.length,0);
});

test('focus balances sources only when priorities are close',()=>{
 const s=state([]);s.modules.notion=entry({items:[{id:'a',title:'A',due:'2026-09-06'},{id:'b',title:'B',due:'2026-09-06'}]});s.modules.workboard=entry({items:[{id:'c',title:'C',status:'Review'}]});
 assert.deepEqual(focusTasks(s,now).map(t=>t.id),['a','c']);
 s.modules.workboard.data.items[0].status='Inbox';assert.deepEqual(focusTasks(s,now).map(t=>t.id),['a','b']);
});

test('lighting row always includes all four lamps and distinguishes off from unavailable',()=>{
 const unknown=['unknown','unknown','unknown','unknown'],data={lights:[{entityId:'light.hue_iris_1',name:'Iris',on:true,brightness:128}]};
 assert.deepEqual(lightingFor(entry(data),now).map(l=>[l.name,l.status,l.percent]),[['Go','unknown',null],['Iris','on',50],['Lamp','unknown',null],['Lantern','unknown',null]]);
 assert.deepEqual(lightingFor(null,now).map(l=>l.status),unknown);
 assert.deepEqual(lightingFor({...entry(data),stale:true},now).map(l=>l.status),unknown);
 assert.deepEqual(lightingFor(entry(data),now+61000).map(l=>l.status),unknown);
 const off=lightingFor(entry({lights:[{entityId:'light.hue_iris_1',on:false,brightness:128}]}),now)[1];
 assert.equal(off.status,'off');assert.equal(off.percent,null);
});

test('an optional early meeting does not pull bed forward',()=>{
 const flight=extra=>({id:'f',title:'Flight',allDay:false,busy:true,start:new Date(localInstant('2026-09-07',6,zone)).toISOString(),end:new Date(localInstant('2026-09-07',7,zone)).toISOString(),...extra});
 const bed=extra=>nightFor('2026-09-06',{now,zone,calendar:entry({configured:true,timeZone:zone,events:[flight(extra)]})}).bedAt;
 assert.equal(bed(),localInstant('2026-09-06',21,zone,30));
 assert.equal(bed({optional:true}),localInstant('2026-09-07',0,zone,30));
});

test('a sleep plan changes the latest bed from its evening on',()=>{
 const plan=parseSleepPlan('2026-09-07:23:30, nonsense'),bed=day=>nightFor(day,{zone,now,options:{plan}}).bedAt;
 assert.equal(plan.length,1);
 assert.equal(bed('2026-09-06'),localInstant('2026-09-07',0,zone,30));
 assert.equal(bed('2026-09-07'),localInstant('2026-09-07',23,zone,30));
});

test('headline: time to leave takes over within the hour, for the event it was worked out for',()=>{
 const s=state([event('Dinner',19,21,{location:'Valencia Street'})]),t=localInstant('2026-09-06',18,zone,12);
 s.modules.calendar.fetchedAt=t;
 const sc=sched(s,t),leaveByMs=localInstant('2026-09-06',18,zone,38),leave=data=>{s.modules.leaveby={...entry({eventTitle:'Dinner',leaveByMs,driveMin:14,...data}),fetchedAt:t};return headlineFor(s,t,sc);};
 const h=leave();
 assert.deepEqual([h.tone,h.label,h.title,h.detail],['soon','Leave in 26 min','Dinner','7:00 PM · 14 min drive · Valencia Street']);
 assert.equal(leave({leaveByMs:t-60000}).label,'Leave now');
 assert.equal(leave({eventTitle:'Other'}).label,'Next');
 assert.equal(leave({leaveByMs:t+61*60000}).label,'Next');
 assert.equal(leave({driveMin:400}).label,'Next','a bad address');
});

test('alarm: named beside bed, missing at wind-down, silent when nobody knows',()=>{
 const wind=localInstant('2026-09-06',23,zone),s=state([]),sc=sched(s,wind),tm=(h,m=0,day='2026-09-07')=>new Date(localInstant(day,h,zone,m)).toISOString();
 const set=data=>{s.modules.alarm={...entry({known:true,at:null,echo:null,bed:null,alone:false,lampsAt:null,...data}),fetchedAt:wind};return alarmFor(s,wind,sc,zone);};
 assert.deepEqual(set({at:tm(8),echo:tm(8),bed:tm(7,55),lampsAt:tm(7,45)}),{at:localInstant('2026-09-07',8,zone),how:'Eight Sleep 7:55 AM · lights 7:45 AM'});
 assert.equal(headlineFor(s,wind,sc).detail,'nothing early tomorrow');
 assert.equal(set({at:tm(8),bed:tm(8),alone:true}).how,'Eight Sleep only');
 assert.equal(set({at:tm(8),bed:tm(8),echo:tm(9)}).how,'Echo 9:00 AM');
 assert.equal(set({at:tm(8,0,'2026-09-08'),echo:tm(8,0,'2026-09-08'),alone:true}).at,null,'the morning after next is not tonight');
 set({});assert.match(headlineFor(s,wind,sc).detail,/^No alarm set/);
 assert.equal(headlineFor(s,wind,sc).tone,'soon');
 assert.equal(set({known:false}),null);
 assert.equal(headlineFor(s,wind,sc).detail,'nothing early tomorrow');
});

test('coming up: flights and plans together, nothing already on the glass',()=>{
 const s=state([]),plan=(title,from,to=from,extra={})=>({title,from,to,kind:'plan',tentative:false,...extra});
 s.modules.countdown=entry({items:[{kind:'flight',label:'ATHENS',days:9,via:['TORONTO']}]});
 s.modules.year=entry({plans:[plan('Company off','2026-09-01','2026-09-08'),plan('Layover','2026-09-07'),plan('Cabin','2026-09-20','2026-09-22'),plan('HK','2026-09-29','2026-10-03',{tentative:true}),plan('Wedding','2026-12-01')]});
 assert.deepEqual(aheadFor(s,now,zone,{skip:['Layover']}),[{days:9,title:'Athens',kind:'Trip · via Toronto'},{days:14,title:'Cabin',kind:'Sep 20–22'},{days:23,title:'HK',kind:'Sep 29–Oct 3 · maybe'}]);
 assert.deepEqual(aheadFor(state([]),now,zone),[]);
});

test('stream: a months-long stay is not today\'s news',()=>{
 const day=(title)=>({id:title,title,allDay:true,start:new Date(localInstant('2026-09-01',0,zone)).toISOString(),end:new Date(localInstant('2026-12-01',0,zone)).toISOString()});
 assert.deepEqual(streamFor(state([day('Stay at Flat'),day('Company off')]),now,sched(state([]),now)).allDay,['Company off']);
});

test('weather: only what matters at that hour',()=>{
 const zoneAt=(h,m=0)=>localInstant('2026-09-06',h,zone,m),iso=t=>new Date(t).toISOString();
 const sky=(h,phase,{code=2,wetAt=null,dryAt=null,uv=6}={})=>{
  const t=zoneAt(h),fetched=data=>({data,stale:false,fetchedAt:t});
  const hours=[...Array(12)].map((_,i)=>h+i).filter(x=>x<24).map(x=>({at:iso(zoneAt(x)),temp:15,code:wetAt!=null&&x>=wetAt&&(dryAt==null||x<dryAt)?61:2}));
  return skyFor({modules:{weather:fetched({current:{temp:15,code,text:'x'},today:{hi:18,lo:11},tomorrow:{hi:20,lo:12,code:61,text:'light rain'},hours}),
   astro:fetched({uvHours:[8,11,13,15].map((x,i)=>({at:iso(zoneAt(x)),uv:[1,uv/2,uv,uv/2][i]}))})}},t,zone,phase);
 };
 const lines=s=>s.lines.map(l=>l.text);
 assert.deepEqual(lines(sky(9,'morning')),['UV 3+ from 11 AM']);
 assert.deepEqual(lines(sky(12,'day')),['UV 6 until 4 PM']);
 assert.deepEqual(lines(sky(12,'day',{wetAt:15})),['Rain around 3 PM','UV 6 until 4 PM']);
 assert.deepEqual(lines(sky(18,'day')),[],'the sun is done');
 assert.deepEqual(lines(sky(9,'morning',{uv:2})),['H 18° L 11°'],'low UV is not news; what to wear is');
 assert.deepEqual(lines(sky(14,'day',{uv:2})),[]);
 assert.deepEqual(lines(sky(18,'day',{code:61,wetAt:18,dryAt:21})),['Rain until 9 PM']);
 assert.deepEqual([sky(23,'winddown').temp,sky(23,'winddown').code,lines(sky(23,'winddown'))],[20,61,['high tomorrow']]);
 assert.equal(sky(0,'winddown'),null,'past midnight, tomorrow is a day off');
});

test('headline: a free evening says nothing',()=>{
 const s=state([]),t=localInstant('2026-09-06',20,zone);s.modules.calendar.fetchedAt=t;
 assert.equal(headlineFor(s,t,sched(s,t)).tone,'none');
 s.modules.calendar.stale=true;assert.equal(headlineFor(s,t,sched(s,t)).label,'Calendar');
});

test('the morning shows provisional duration without inventing a wake or borrowing an average',()=>{
 const s=state([]),w=s.modules.wellness;
 w.data={score:91,dayWindow:{pendingNight:{asOf:at(10),durationHours:7.43}}};
 assert.deepEqual(lastNightFor(s,now),{hours:7.43,asleep:'7h 26m',wakeAt:null,score:null,pending:true});
 w.data.dayWindow.lastNight={wakeAt:at(10),durationHours:7.5,score:82};
 assert.equal(lastNightFor(s,now).pending,false);
 assert.equal(lastNightFor(s,now).score,82);
 w.stale=true;
 assert.equal(lastNightFor(s,now),null);
});
