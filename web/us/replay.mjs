import {examples,key} from './examples.mjs';
import {csv,dataURL,directoryURL,readings,shift,sourceError,stationLabel,stationOptions,stations,summarise,today,validate} from './model.mjs';
import {draw,pointAt} from './plot.mjs';

const $=id=>document.getElementById(id);
const put=(id,value)=>{ $(id).textContent=value; };
const unit=v=>v===null?'—':v.toFixed(3)+' m';
const timestamp=iso=>iso.slice(0,16).replace('T',' ')+' UTC';
const fields=()=>({id:$('station').value,from:$('from').value,to:$('to').value});
let historyData, directory=[],current, directoryDate, pendingLink, busy=false;
let gap=false;
function status(message,isError=false) {
  put('status',message);
  $('status').dataset.error=String(isError);
}
function busyState(value) {
  busy=value;
  $('controls').disabled=value;
  for(const button of $('examples').querySelectorAll('button')) button.disabled=value;
}
function updateStations(preferred) {
  const options=stationOptions(directory,$('filter').value);
  const select=$('station');
  select.replaceChildren(...options.map(s=>new Option(stationLabel(s),s.id)));
  if(!options.length) select.add(new Option('No match · try a state code',''));
  if(options.some(s=>s.id===preferred)) select.value=preferred;
  put('count','Gauge · '+options.length+' found');
  $('load').disabled=!options.length;
  put('directory',directory.length+' active tidal gauges in the '+directoryDate.slice(0,10)+' directory. Other seven-digit NOAA IDs also work when data exists.');
}
function prefill(query) {
  $('filter').value=directory.some(s=>s.id===query.id)?'':query.id;
  updateStations(query.id);
  $('from').value=query.from;
  $('to').value=query.to;
}
function showDraft() {
  if(busy) return;
  if(current && key(fields())===key(current.query)) status('');
  else status('Choose Load NOAA data to compare this selection.'+(current?' The chart still shows the previous result.':''));
}
function sourceLinks(query) {
  $('rawLevel').href=dataURL(query,'water_level');
  $('rawTide').href=dataURL(query,'predictions');
  $('official').href='https://tidesandcurrents.noaa.gov/stationhome.html?id='+query.id;
}
function show(query,replay,checked,local,selected) {
  const points=readings(query,replay.water,replay.tides);
  const stats=summarise(points);
  const i=points.findIndex(p=>p.t===selected);
  current={query,points,stats,checked,local,index:i<0?stats.largest:i};
  pendingLink=null;
  put('shared','');
  $('results').hidden=false;
  $('shortcut').hidden=false;
  $('time').max=points.length-1;
  const station=directory.find(s=>s.id===query.id);
  put('gauge',station?stationLabel(station):replay.water.metadata.name+' · '+query.id);
  const span=query.from===query.to?query.from:query.from+' to '+query.to;
  put('period',span+' UTC · '+(local?'Saved replay':'NOAA lookup')+' · Retrieved '+timestamp(checked));
  put('summary',stats.matched+' of '+points.length+' six-minute intervals matched. The average absolute difference was '+unit(stats.meanAbsolute)+'.');
  put('quality',stats.preliminary+' preliminary matches · '+stats.flagged+' matched readings with flags · '+stats.inferred+' inferred readings omitted. '+(stats.preliminary?'Preliminary data may change. ':'')+'Gaps stay blank.');
  $('day').replaceChildren(...points.filter((_,i)=>i%240===0).map(p=>new Option(p.t.slice(0,10))));
  $('records').open=false;
  $('rows').replaceChildren();
  for(const button of $('examples').querySelectorAll('button')) button.setAttribute('aria-pressed',String(local && button.dataset.key===key(query)));
  status('');
  sourceLinks(query);
  inspect(current.index);
}
function plot() {
  if(current) draw($('plot'),current.points,current.index,gap);
}
function setMeasure(isGap) {
  gap=isGap;
  $('gap').setAttribute('aria-pressed',String(gap));
  $('levels').setAttribute('aria-pressed',String(!gap));
  $('legend').hidden=gap;
  put('plot-unit',gap?'Prediction − gauge in metres · Below zero means water above prediction · UTC':'Metres relative to local Mean Lower Low Water · UTC');
  plot();
}
function inspect(index) {
  const {points,query,local}=current;
  const p=points[index];
  if(!p) return;
  current.index=index;
  put('shared','');
  $('time').value=index;
  $('time').setAttribute('aria-valuetext',p.t+' UTC');
  $('previous').disabled=index===0;
  $('next').disabled=index===points.length-1;
  put('stamp',p.t+' UTC');
  put('pred',unit(p.predicted));
  put('actual',unit(p.observed));
  put('diff',unit(p.difference));
  const message=p.difference===null?
    p.predicted===null?'No prediction at this time.':p.quality==='Inferred, omitted'?'NOAA inferred this value. It is excluded from the comparison.':'No usable gauge reading at this time.':
    p.difference===0?'The water matched the predicted level.':'The gauge was '+unit(Math.abs(p.difference))+(p.difference<0?' above':' below')+' the predicted tide.';
  const info=p.observed===null?'':' '+p.quality+(p.flags==='0,0,0,0'?'.':' · NOAA flags '+p.flags+'.');
  put('meaning',message+info);
  $('plot').setAttribute('aria-label',(gap?'Difference':'Water levels')+' at '+$('gauge').textContent+', '+p.t+' UTC. '+message);
  const params=new URLSearchParams({id:query.id,from:query.from,to:query.to,at:p.t});
  if(gap) params.set('view','gap');
  if(!local) params.set('lookup','1');
  $('share').href='#'+params;
  if($('records').open) {
    const day=p.t.slice(0,10);
    const changed=$('day').value!==day;
    $('day').value=day;
    if(changed) table();
    else markRow();
  }
  plot();
}
function markRow() {
  $('rows').querySelector('tr[aria-current]')?.removeAttribute('aria-current');
  $('rows').querySelector('[data-row="'+current.index+'"]')?.setAttribute('aria-current','true');
}
function table() {
  const rows=document.createDocumentFragment();
  current.points.forEach((p,index)=>{
    if(!$('day').value || !p.t.startsWith($('day').value)) return;
    const tr=document.createElement('tr');
    tr.dataset.row=index;
    const btn=document.createElement('button');
    btn.textContent=p.t.slice(11);
    btn.onclick=()=>{ inspect(index); $('time').focus(); };
    tr.insertCell().append(btn);
    for(const v of [p.predicted,p.observed,p.difference]) tr.insertCell().textContent=v===null?'—':v.toFixed(3);
    tr.insertCell().textContent=p.quality;
    tr.insertCell().textContent=p.flags||'—';
    rows.append(tr);
  });
  $('rows').replaceChildren(rows);
  $('rows').parentElement.parentElement.scrollTop=0;
  markRow();
}

