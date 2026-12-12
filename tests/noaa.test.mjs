import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {csv,dataURL,readings,sourceError,stations,stationOptions,summarise,validate} from '../web/us/model.mjs';
import {examples,key} from '../web/us/examples.mjs';
import {pointAt} from '../web/us/plot.mjs';
const data=JSON.parse(readFileSync(new URL('../web/us/history.json',import.meta.url)));
const query={id:'9414290',from:'2024-01-01',to:'2024-01-01'};
const t='2024-01-01 00:00';
const sample={t,v:'0',q:'v',f:'0,0,0,0'};
const pair=(gauge,predictions)=>readings(query,{metadata:{id:query.id},data:gauge},{predictions});

test('Station filtering, historical IDs and anonymous query scope',()=>{
  const list=stations({stations:[{id:'0123456',tidal:true,name:'New entry',state:'ZZ'},
    {id:'1234567',tidal:false,name:'Lake'},{id:'0123456',tidal:true,name:'duplicate'}]});
  assert.equal(list.length,1);
  assert.equal(stationOptions(list,'zz')[0].id,'0123456');
  assert.equal(stationOptions(list,'new ENTry')[0].id,'0123456');
  assert.equal(stationOptions(list,'1234567')[0].id,'1234567');
  assert.equal(stationOptions(list,'00000').length,0);
  assert.throws(()=>stations({stations:[]}));
  for(const product of ['predictions','water_level']) {
    const u=new URL(dataURL(query,product));
    assert.equal(u.hostname,'api.tidesandcurrents.noaa.gov');
    assert.deepEqual(Object.fromEntries(u.searchParams),{product,application:'CoolCode_TideReceipt',begin_date:'20240101',
      end_date:'20240101',station:query.id,units:'metric',datum:'MLLW',time_zone:'gmt',format:'json'});
  }
  assert.throws(()=>dataURL(query,'weather'));
});
test('Strict inclusive UTC range checks',()=>{
  assert.equal(validate({...query,to:'2024-01-31'}),31);
  for(const extra of [{from:'2023-02-29'},{to:'2024-02-01'},{to:'2023-12-31'},{to:'x'},
    {to:'2999-01-01'},{id:'9414290&station=1111111'}]) assert.throws(()=>validate({...query,...extra}));
  assert.equal(validate({...query,from:'2024-02-29',to:'2024-03-01'}),2);
});
test('Only exact six-minute matches, blank values stay blank, inferred omitted and preliminary flags retained',()=>{
  const at=i=>'2024-01-01 00:'+String(i*6).padStart(2,'0');
  const points=pair([sample,{...sample,t:at(1),v:''},{...sample,t:at(2),v:'3',f:'1,0,0,0'},
    {...sample,t:at(3),v:'2.302',f:'3,0,0,0',q:'p'},{...sample,t:at(4),q:'x'},
    {...sample,t:at(5),v:'-1'},{...sample,t:'2024-01-01 00:01',v:'12'}],
    [4,1,0,2,3,6].map(i=>({t:at(i),v:'1.101'})));
  assert.equal(points.length,240);
  assert.equal(points[0].difference,1.101);
  assert.equal(points[3].difference,-1.201);
  assert.deepEqual(points.slice(0,7).map(p=>p.observed),[0,null,null,2.302,null,-1,null]);
  const stats=summarise(points);
  assert.equal(stats.matched,2);assert.equal(stats.inferred,1);assert.equal(stats.preliminary,1);
  assert.equal(stats.flagged,1);assert.equal(stats.peak,3);assert.equal(stats.largest,3);
  const output=csv(query,points,data.checked).split('\r\n');
  assert.equal(output.length,241);
  assert.match(output[4],/"Preliminary","3,0,0,0"/);
  assert.match(output[6],/"","-1",""/);
});
test('Reject misidentified, empty and duplicate replies',()=>{
  assert.throws(()=>readings(query,{metadata:{id:'9999999'},data:[sample]},{predictions:[sample]}));
  assert.throws(()=>pair([sample,sample],[sample]));
  assert.throws(()=>summarise(pair([sample],[])));
  assert.throws(()=>sourceError({error:{message:'failure'}},'predictions'));
});
test('Each saved example has real paired readings and preserves the source time and sign',()=>{
  for(const example of examples) {
    const {water,tides}=data.replays[key(example)];
    const rows=readings(example,water,tides);
    assert.ok(summarise(rows).matched>0);
    assert.equal(summarise(rows).preliminary,0);
    if(key(example)==='8518750_2012-10-29_2012-10-30'){
      const m=summarise(rows);
      assert.equal(m.matched,474);
      assert.equal(rows[m.largest].difference,-2.843);
      assert.equal(rows[m.largest].t,'2012-10-30 01:24');
    }
  }
});
test('Pick nearest chart point and clamp to plotted range',()=>{
  const canvas={getBoundingClientRect:()=>({left:10,width:256})};
  assert.equal(pointAt(canvas,5,101),0);
  assert.equal(pointAt(canvas,154,101),50);
  assert.equal(pointAt(canvas,300,101),100);
});
