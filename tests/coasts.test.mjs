import {test} from "node:test";
import assert from "node:assert/strict";
import {summarize, closest, sharedDays, series, csv} from "../web/coasts/model.mjs";

const day = "2026-11-01";
const day3 = "2026-11-03";
const gauge = (name, base, delta) => {
  const values = Array.from({length:24},(_,i)=>base + i*delta);
  return {name, days:{[day]:{values}, [day3]:{values}}};
};
const a = gauge("Canada",5,0.1);
const b = gauge("Dutch",-7,0.1);
const c = gauge("Other",5,0.2);
test("each gauge keeps its own zero",()=>{
  const x = summarize(a.days[day].values);
  assert.equal(x.range,2.3);
  assert.deepEqual(x,summarize(b.days[day].values));
  assert.equal(x.high,23);
  assert.throws(()=>summarize([1,2]));
  assert.throws(()=>summarize(Array(24).fill(NaN)));
});
test("ranking uses range not absolute height and excludes missing dates",()=>{
  const rank = closest(2.3,{b,c,missing:{days:{}}},day);
  assert.deepEqual(rank.map(r=>r.gap),[0,2.3]);
  assert.equal(rank[0].id,"b");
});
test("calendar gaps remain in the daily data, and exports follow the active view",()=>{
  const dates=sharedDays(a,b), rows=series(a,b,day,dates,true);
  assert.equal(rows[1].x-rows[0].x,2);
  assert.equal(rows[0].a,rows[0].b);
  assert.match(csv(rows,"07735","hoekvanholland",true),/RWS_hoekvanholland_hourly_range_m/);
  const hourly=series(a,c,day,dates,false);
  assert.equal(hourly.length,24);
  assert.match(csv(hourly,"07735","hoekvanholland",false),/2026-11-01 00:00,0,0/);
});
