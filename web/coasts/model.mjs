export function summarize(values) {
  if (values.length !== 24 || !values.every(Number.isFinite)) throw Error("Incomplete day");
  const high = Math.max(...values), low = Math.min(...values);
  return {
    high: values.indexOf(high), low: values.indexOf(low), range: +(high - low).toFixed(3),
    change: values.map(v => +(v - values[0]).toFixed(3)),
  };
}

export function sharedDays(a, b) {
  return Object.keys(a.days).filter(day => b.days[day]).sort();
}

export function closest(range, gauges, day) {
  return Object.entries(gauges).filter(([, g]) => g.days[day]).map(([id, g]) => {
    const other = summarize(g.days[day].values).range;
    return { id, name: g.name, range: other, gap: +Math.abs(range - other).toFixed(3) };
  }).sort((a, b) => a.gap - b.gap || a.name.localeCompare(b.name));
}

export function series(a, b, day, dates, daily) {
  if (daily) {
    return dates.map(d => ({
      x: Date.parse(d) / 86400000,
      label: d,
      a: summarize(a.days[d].values).range,
      b: summarize(b.days[d].values).range,
    }));
  }
  const first = summarize(a.days[day].values).change, second = summarize(b.days[day].values).change;
  return first.map((v, i) => ({x: i, label: day + " " + hour(i), a: v, b: second[i]}));
}

export function hour(i) {
  return String(i).padStart(2, "0") + ":00";
}

export function csv(rows, ca, nl, daily) {
  const unit = daily ? "hourly_range_m" : "change_from_midnight_m";
  return ["date_utc,CHS_" + ca + "_" + unit + ",RWS_" + nl + "_" + unit,
    ...rows.map(r => [r.label, r.a, r.b].join(","))].join("\r\n") + "\r\n";
}
