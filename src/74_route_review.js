// 出水复盘只读本人轨迹。两幅图按同一采样点联动，不再构建第二个三维场景。
function showRouteReview() {
  const dialog=$('routeReview'), cv=$('reviewMap'), slider=$('reviewStep');
  const {num,pts}=game.lastRoute;
  const data=[];
  let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity,deep=0;
  for (let i=0;i<pts.length;i+=3) {
    const x=pts[i]/10,z=pts[i+2]/10,d=Math.max(0,-pts[i+1]/10);
    x0=Math.min(x0,x); x1=Math.max(x1,x); z0=Math.min(z0,z); z1=Math.max(z1,z); deep=Math.max(deep,d);
    data.push({x,z,d});
  }
  if (!data.length || dialog.open) return;
  const end=data.length-1;
  slider.max=end; slider.value=end;
  $('reviewTitle').textContent='第 '+num+' 潜 · 个人轨迹';
  const ctx=cv.getContext('2d');
  function draw() {
    const w=cv.clientWidth,h=cv.clientHeight;
    if (!w || !h) return;
    const k=Math.min(2,devicePixelRatio);
    if (cv.width!==Math.round(w*k) || cv.height!==Math.round(h*k)) {
      cv.width=Math.round(w*k); cv.height=Math.round(h*k);
    }
    ctx.setTransform(k,0,0,k,0,0);
    const i=+slider.value, cur=data[i], mapH=Math.floor(h*.68);
    const scale=Math.min((w-64)/Math.max(6,x1-x0),(mapH-30)/Math.max(6,z1-z0));
    const top=p=>[w*.5+(p.x-(x0+x1)*.5)*scale,mapH*.5+(p.z-(z0+z1)*.5)*scale];
    const side=(p,j)=>[80+(w-96)*j/Math.max(1,end),mapH+11+(h-mapH-22)*p.d/Math.max(1,deep)];
    $('reviewReadout').textContent='深度 '+cur.d.toFixed(1)+' m　最深 '+deep.toFixed(1)+' m';
    ctx.fillStyle='#04161e';ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#0b2a34';ctx.fillRect(0,mapH,w,h-mapH);
    ctx.beginPath();
    for(let x=w/2%32;x<w;x+=32){ctx.moveTo(x,0);ctx.lineTo(x,h);}
    for(let y=mapH%32;y<h;y+=32){ctx.moveTo(0,y);ctx.lineTo(w,y);}
    ctx.strokeStyle='#8ad8d51c';ctx.lineWidth=1;ctx.stroke();
    ctx.fillStyle='#91c7c8';ctx.font='12px sans-serif';
    ctx.fillText('俯视 · 北 ↑',12,18); ctx.fillText('深度剖面',12,mapH+18);
    ctx.fillText(deep.toFixed(1)+' m',12,h-10);
    const unit=10**Math.floor(Math.log10(85/scale));
    const meters=unit*(unit*scale<=17?5:unit*scale<=42?2:1), px=meters*scale;
    ctx.fillRect(w-14-px,24,px,2);ctx.fillText(meters+' m',w-14-Math.max(38,px),18);
    ctx.lineJoin=ctx.lineCap='round';
    function dot([x,y],r,color){
      ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
      ctx.strokeStyle='#04161e';ctx.lineWidth=1.5;ctx.stroke();
    }
    for (const project of [top,side]) {
      for (const [stop,color,width] of [[end,'#58878f',2],[i,'#62efda',2.5]]) {
        ctx.beginPath();
        for(let j=0;j<=stop;j++) ctx.lineTo(...project(data[j],j));
        ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
      }
      dot(project(data[0],0),5,'#c8fff8');
      dot(project(cur,i),6,'#ffbd62');
    }
  }
  slider.oninput=draw;
  $('reviewClose').onclick=()=>dialog.close();
  const observer=new ResizeObserver(draw);
  dialog.onclose=()=>observer.disconnect();
  dialog.showModal();
  observer.observe(cv);
  draw();
}
