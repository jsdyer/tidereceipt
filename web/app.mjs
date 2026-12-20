import {matchRows,statistics,csv,valueLabel,groupReceipts} from './model.mjs';
import config from './config.mjs';
const $=id=>document.getElementById(id);
const text=(id,value)=>{$(id).textContent=value;};
const el=(tag,value,cls)=>{const node=document.createElement(tag);if(value!==undefined)node.textContent=value;if(cls)node.className=cls;return node;};
const fmt=(value,digits=2)=>value===null?'—':new Intl.NumberFormat('en-CA',{maximumFractionDigits:digits}).format(value);
const when=value=>value ? new Date(value).toISOString().replace('T',' ').slice(0,16)+' UTC':'Not supplied';
let data,activeRows=[];
document.documentElement.style.setProperty('--accent',config.accent);
document.documentElement.style.setProperty('--accent-light',config.tint);
for(const [id,value] of Object.entries(config.text))if($(id))text(id,value);
for(const p of config.method)$('explanation').append(el('p',p));
for(const source of config.sources){const a=el('a',source.label);a.href=source.url;const li=el('li');li.append(a);$('sources').append(li);}
function link(label,href){const a=el('a',label);a.href=href;return a;}
function options(node,values){node.replaceChildren();for(const [value,label] of values){const o=el('option',label);o.value=value;node.append(o);}}
function receipts(){return data.receipts.filter(r=>r.entity===$('entity').value);}
function setReceipts(selectedId){
  const available=receipts();
  const selectedStation=$('entity').selectedOptions[0];
  $('station-summary').href=selectedStation?.dataset.href || './stations/';
  text('station-summary', selectedStation ? 'Read the '+selectedStation.textContent+' station summary' : 'Read the station summary');
  // Show the distinctive collection time first, even on a narrow phone.
  options($('receipt'), available.map(r => {
    const archived = r.provenance === 'published_archive';
    const stamp = archived ? 'Issued ' + when(r.issued_at) : when(r.captured_at);
    const start = r.items[0]?.target_time || r.items[0]?.target;
    const label = stamp + ' · ' + r.items.length + ' points' +
      (start ? ' · starts ' + start.slice(0,10) : '') + (archived ? ' · archived issue' : '');
    return [r.id, label];
  }));
  const selected=available.find(r=>r.id===selectedId) || preferredReceipt(available);
  if(selected) $('receipt').value=selected.id;
  render();
}
function preferredReceipt(available) {
  let partial;
  for(const receipt of available) {
    const rows=matchRows(receipt,data.observations,config.kind);
    if(rows.length && rows.every(p=>p.observed!==null)) return receipt;
    if(!partial && rows.some(p=>p.observed!==null)) partial=receipt;
  }
  return partial;
}
function chart(rows, index = 0) {
  const holder = $('chart'), hour = $('hour');
  holder.replaceChildren();
  holder.onclick = null;
  hour.oninput = null;
  $('reader').hidden = !rows.length;
  if (!rows.length) {
    holder.append(el('p', 'No points match this view.'));
    return;
  }

  const points = rows.slice(0, 120);
  const values = points.flatMap(r => r.observed === null ? [r.value] : [r.value, r.observed]);
  const low = Math.min(...values), high = Math.max(...values);
  const pad = (high - low) * .08 || 1;
  const width = Math.max(240, holder.clientWidth);
  const height = Math.round(Math.min(300, Math.max(205, width * .25)));
  const left = 50, right = width - 10, bottom = height - 30;
  const times = points.map(r => Date.parse(r.target_time || r.target));
  const span = times.at(-1) - times[0];
  const x = i => left + (right - left) * (span ? (times[i] - times[0]) / span : .5);
  const y = v => bottom - (bottom - 10) * (v - low + pad) / (high - low + 2 * pad);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  function draw(tag, attrs, label) {
    const n = document.createElementNS(svg.namespaceURI, tag);
    for (const [key, val] of Object.entries(attrs)) n.setAttribute(key, val);
    if (label) n.textContent = label;
    svg.append(n);
    return n;
  }
  for (let i = 0; i <= 4; i++) {
    const v = low - pad + (high - low + 2 * pad) * i / 4;
    draw('line', {x1:left, x2:right, y1:y(v), y2:y(v), stroke:'#ccdcd9'});
    draw('text', {x:left - 12, y:y(v) + 4, 'text-anchor':'end'}, fmt(v));
  }
  const last = points.length - 1;
  const ticks = last === 0 ? [0] : [0, last];
  if (width > 530 && last > 1) {
    const mid = Math.floor(last / 2);
    if (Math.min(x(mid) - left, right - x(mid)) > 130) ticks.splice(1, 0, mid);
  }
  for (const i of ticks) {
    const anchor = !last ? 'middle' : i === 0 ? 'start' : i === last ? 'end' : 'middle';
    const label = when(times[i]).slice(5);
    draw('text', {x:x(i), y:height - 6, 'text-anchor':anchor},
      width < 285 && i === 0 && last ? label.slice(0,11) : label);
  }

  // A filtered-out hour must not turn into an interpolated reading.
  const connected = i => times[i] - times[i - 1] === 3600000;
  const curve = points.map((r,i) => `${connected(i) ? 'L' : 'M'}${x(i)} ${y(r.value)}`).join(' ');
  draw('path', {d:curve, fill:'none', stroke:config.accent, 'stroke-width':2.6, 'stroke-linejoin':'round'});
  const cursor = draw('line', {y1:7, y2:bottom, stroke:'#213c48', 'stroke-dasharray':'4 3'});
  points.forEach((r,i) => {
    if (!connected(i) && !connected(i + 1)) {
      draw('circle', {cx:x(i), cy:y(r.value), r:5, fill:config.accent});
    }
    if (r.observed === null) return;
    const dot = draw('circle', {cx:x(i), cy:y(r.observed), r:width < 520 ? 2.6 : 4, fill:'#c14e32', stroke:'#fff', 'stroke-width':.8});
    const title = document.createElementNS(svg.namespaceURI, 'title');
    title.textContent = when(times[i]) + ' · ' + valueLabel(r.observed, config.kind) + ' m';
    dot.append(title);
  });
  const mark = draw('circle', {r:7, fill:'none', stroke:'#16354a', 'stroke-width':2});
  holder.append(svg);

  function show(i) {
    hour.value = i;
    const r = points[i];
    cursor.setAttribute('x1', x(i));
    cursor.setAttribute('x2', x(i));
    mark.setAttribute('cx', x(i));
    mark.setAttribute('cy', y(r.value));
    text('stamp', when(times[i]));
    text('predicted', valueLabel(r.value, config.kind) + ' m');
    text('actual', r.observed === null ? 'Pending' : valueLabel(r.observed, config.kind) + ' m');
    text('gap', r.error === null ? '—' : (r.error > 0 ? '+' : '') + fmt(r.error) + ' m');
    hour.setAttribute('aria-valuetext', $('stamp').textContent);
  }
  hour.max = last;
  hour.disabled = !last;
  hour.oninput = () => show(hour.valueAsNumber);
  holder.onclick = event => {
    const bounds = svg.getBoundingClientRect();
    const target = (event.clientX - bounds.left) * width / bounds.width;
    let closest = 0;
    for (let i = 1; i <= last; i++) {
      if (Math.abs(x(i) - target) < Math.abs(x(closest) - target)) closest = i;
    }
    show(closest);
  };
  show(Math.min(index, last));
}
let chartWidth;
if (typeof ResizeObserver !== 'undefined') new ResizeObserver(([entry]) => {
  const width = entry.contentRect.width;
  if (width !== chartWidth && activeRows.length) chart(activeRows, $('hour').valueAsNumber);
  chartWidth = width;
}).observe($('chart'));
function render(){
  const receipt=receipts().find(r=>r.id===$('receipt').value);
  const all=matchRows(receipt,data.observations,config.kind);const stats=statistics(all);
  activeRows=all.filter(r=>$('filter').value==='all'||($('filter').value==='matched'?r.observed!==null:r.observed===null));
  text('matched',`${stats.count} / ${stats.total}`);text('mae',stats.mae===null?'—':`${fmt(stats.mae)} ${config.unit}`);text('bias',stats.bias===null?'—':`${stats.bias>0?'+':''}${fmt(stats.bias)} ${config.unit}`);
  text('mae-help',stats.count?`${stats.count} matched points in this receipt`:'This receipt has no matched outcomes yet');
  $('export').disabled=!activeRows.length;
  $('receipt-meta').replaceChildren();
  if(receipt){$('receipt-meta').append(el('span',`Captured ${when(receipt.captured_at)}`),link('Saved receipt (.json.gz)','./'+receipt.file),link('Source',receipt.source_url));if(receipt.issued_at)$('receipt-meta').append(el('span',`Issued ${when(receipt.issued_at)}`));if(receipt.provenance==='published_archive')$('receipt-meta').append(el('strong','Published archive: retrieved after issue, not captured live.'));}
  const station = $('entity').selectedOptions[0]?.textContent;
  const provider = data.collection.providers.find(p => p.name === station);
  $('provider').hidden = !provider || provider.status === 'collected';
  text('provider', $('provider').hidden ? '' : 'Latest collection at ' + station + ': ' + provider.status);
  text('plot-title', (station || 'Hourly water levels') + ' · metres');
  chart(activeRows);
  text('chart-caption',config.chartCaption + (activeRows.length ? ' Select a point or move the slider to read an hour.' : ''));
  $('rows').replaceChildren();
  for(const r of activeRows.slice(0,150)){
    const tr=el('tr');const target=el('td',when(r.target_time||r.target));if(r.label)target.append(el('small',r.label));tr.append(target);
    tr.append(el('td',valueLabel(r.value,config.kind)),el('td',valueLabel(r.observed,config.kind),r.observed===null?'pending':''));
    tr.append(el('td',r.error===null?'—':`${r.error>0?'+':''}${fmt(r.error)} ${config.unit}`,r.error===null?'pending':r.error>=0?'positive':'negative'));
    tr.append(el('td',config.kind==='transit'?`${fmt(r.lead*60,1)} min`:`${fmt(r.lead,1)} h`));const evidence=el('td');if(r.evidence)evidence.append(link(config.kind==='transit'?r.evidence.method||'Vehicle sighting':'Source receipt','./'+r.evidence.file));else evidence.textContent='Pending';tr.append(evidence);$('rows').append(tr);
  }
  $('empty').hidden=Boolean(activeRows.length);text('empty',all.length?'No points match this filter. Try All points.':'No future predictions were available at this location during the saved collection window.');
  text('table-note',`Showing ${Math.min(activeRows.length,150)} of ${activeRows.length} points. CSV includes every point in this view. Times are UTC. ${config.tableNote}`);
}
$('entity').addEventListener('change', () => {
  const view = new URL(location.href);
  view.searchParams.set('station', $('entity').value);
  view.searchParams.delete('receipt');
  history.replaceState(null, '', view);
  setReceipts();
});
$('receipt').addEventListener('change',()=>{
  const view=new URL(location.href);
  view.searchParams.set('station',$('entity').value);
  view.searchParams.set('receipt',$('receipt').value);
  history.replaceState(null,'',view);
  render();
});$('filter').addEventListener('change',render);
$('export').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([csv(activeRows,config.kind)],{type:'text/csv;charset=utf-8'}));const a=link('Download',url);a.download=config.id+'-comparison.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
try{
 const response=await fetch('./data/index.json');if(!response.ok)throw new Error('Data unavailable');data=await response.json();
 text('archive-date',data.archive_began.slice(0,10));text('archive-count',`${data.archive_count.toLocaleString()} permanent source receipts`);
 text('status',`Latest collection: ${when(data.collection.checked_at)}`);
 text('coverage',data.collection.providers.map(p=>`${p.name}: ${p.status}`).join(' · '));
 const age=(Date.now()-Date.parse(data.collection.checked_at))/3600000;if(age>config.staleHours)text('status',`Collection is overdue. Last checked ${when(data.collection.checked_at)}. Showing saved data.`);
 const stations = groupReceipts(data.receipts);
 const stationLinks=new Map([...$('entity').options].map(o=>[o.value,o.dataset.href]));
 options($('entity'),stations);
 for(const option of $('entity').options){
   if(stationLinks.has(option.value)) option.dataset.href=stationLinks.get(option.value);
 }
 const station = new URLSearchParams(location.search).get('station');
 if (stations.some(([code]) => code === station)) $('entity').value=station;
 else {
   const example=preferredReceipt(data.receipts);
   if(example) $('entity').value=example.entity;
 }
 setReceipts(new URLSearchParams(location.search).get('receipt'));
}catch(error){text('status','The saved data could not be loaded. Reload the page or use the repository archive.');$('export').disabled=true;console.error(error);}
