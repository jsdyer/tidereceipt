const left=44,right=12;
export function pointAt(canvas,clientX,n) {
  const rect=canvas.getBoundingClientRect();
  const fraction=(clientX-rect.left-left)/(rect.width-left-right);
  return Math.round(Math.min(1,Math.max(0,fraction))*(n-1));
}
const tickTime = (t,span) => span<=1?t.slice(11):span<=3?t.slice(5,10)+' '+t.slice(11,13)+'h':t.slice(5,10);
export function draw(canvas,points,index,gap) {
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(width<=left+right || !height) return;
  const ratio=Math.min(3,window.devicePixelRatio||1);
  if(canvas.width!==Math.round(width*ratio) || canvas.height!==Math.round(height*ratio)) {
    canvas.width=Math.round(width*ratio);
    canvas.height=Math.round(height*ratio);
  }
  const ctx=canvas.getContext('2d');
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,width,height);
  const top=12,bottom=height-30;
  const x=i=>left+i/(points.length-1)*(width-left-right);
  const layers=gap?[['difference','#634393',[]]]:[['predicted','#126a7c',[7,4]],['observed','#ad4025',[]]];
  let min=0,max=0;
  for(const p of points) for(const [field] of layers) if(p[field]!==null) {
    min=Math.min(min,p[field]); max=Math.max(max,p[field]);
  }
  const step=Math.max(.001,Math.ceil((max-min)/4*1000)/1000);
  const y=value=>bottom-(value-min)/(4*step)*(bottom-top);
  ctx.font='12px system-ui';
  ctx.lineWidth=1;
  ctx.fillStyle='#435763';
  ctx.textAlign='right';
  const guide=(y0,color)=>{
    ctx.strokeStyle=color;
    ctx.beginPath();ctx.moveTo(left,y0);ctx.lineTo(width-right,y0);ctx.stroke();
  };
  for(let i=0;i<=4;i++) {
    const tick=min+i*step;
    guide(y(tick),'#dfe7eb');
    ctx.fillText(tick.toFixed(step<.025?3:2),left-5,y(tick)+4);
  }
  guide(y(0),'#69818d');
  const span=points.length/240;
  const n=width<420?2:width<650?4:6;
  for(let i=0;i<=n;i++) {
    const pos=Math.min(points.length-1,Math.round(points.length*i/n));
    ctx.textAlign=i===0?'left':i===n?'right':'center';
    ctx.fillText(tickTime(points[pos].t,span),x(pos),height-8);
  }
  ctx.strokeStyle='#1f3846';
  ctx.beginPath();ctx.moveTo(x(index),top);ctx.lineTo(x(index),bottom);ctx.stroke();
  for(const [field,colour,dash] of layers) {
    ctx.strokeStyle=ctx.fillStyle=colour;
    ctx.lineWidth=2;
    ctx.setLineDash(dash);
    ctx.beginPath();
    points.forEach((p,i)=>{
      if(p[field]===null) return;
      const follows=i>0 && points[i-1][field]!==null;
      if(follows) ctx.lineTo(x(i),y(p[field]));
      else {
        ctx.moveTo(x(i),y(p[field]));
        if(points[i+1]?.[field]==null) ctx.fillRect(x(i)-1.5,y(p[field])-1.5,3,3);
      }
    });
    ctx.stroke();
    ctx.setLineDash([]);
    if(points[index][field]!==null) {
      ctx.beginPath();ctx.arc(x(index),y(points[index][field]),4,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='white';ctx.lineWidth=1;ctx.stroke();
    }
  }
}
