// Hand-lettered title and dry brush. Run with @napi-rs/canvas, then node build.js.
const { createCanvas } = require('@napi-rs/canvas');
const fs = require('node:fs'), path = require('node:path');
const save = (c, name) => fs.writeFileSync(path.join(__dirname, '../assets/menu', name+'.webp'), c.toBuffer('image/webp', 95));
let seed = 31415;
const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
const jitter = () => random() - .5;

// Each knot is x, y, pressure. Catmull-Rom interpolation lets pressure vary
// through the turn, with loose bristles dragging past the body of the mark.
function brush(g, color, ...knots) {
  const samples = [];
  for (let i=0; i<knots.length-1; i++) {
    const a = knots[Math.max(i-1,0)], b = knots[i], c = knots[i+1], d = knots[Math.min(i+2,knots.length-1)];
    const steps = Math.ceil(Math.hypot(c[0]-b[0], c[1]-b[1])/2);
    for (let j=0; j<steps; j++) {
      const t = j/steps;
      samples.push(b.map((v,k) => v+.5*t*(c[k]-a[k]+t*(2*a[k]-5*v+4*c[k]-d[k]+t*(3*(v-c[k])+d[k]-a[k])))));
    }
  }
  samples.push(knots.at(-1));
  const nx = knots.at(-1)[0]-knots[0][0], ny = knots.at(-1)[1]-knots[0][1];
  const len = Math.hypot(nx,ny);
  g.strokeStyle = color;
  for (let i=-38; i<=38; i++) {
    const f = i/36, edge = Math.abs(f);
    const start = Math.floor(random()*(1+edge**5*samples.length*.16));
    const stop = samples.length-Math.floor(random()*(1+edge**5*samples.length*.25));
    const dx = jitter()*1.8, dy = jitter()*1.8;
    g.lineWidth = edge>.91 ? .34+random()*.4 : .72+random()*.62;
    g.globalAlpha = edge>.9 ? .7 : .98;
    g.beginPath();
    for (let j=start; j<stop; j++) {
      const [x,y,w] = samples[j];
      const l = w*f*.52;
      g.lineTo(x-ny/len*l+dx+jitter()*.36, y+nx/len*l+dy+jitter()*.36);
    }
    g.stroke();
  }
  g.globalAlpha=1;
}

