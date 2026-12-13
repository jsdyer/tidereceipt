import { closest, csv, hour, series, sharedDays, summarize } from "./model.mjs";

const $ = id => document.getElementById(id);
const metres = n => Number(n.toFixed(3)).toLocaleString("en-CA", {minimumFractionDigits:2, maximumFractionDigits:3}) + " m";
const dayLabel = d => new Date(d).toLocaleDateString("en-CA", {timeZone:"UTC", day:"numeric", month:"short", year:"numeric"});
const isGap = (x, y) => y - x > 1;
const set = (id, text) => $(id).textContent = text;
const node = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
const action = (text, handler) => {
  const btn = node("button", text);
  btn.onclick = handler;
  return btn;
};

let data, a, b, dates, day, rows, index, daily = false, tick = 12, scale;
const plot = $("plot");

function mark(tag, attrs, text = "") {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
  element.textContent = text;
  plot.append(element);
  return element;
}

function draw() {
  if (!rows?.length || $("results").hidden) return;
  const w = plot.clientWidth, h = plot.clientHeight;
  if (w < 100 || h < 100) return;
  const ys = rows.flatMap(r => [r.a, r.b]);
  const lo = Math.min(0, ...ys), hi = Math.max(0, ...ys);
  const target = Math.max(.01, (hi - lo) / 4);
  const factor = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 2.5, 5, 10].find(v => v * factor >= target) * factor;
  const floor = Math.floor(lo / step), ceil = Math.max(floor + 1, Math.ceil(hi / step));
  const x = v => rows.length === 1 ? w / 2 : 38 + (v - rows[0].x) * (w-50) / (rows.at(-1).x - rows[0].x);
  const y = v => 14 + (ceil - v / step) / (ceil - floor) * (h-44);
  scale = {x, y};
  plot.replaceChildren();
  plot.setAttribute("viewBox", "0 0 " + w + " " + h);
  plot.setAttribute("aria-label", "Water level " + (daily ? "ranges" : "changes") + " in metres at " + a.name + " and " + b.name);
  for (let i = floor; i <= ceil; i++) {
    const v = i * step;
    mark("line", {x1:38,x2:w-12,y1:y(v),y2:y(v),stroke:i ? "#d6e2e5" : "#8299a1"});
    mark("text", {x:31, y:y(v)+4, "text-anchor":"end"}, String(+v.toFixed(3)));
  }
  const n = Math.min(w < 520 ? 2 : 5, rows.length-1);
  for (let k = 0; k <= n; k++) {
    const r = rows[Math.round(k * (rows.length - 1) / (n || 1))];
    const anchor = n === 0 ? "middle" : k === n ? "end" : k === 0 ? "start" : "middle";
    mark("text", {x:x(r.x),y:h-6,"text-anchor":anchor},daily ? r.label.slice(5) : hour(r.x));
  }
  for (const key of ["a","b"]) {
    const line = rows.map((r,i) => (!i || isGap(rows[i-1].x, r.x) ? "M" : "L") + x(r.x) + " " + y(r[key])).join(" ");
    mark("path",{d:line,fill:"none",class:key,"stroke-width":2.5,"stroke-dasharray":key==="b"?"7 4":"none"});
    if (daily) for (const r of rows) mark("circle",{cx:x(r.x),cy:y(r[key]),r:2.4,class:key});
  }
  mark("line", {id:"pointer",y1:5,y2:h-24,stroke:"#526773","stroke-dasharray":"3 3"});
  for (const key of ["a","b"]) mark("circle",{id:"point-"+key,r:5,class:key});
  cursor();
}

function cursor() {
  const r = rows[index];
  $("time").value = index;
  $("prev").disabled = index === 0;
  $("next").disabled = index === rows.length-1;
  set("stamp",daily ? dayLabel(r.label) : hour(index) + " UTC");
  set("readA", a.name + " " + metres(r.a));
  set("readB", b.name + " " + metres(r.b));
  $("time").setAttribute("aria-valuetext", [$("stamp"),$("readA"),$("readB")].map(el=>el.textContent).join(", "));
  if (scale && $("pointer")) {
    const cx = scale.x(r.x);
    for (const attr of ["x1","x2"]) $("pointer").setAttribute(attr,cx);
    for (const key of ["a","b"]) {
      $("point-"+key).setAttribute("cx",cx);
      $("point-"+key).setAttribute("cy",scale.y(r[key]));
    }
  }
  const params = new URLSearchParams({ca:$("ca").value,nl:$("nl").value,day,hour:tick,view:daily?"days":"hours"});
  const hash = "#" + params.toString();
  if (location.hash !== hash) history.replaceState(null,"",hash);
  $("share").href = hash;
}

