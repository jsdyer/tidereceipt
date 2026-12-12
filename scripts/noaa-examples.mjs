// Build optional historical replays explicitly. Never call a remote service at Pages build time.
import {readFile,writeFile} from 'node:fs/promises';
import {setTimeout as pause} from 'node:timers/promises';
import {directoryURL,stations,dataURL,readings,summarise,sourceError} from '../web/us/model.mjs';
import {examples,key} from '../web/us/examples.mjs';
const local = process.argv[2];
async function load(url,file) {
  if(local) return JSON.parse(await readFile(local+'/'+file+'.json','utf8'));
  await pause(1000);
  const response=await fetch(url,{signal:AbortSignal.timeout(35000)});
  if(!response.ok) throw Error('HTTP '+response.status);
  return response.json();
}
const list = stations(await load(directoryURL,'stations'));
const replays = {};
for(const example of examples) {
  if(!list.some(s=>s.id===example.id)) throw Error('Example missing from station list.');
  const replay={};
  for(const product of ['water_level','predictions']) {
    const raw=sourceError(await load(dataURL(example,product),key(example)+'-'+product),product);
    if(product==='water_level') {
      replay.water={metadata:{id:raw.metadata.id,name:raw.metadata.name},data:raw.data.map(({t,v,q,f})=>({t,v,q,f}))};
    } else replay.tides={predictions:raw.predictions.map(({t,v})=>({t,v}))};
  }
  const points=readings(example,replay.water,replay.tides);
  const stats = summarise(points);
  if(stats.preliminary) throw Error('Examples require verified observations.');
  console.log(example.label,stats,points[stats.largest]);
  replays[key(example)]=replay;
}
const checked = new Date(process.argv[3] || Date.now()).toISOString();
await writeFile(new URL('../web/us/history.json',import.meta.url),JSON.stringify({checked,list,replays})+'\n');
