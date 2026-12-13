// 结算背景只绘制一次。死亡后主渲染循环停止，光束、岩层和悬沙留在独立画布上。
function drawLastDive(canvas) {
  if (canvas.width === 1600) return;
  canvas.width = 1600; canvas.height = 900;
  const g = canvas.getContext('2d');
  let seed = 8271;
  const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  const path = (s, color, width = 0) => {
    const p = new Path2D(s);
    if (width) { g.strokeStyle = color; g.lineWidth = width; g.stroke(p); }
    else { g.fillStyle = color; g.fill(p); }
  };
  function glow(x, y, r, color) {
    const grad = g.createRadialGradient(x,y,0,x,y,r);
    grad.addColorStop(0,color); grad.addColorStop(1,'transparent');
    g.fillStyle = grad; g.fillRect(x-r,y-r,r*2,r*2);
  }
  g.fillStyle = '#02090e'; g.fillRect(0,0,1600,900);
  glow(1170,225,750,'#126278');
  glow(1200,380,425,'#287f89');
  glow(1320,-80,590,'#8bdad6');
  // 从天坑上方倾斜射入的散射光，按角度分布。
  g.globalCompositeOperation = 'screen';
  for (let i=0;i<115;i++) {
    const x = 1170 + rand()*300, k = (x-1380)*1.9 - 180, w = rand()**3*62 + 2;
    const ray = g.createLinearGradient(0,0,0,300 + rand()*690);
    ray.addColorStop(0,'rgba(139,232,234,' + (rand()*.14+.02) + ')'); ray.addColorStop(1,'transparent');
    path(`M${x} 0h${w}l${k+2*w} 940h${-3*w}z`,ray);
  }
  g.globalCompositeOperation = 'source-over';
  // 递归细分出凹凸的断面。远景边缘透蓝，近景向黑色过渡。
  function wall(color, points, rough) {
    function ridge(x,y,u,v) {
      const size = Math.hypot(u-x,v-y);
      if (size < 3) { g.lineTo(u,v); return; }
      const off = (rand()-.5)*rough, a = (x+u)*.5+(v-y)*off, b = (y+v)*.5+(x-u)*off;
      ridge(x,y,a,b); ridge(a,b,u,v);
    }
    g.beginPath(); g.moveTo(points[0],points[1]);
    for(let i=2;i<points.length;i+=2) ridge(points[i-2],points[i-1],points[i],points[i+1]);
    g.fillStyle = color; g.fill();
  }
  wall('#09405499',[1850,-260,1450,-28,1390,146,1430,206,1335,384,1364,568,1180,688,1060,970,1940,1160],.42);
  wall('#073242ba',[0,-340,1170,-150,1110,94,1025,131,960,305,902,352,920,578,660,998,0,1200],.5);
  wall('#082936',[1890,-170,1530,-40,1505,155,1430,254,1447,455,1360,610,1020,800,730,1180,1960,1100],.53);
  wall('#061b28',[0,-150,1070,-100,961,106,829,170,848,402,766,600,970,759,1080,1140,0,1110],.6);
  glow(1130,380,530,'#17657764');
  wall('#04131b',[1880,-100,1600,80,1497,263,1540,434,1390,640,1360,780,1090,868,995,1060,1860,1260],.52);
  wall('#020a10',[0,-160,768,-100,810,100,702,236,650,460,730,537,766,767,1090,895,1110,1260,0,1030],.61);
  // 断面下的引导绳和方向标。
  path('M705 539 Q996 758 1455 608','#8fb7a785',1.7);
  path('M1297 650l-28 1 23 13z','#bab99c9c');
  wall('#020a0f',[1850,70,1585,485,1420,604,1380,750,1130,1015,1890,1220],.55);
  // 潜水员，脚蹼朝上，失去力气的手臂垂向下方。
  g.save(); g.translate(1180,425); g.rotate(.36);
  const suit = '#03131d', far = '#0a2933';
  path('M-7 8Q-32 26 -58 16L-107 -6L-121 -4L-125 -16L-105 -20L-54 -4L-29 -15Z',far);
  path('M-104 -19L-122 -17L-186 -43L-190 -22Q-153 -22 -122 -5L-103 -6Z',far);
  path('M25 1Q52 11 57 37L70 57L68 64L58 61L41 39L17 25Z',far);
  path('M-31 7L-76 4Q-90 1 -97 -18L-115 -52L-129 -53L-127 -67L-104 -66L-74 -22L-22 -21Z',suit);
  path('M-109 -54Q-151 -52 -188 -77L-178 -103Q-153 -80 -115 -68Z',suit);
  path('M-175 -92L-134 -69M-179 -84L-144 -69','#1f444c',2);
  path('M-35 -23Q-7 -48 35 -33L61 -10L51 15L10 26L-31 11L-43 -4Z',suit);
  path('M-36 -39Q-34 -46 -24 -46H32Q46 -45 46 -33V-26H-36Z','#08202b');
  path('M-35 -42H33Q42 -42 44 -34','#629597',1.4);
  path('M-28 -44v22 M13 -44v21 M45 -34h9v-5',suit,5);
  path('M53 -9Q52 -24 69 -22Q85 -21 87 -5L83 13L68 22L57 15L47 7Z',suit);
  path('M83 -4L91 4L85 14L76 9Z M70 16L81 18L77 27L67 26Z',suit);
  path('M67 -20Q79 -20 84 -9L89 -2M56 -9L83 -5','#48717b',1.8);
  path('M49 -35C91 -60 106 37 76 22M43 -32C70 -68 80 -40 77 -19M-26 -18C-70 60 42 52 46 4',suit,2.8);
  path('M28 -10Q38 -7 36 11L29 44L49 70L50 80L42 85L34 75L12 50L11 39L16 0Z',suit);
  path('M31 68l12 -10M-16 -20l-3 38','#28505a',4);
  path('M-28 -9Q-33 -17 -18 -18L13 -18Q27 -16 24 -6L21 4H-29Z','#0b2631');
  path('M-24 -14H17','#446b72',1.4);
  g.restore();
  for(let i=0;i<45;i++){
    const t=rand(), x=1248+t*46+Math.sin(t*15)*9+(rand()-.5)*t*56, y=466-t*343, r=rand()**2*4+.4;
    g.beginPath(); g.ellipse(x,y,r,r*.76,-.3,0,Math.PI*2);
    g.strokeStyle='#bcf9f968'; g.lineWidth=.8; g.stroke();
  }
  for(let i=0;i<2100;i++){
    const x=rand()*1600,y=rand()*900,r=rand()**6*2+.33;
    g.fillStyle='rgba(189,237,242,' + rand()*.34 + ')';
    g.beginPath(); g.arc(x,y,r,0,Math.PI*2); g.fill();
  }
  // 固定颗粒纹理，避免暗处渐变色带。
  const pixels = g.getImageData(0,0,1600,900), a = pixels.data;
  for(let i=0;i<a.length;i+=4) {
    const v=(rand()-.5)*(6+a[i+1]*.09);
    a[i]+=v; a[i+1]+=v; a[i+2]+=v;
  }
  g.putImageData(pixels,0,0);
}