function details() {
  const first = summarize(a.days[day].values), second = summarize(b.days[day].values);
  for (const [key,gauge,stat] of [["A",a,first],["B",b,second]]) {
    set("name"+key, gauge.name + " · daily range");
    set("range"+key, metres(stat.range));
    set("extremes"+key,"Low " + hour(stat.low) + " · High " + hour(stat.high) + " UTC");
  }
  const gap = +(first.range - second.range).toFixed(3);
  set("meaning", "On " + dayLabel(day) + ", " + (gap === 0 ? "both gauges had the same hourly range." :
    "the range at " + a.name + " was " + metres(Math.abs(gap)) + (gap > 0 ? " greater" : " smaller") + " than at " + b.name + "."));
  const ranked = closest(first.range, data.nl, day);
  const names = ranked.filter(g=>g.gap===ranked[0].gap).map(g=>g.name);
  set("closest", names.join(" and ") + " · " + metres(ranked[0].gap) + " from " + a.name + "’s range. Select a gauge to see whether the highs and lows happened at similar times.");
  $("matches").replaceChildren(...ranked.map(g=>{
    const button = action(g.name,()=>choose($("ca").value, g.id, day, false));
    button.setAttribute("aria-pressed", g.id === $("nl").value);
    button.append(node("strong",metres(g.range)));
    return button;
  }));
  $("station").href = "../stations/" + a.slug + "/";
  $("home").href = "../?station=" + $("ca").value;
  $("proof").replaceChildren();
  for (const [gauge,label] of [[a,"CHS"], [b,"Rijkswaterstaat"]]) {
    const p = node("p", gauge.name + " · " + label + " ");
    gauge.days[day].files.forEach((file,i) => {
      const link = node("a","Receipt " + (i+1) + " (.json.gz)");
      link.href = "../" + file;
      p.append(link, " ");
    });
    $("proof").append(p);
  }
  set("tableA",a.name + " · chart datum (m)");
  set("tableB",b.name + " · NAP (m)");
  $("rows").replaceChildren(...a.days[day].values.map((v,i)=>{
    const tr = node("tr","");
    tr.append(node("th",hour(i)),node("td",v.toFixed(3)),node("td",b.days[day].values[i].toFixed(3)));
    return tr;
  }));
}

function move(i) {
  if (!Number.isInteger(i) || i < 0 || i >= rows.length) return;
  index = i;
  if (daily) {
    day = dates[i];
    $("day").value = day;
    details();
  } else tick = i;
  cursor();
}

function choose(ca, nl, preferred, byDay) {
  $("ca").value = ca;
  $("nl").value = nl;
  daily = byDay;
  a = data.ca[ca];
  b = data.nl[nl];
  dates = sharedDays(a,b);
  $("day").replaceChildren(...dates.slice().reverse().map(d=>new Option(dayLabel(d),d)));
  day = dates.includes(preferred) ? preferred : dates.at(-1);
  $("results").hidden = !day;
  $("latest").disabled = $("day").disabled = !day;
  if (!day) {
    set("status","No complete days in common. Try another harbour.");
    return;
  }
  $("day").value = day;
  let message = dates.length + " shared " + (dates.length === 1 ? "day" : "days") + " · " + dayLabel(dates[0]) + " – " + dayLabel(dates.at(-1)) + ".";
  if (preferred && day !== preferred) message = "Selected date unavailable. Showing the latest shared day. " + message;
  set("status",message);
  $("hours").setAttribute("aria-pressed", !daily);
  $("days").setAttribute("aria-pressed",daily);
  set("plot-unit",daily ? "Range in metres · dates in UTC (month-day)" : "Metres above or below each gauge’s own 00:00 UTC reading");
  rows = series(a,b,day,dates,daily);
  index = daily ? dates.indexOf(day) : tick;
  $("time").max = rows.length - 1;
  details();
  draw();
}

function openView() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const pick = (k, fallback) => {
    const code = hash.get(k);
    return Object.hasOwn(data[k], code) ? code : fallback;
  };
  const h = Number(hash.get("hour") ?? 12);
  tick = Number.isInteger(h) && h >= 0 && h <= 23 ? h : 12;
  const ca = pick("ca","07735");
  if (!Object.keys(data.ca[ca].days).length) {
    set("status",data.ca[ca].name + " has no complete days. Select another Canadian harbour.");
    $("ca").value = ca;
    $("results").hidden = true;
    return;
  }
  choose(ca,pick("nl","hoekvanholland"),hash.get("day"),hash.get("view")==="days");
}

async function start() {
  const response = await fetch("./days.json");
  if (!response.ok) throw Error();
  data = await response.json();
  for (const k of ["ca","nl"]) {
    for (const [code,gauge] of Object.entries(data[k])) {
      const empty = !Object.keys(gauge.days).length;
      const option = new Option(gauge.name + (empty ? " · no complete days" : ""),code);
      option.disabled = empty;
      $(k).append(option);
    }
    $(k).disabled = false;
  }
  for (const [ca,nl] of [["07735","hoekvanholland"],["00065","vlissingen"],["05010","delfzijl"]]) {
    if (sharedDays(data.ca[ca],data.nl[nl]).length)
      $("examples").append(action(data.ca[ca].name + " & " + data.nl[nl].name,()=>choose(ca,nl,null,false)));
  }
  for (const id of ["ca","nl","day"]) $(id).onchange = ()=>choose($("ca").value,$("nl").value,$("day").value,daily);
  $("latest").onclick = ()=>choose($("ca").value,$("nl").value,null,daily);
  $("hours").onclick = ()=>choose($("ca").value,$("nl").value,day,false);
  $("days").onclick = ()=>choose($("ca").value,$("nl").value,day,true);
  $("time").oninput = ()=>move(+$("time").value);
  $("prev").onclick = ()=>move(index-1);
  $("next").onclick = ()=>move(index+1);
  plot.onclick = event => {
    const px = event.clientX - plot.getBoundingClientRect().left;
    let nearest = 0;
    for (let i=1;i<rows.length;i++) if (Math.abs(scale.x(rows[i].x)-px)<Math.abs(scale.x(rows[nearest].x)-px)) nearest=i;
    move(nearest);
  };
  $("export").onclick = ()=>{
    const link = node("a","");
    link.download = "coasts-" + $("ca").value + "-" + $("nl").value + "-" + (daily?"daily":day) + ".csv";
    link.href = URL.createObjectURL(new Blob([csv(rows,$("ca").value,$("nl").value,daily)],{type:"text/csv"}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  };
  window.addEventListener("hashchange",openView);
  openView();
  new ResizeObserver(draw).observe(plot);
}
start().catch(()=>set("status","Could not load saved gauge readings. Reload to try again."));
