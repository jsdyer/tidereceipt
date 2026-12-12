// All queries cover inclusive UTC dates and one tidal datum per station.
const dayMs = 86400000;
export const today = () => new Date().toISOString().slice(0,10);
export const shift = (date,days) => new Date(Date.parse(date)+days*dayMs).toISOString().slice(0,10);
export const directoryURL = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=waterlevels';
const validDay = date => /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && shift(date,0) === date;
export function validate({id,from,to},last=today()) {
  if (!/^\d{7}$/.test(id)) throw Error('Select a gauge or enter a seven-digit NOAA station number.');
  if (!validDay(from) || !validDay(to) || from>to || to>last)
    throw Error('Choose a start and end date in order, up to today in UTC.');
  const days = 1+(Date.parse(to)-Date.parse(from))/dayMs;
  if(days>31) throw Error('Choose up to 31 days for six-minute readings.');
  return days;
}
export function dataURL(query,product) {
  validate(query);
  if(!['water_level','predictions'].includes(product)) throw Error('Unknown NOAA product.');
  const params = new URLSearchParams({product,application:'CoolCode_TideReceipt',
    begin_date:query.from.replaceAll('-',''),end_date:query.to.replaceAll('-',''),
    datum:'MLLW',station:query.id,time_zone:'gmt',units:'metric',format:'json'});
  return 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?'+params;
}
export function stations(payload) {
  const seen = new Set();
  const result = [];
  for(const item of payload.stations || []) {
    if(item.tidal!==true || !/^\d{7}$/.test(item.id) || seen.has(item.id) || !item.name?.trim()) continue;
    seen.add(item.id);
    const name = item.name.trim();
    const region = (item.state || '').trim();
    result.push({id:item.id,name,region});
  }
  if(!result.length) throw Error('NOAA did not return a station list.');
  return result.sort((a,b)=>a.name.localeCompare(b.name,'en'));
}
export const stationLabel = s => [s.name, s.region?.length===2 ? s.region : '', s.id].filter(Boolean).join(' · ');
export function stationOptions(entries,text) {
  const q = text.toLowerCase().trim();
  const options = entries.filter(s=>[s.id,s.name,s.region].some(t=>t.toLowerCase().includes(q)));
  if(!options.length && /^\d{7}$/.test(q)) options.push({id:q,name:'Other NOAA gauge',region:''});
  return options;
}
function height(v) {
  return typeof v==='string' && /^-?\d+(?:\.\d+)?$/.test(v.trim()) && Number.isFinite(Number(v)) ? Number(v) : null;
}
export function readings(query,water,tides) {
  const slots = validate(query)*240;
  if(water.metadata?.id!==query.id || !Array.isArray(water.data) || !Array.isArray(tides.predictions))
    throw Error('NOAA did not return both series for this gauge. Try another date or station.');
  const start = Date.parse(query.from);
  const points = Array.from({length:slots},(_,i)=>({
    t:new Date(start+i*360000).toISOString().slice(0,16).replace('T',' '),
    predicted:null,observed:null,quality:'Missing',flags:'',difference:null
  }));
  const position = new Map(points.map(p=>[p.t,p]));
  for(const series of [water.data,tides.predictions]) {
    const seen = new Set();
    for(const item of series) {
      const r=position.get(item.t);
      if(!r) continue;
      if(seen.has(r.t)) throw Error('NOAA sent a repeated time. Try another interval.');
      seen.add(r.t);
      if(series===tides.predictions) { r.predicted=height(item.v); continue; }
      const flags = String(item.f||'');
      if(!/^\d+,[01],[01],[01]$/.test(flags) || !['p','v'].includes(item.q)) {
        r.quality='Unknown quality';
        continue;
      }
      r.flags=flags;
      if(item.q==='v' && flags.split(',')[0]!=='0') {r.quality='Inferred, omitted'; continue;}
      r.observed=height(item.v);
      if(r.observed!==null) r.quality=item.q==='p'?'Preliminary':'Verified';
    }
  }
  for(const p of points) {
    if(p.predicted!==null && p.observed!==null)
      p.difference=Math.round((p.predicted-p.observed)*1000)/1000;
  }
  return points;
}
export function summarise(points) {
  let largest,peak,matched=0,preliminary=0,inferred=0,flagged=0,total=0;
  for(const [i,p] of points.entries()) {
    if(p.quality==='Inferred, omitted') inferred++;
    if(p.difference===null) continue;
    matched++;
    if(p.quality==='Preliminary') preliminary++;
    if(p.flags!=='0,0,0,0') flagged++;
    if(largest===undefined || Math.abs(p.difference)>Math.abs(points[largest].difference)) largest=i;
    if(peak===undefined || p.observed>points[peak].observed) peak=i;
    total+=Math.abs(p.difference);
  }
  if(!matched) throw Error('No six-minute matches. Try a date with gauge coverage or another tidal station.');
  return {matched,largest,peak,preliminary,inferred,flagged,meanAbsolute:total/matched};
}
export function sourceError(data,product) {
  if(data?.error) throw Error('NOAA has no usable '+(product==='water_level'?'gauge readings':'predictions')+' for this selection. Try another date or station.');
  return data;
}
export function csv(query,points,checked) {
  const rows = [['noaa_station','time_utc','prediction_m_mllw','gauge_m_mllw','prediction_minus_gauge_m','gauge_quality','flags','retrieved_utc']];
  for(const p of points) rows.push([query.id,p.t,p.predicted,p.observed,p.difference,p.quality,p.flags,checked]);
  return rows.map(row=>row.map(x=>'"'+(x??'')+'"').join(',')).join('\r\n');
}