async function request(url,product) {
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),30000);
  try {
    const response=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok) throw Error(response.status===429?'NOAA is limiting requests. Try again in a few minutes.':'NOAA returned HTTP '+response.status+'. Try again later.');
    return sourceError(await response.json(),product);
  } catch(error) {
    if(error.name==='AbortError' || error instanceof TypeError || error instanceof SyntaxError)
      throw Error('Could not read NOAA right now. Try a saved replay or retry later.');
    throw error;
  } finally {clearTimeout(timer);}
}
async function load(event) {
  event.preventDefault();
  if(busy) return;
  const query=fields();
  busyState(true);
  try {
    validate(query);
    status('Requesting gauge readings…');
    const water=await request(dataURL(query,'water_level'),'water_level');
    status('Requesting tide predictions…');
    await new Promise(resolve=>setTimeout(resolve,650));
    const tides=await request(dataURL(query,'predictions'),'predictions');
    const selected=pendingLink && key(pendingLink)===key(query)?pendingLink.at:null;
    show(query,{water,tides},new Date().toISOString(),false,selected);
    $('gauge').focus();
  } catch(error) {
    status(error.message+(current?' The previous chart is still shown.':''),true);
  } finally {busyState(false);}
}
async function refresh() {
  busyState(true);
  try {
    status('Retrieving the NOAA gauge directory…');
    const data=await request(directoryURL,'stations');
    const previous=fields();
    directory=stations(data);
    directoryDate=new Date().toISOString();
    prefill(previous);
    status('Updated the gauge list for this visit. Select a station and load its data.');
  } catch(error) {status('Keeping the current station list. '+error.message,true);}
  finally {busyState(false);}
}
function saved(query,selected) {
  prefill(query);
  show(query,historyData.replays[key(query)],historyData.checked,true,selected);
}
function openLink() {
  if(busy) return;
  const params=new URLSearchParams(location.hash.slice(1));
  setMeasure(params.get('view')==='gap');
  if(!params.has('id')) return saved(examples[0]);
  const q={id:params.get('id'),from:params.get('from'),to:params.get('to'),at:params.get('at')};
  try {
    validate(q);
    if(historyData.replays[key(q)] && !params.has('lookup')) saved(q,q.at);
    else {
      pendingLink=q;
      prefill(q);
      $('results').hidden=true;
      $('shortcut').hidden=true;
      current=null;
      status('This shared selection needs a new lookup. Choose Load NOAA data to continue.');
    }
  } catch(error) {
    saved(examples[0]);
    status('Invalid shared selection. Opened the first saved replay instead.',true);
  }
}
async function init() {
  historyData=await (await fetch('./history.json')).json();
  directory=historyData.list;
  directoryDate=historyData.checked;
  $('from').max=$('to').max=today();
  for(const example of examples) {
    const button=document.createElement('button');
    button.textContent=example.label;
    button.dataset.key=key(example);
    button.onclick=()=>{ saved(example); $('gauge').focus(); };
    $('examples').append(button);
  }
  $('filter').oninput=()=>{ updateStations($('station').value); showDraft(); };
  $('from').onchange=()=>{ if($('to').value<$('from').value || Date.parse($('to').value)-Date.parse($('from').value)>30*86400000) $('to').value=$('from').value; showDraft(); };
  $('to').onchange=$('station').onchange=showDraft;
  $('one').onclick=()=>{ $('to').value=$('from').value; showDraft(); };
  $('week').onclick=()=>{ $('from').value=shift(today(),-7); $('to').value=shift(today(),-1);showDraft(); };
  $('random').onclick=()=>{
    const s=directory[Math.floor(Math.random()*directory.length)];
    prefill({id:s.id,from:shift(today(),-1),to:shift(today(),-1)});
    status('Try '+stationLabel(s)+' yesterday in UTC. Choose Load NOAA data to compare.');
  };
  $('lookup').onsubmit=load;
  $('refresh').onclick=refresh;
  for(const id of ['levels','gap']) $(id).onclick=()=>{ setMeasure(id==='gap'); inspect(current.index); };
  $('time').oninput=()=>inspect(+$('time').value);
  $('jump').onclick=()=>inspect(current.stats.largest);
  $('highest').onclick=()=>inspect(current.stats.peak);
  $('previous').onclick=()=>inspect(current.index-1);
  $('next').onclick=()=>inspect(current.index+1);
  $('plot').onclick=e=>inspect(pointAt($('plot'),e.clientX,current.points.length));
  $('records').ontoggle=()=>{
    if($('records').open && current) {$('day').value=current.points[current.index].t.slice(0,10); table();}
  };
  $('day').onchange=table;
  $('export').onclick=()=>{
    const {query,points,checked}=current;
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([csv(query,points,checked)],{type:'text/csv'}));
    a.download='noaa-'+key(query)+'.csv';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  $('share').onclick=e=>{
    e.preventDefault();
    history.replaceState(null,'',$('share').href);
    put('shared','This address now links to the selected reading. Copy it to share.'+(current.local?'':' Opening it requires a fresh NOAA lookup.'));
    const fragment=location.hash;
    navigator.clipboard?.writeText(location.href).then(()=>{
      if(fragment===location.hash && $('shared').textContent) put('shared','Link copied.'+(current.local?'':' Opening it requires a fresh NOAA lookup.'));
    }).catch(()=>{});
  };
  window.addEventListener('hashchange',()=>{ if(location.hash.startsWith('#id=') || !location.hash) openLink(); });
  new ResizeObserver(plot).observe($('canvas'));
  busyState(false);
  openLink();
}
init().catch(()=>status('The saved NOAA examples could not be opened. Reload this page to try again.',true));
