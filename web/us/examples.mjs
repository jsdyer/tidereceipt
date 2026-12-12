// Add another historical comparison here, then run node scripts/noaa-examples.mjs.
export const examples = [
  {id:'8518750',from:'2012-10-29',to:'2012-10-30',label:'New York · Oct 2012'},
  {id:'9447130',from:'2022-12-27',to:'2022-12-27',label:'Seattle · Dec 2022'},
  {id:'8413320',from:'2024-01-13',to:'2024-01-13',label:'Bar Harbor · Jan 2024'}
];
export const key = q => [q.id,q.from,q.to].join('_');