function title() {
  const c = createCanvas(2640, 465), g = c.getContext('2d');
  g.scale(3,3);
  const draw = (x,y,k,fn) => {
    g.save();
    g.translate(x,y);
    g.transform(k,-.069,-.12,k,0,0);
    fn((...p) => brush(g,'#fff8e6', ...p));
    g.restore();
  };
  draw(17,26,1.03,b => { // 我
    b([38,8,14],[31,15,10],[9,25,1]);
    b([1,44,7],[13,44,10],[68,33,5],[88,31,11],[98,32,1]);
    b([29,18,7],[34,30,12],[33,67,11],[31,92,13],[15,82,.5]);
    b([4,72,11],[21,65,10],[52,48,.5]);
    b([49,0,5],[55,11,13],[63,51,10],[76,76,10],[93,88,14],[96,65,1]);
    b([81,42,12],[76,55,9],[58,72,6],[39,84,.2]);
    b([69,6,1],[84,15,11],[85,23,3]);
  });
  draw(126,29,.95,b => { // 来
    b([15,25,7],[34,23,8],[75,16,9],[86,17,1]);
    b([18,32,2],[29,44,11],[31,50,1]);
    b([76,26,12],[71,34,7],[58,45,1]);
    b([4,56,7],[27,54,9],[78,46,7],[96,46,9]);
    b([44,1,6],[50,10,13],[50,52,11],[49,91,9],[47,101,0]);
    b([44,53,10],[28,73,9],[0,92,.7]);
    b([54,54,4],[69,67,10],[89,79,14],[104,82,1]);
  });
  draw(230,25,.98,b => { // 负
    b([38,1,14],[28,18,9],[6,34,.4]);
    b([30,16,7],[57,12,8],[70,13,12],[49,35,2]);
    b([22,33,5],[26,41,10],[24,75,7]);
    b([26,37,7],[62,32,7],[78,33,11],[76,68,9],[74,75,1]);
    b([49,42,5],[52,53,13],[45,74,10],[28,89,7],[3,98,.2]);
    b([55,73,2],[70,79,10],[90,92,12],[94,99,.8]);
  });
  draw(334,32,.92,b => { // 责
    b([15,16,6],[47,14,8],[83,10,6]);
    b([20,29,5],[49,26,7],[78,23,6]);
    b([4,43,8],[48,38,7],[85,35,8],[98,37,1]);
    b([46,-2,7],[50,7,11],[51,39,9]);
    b([21,48,6],[26,57,10],[25,82,7]);
    b([25,51,6],[67,46,8],[77,48,9],[75,78,8]);
    b([50,55,7],[49,72,11],[33,89,7],[6,99,1]);
    b([55,78,1],[72,83,10],[89,97,12]);
  });
  const heart = b => {
    b([10,30,3],[8,44,8],[3,54,1]);
    b([17,3,8],[21,15,11],[20,62,9],[18,97,8],[16,101,1]);
    b([25,27,2],[32,33,8],[34,42,2]);
  };
  draw(443,13,1.14,b => { // 惊
    heart(b);
    b([51,0,1],[64,9,11],[66,17,4]);
    b([32,26,7],[62,22,8],[91,18,8],[99,20,1]);
    b([39,36,6],[44,47,9],[45,60,6]);
    b([41,37,6],[78,32,9],[86,34,7],[79,54,9]);
    b([45,57,7],[84,52,7]);
    b([61,56,6],[65,64,11],[64,93,11],[50,85,1]);
    b([46,66,9],[40,75,8],[26,85,.3]);
    b([76,64,.5],[88,73,10],[97,86,9]);
  });
  draw(551,21,1.04,b => { // 慌
    heart(b);
    b([32,18,6],[62,15,8],[99,10,7]);
    b([42,3,8],[47,15,9],[49,28,3]);
    b([80,0,10],[77,13,8],[69,25,1]);
    b([55,23,1],[64,30,9],[66,36,4]);
    b([35,41,6],[65,37,8],[97,33,6]);
    b([45,41,9],[44,55,10],[54,57,8],[91,51,6]);
    b([45,64,9],[40,81,8],[25,97,1]);
    b([61,64,9],[61,78,9],[60,94,2]);
    b([78,59,9],[78,83,11],[84,89,10],[99,87,10],[100,74,1]);
  });
  draw(667,30,.9,b => { // 失
    b([28,11,10],[24,26,9],[8,44,1]);
    b([24,31,8],[60,25,7],[82,21,8]);
    b([3,55,8],[43,51,8],[86,45,8],[99,46,2]);
    b([46,0,7],[53,12,13],[47,53,11],[31,79,10],[0,99,1]);
    b([53,54,3],[69,72,11],[89,85,14],[104,87,1]);
  });
  draw(761,14,1.02,b => { // 措
    b([3,33,7],[37,25,8]);
    b([18,1,6],[24,11,12],[23,53,9],[20,93,12],[5,81,1]);
    b([3,67,12],[20,56,8],[39,42,1]);
    b([40,23,6],[67,20,9],[96,16,6]);
    b([49,5,8],[54,15,10],[55,44,9]);
    b([82,1,11],[80,18,9],[76,40,8]);
    b([32,47,7],[80,40,8],[100,40,7]);
    b([44,56,7],[49,68,9],[47,99,7]);
    b([48,57,7],[73,52,8],[88,53,10],[85,92,9],[83,98,1]);
    b([49,75,6],[81,69,6]);
    b([47,92,7],[86,86,7]);
  });
  brush(g,'#f3b652',[410,144,1],[497,132,6],[675,121,8],[803,116,3],[866,119,.1]);
  brush(g,'#edaf49',[552,143,.2],[657,132,3],[789,126,1]);
  // Flecks of dry pigment.
  g.globalCompositeOperation='destination-out';
  for(let i=0;i<5100;i++){
    g.globalAlpha=random();
    g.fillRect(random()*880,random()*155,.3+random()*1.5,.5+random()*.84);
  }
  save(c,'lettering');
}

function paint(){
  const c=createCanvas(1400,210), g=c.getContext('2d');
  for(let i=0;i<1400;i++){
    const f = random()*2-1, edge = Math.abs(f), fade = Math.pow(edge,5);
    const x = 54+random()*36+f*18+fade*jitter()*118;
    const y = 113+f*87;
    const end = 1150+random()*170+Math.sin(f*17)*47-fade*random()*410;
    g.strokeStyle=i%4===0?'#fffdf1':'#f4f1df';
    g.globalAlpha = .33+random()*.48;
    g.lineWidth = .8+random()*2;
    g.beginPath(); g.moveTo(x,y);
    g.bezierCurveTo(246,y-6+jitter()*8,801,y-21+jitter()*12,end,y-13+jitter()*12);
    g.stroke();
  }
  g.globalCompositeOperation='destination-out';
  for (let i=0;i<1700;i++) {
    g.globalAlpha=random()*.8;
    g.fillRect(random()*1400,random()*210,random()*6,.4+random()*2.5);
  }
  save(c,'brush');
}
title();
paint();
