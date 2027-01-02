// The lake, painted (Scott's own renderings, 2027-01-02). A seeded shoreline:
// the same picture every time, so the scene holds still while the day moves.
// Drawn once per size and sky onto a canvas; nothing here knows about the day.

export type Sky = 'Daylight' | 'Dawn' | 'Moonlight' | 'Day'
type Stops = [number, string][]
type Point = [number, number]

export function paintSky(canvas: HTMLCanvasElement, sky: Sky, { shore, paper, bright }: { shore: number; paper: string; bright: boolean }): void {
 const w=canvas.clientWidth,H=canvas.clientHeight,h=shore,small=w<700;
 if(!w||!h)return;
 const dpr=Math.min(devicePixelRatio||1,2);
 canvas.width=Math.round(w*dpr);canvas.height=Math.round(H*dpr);
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const g: CanvasRenderingContext2D=ctx;g.scale(dpr,dpr);
 let seed=5241;
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const pick=(a: number,b: number)=>a+rand()*(b-a);
 const deep=paper;
 const noon=sky==='Day'||sky==='Daylight',warm=sky!=='Moonlight';
 const y=Math.round(h*(small?.88:.795)),sunX=w*(small?.34:.451),sunY=y*(bright?(small?.595:.38):noon?.32:small?.845:warm?.715:.44);
 const shade=(grad: CanvasGradient,stops: Stops)=>{for(const [t,c] of stops)grad.addColorStop(t,c);return grad};
 const vertical=(a: number,b: number,stops: Stops)=>shade(g.createLinearGradient(0,a,0,b),stops);
 function haze(x: number,y: number,a: number,b: number,color: Stops){
   g.save();g.translate(x,y);g.scale(a,b);g.fillStyle=shade(g.createRadialGradient(0,0,0,0,0,1),color);g.fillRect(-1,-1,2,2);g.restore()
 }
 function dot(x: number,y: number,r: number,c: string){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()}
 function line(x: number,y: number,X: number,Y: number,c: string,d=1){g.beginPath();g.strokeStyle=c;g.lineWidth=d;g.moveTo(x,y);g.lineTo(X,Y);g.stroke()}
 function poly(p: Point[],c: string | CanvasGradient){g.fillStyle=c;g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);g.closePath();g.fill()}
 g.fillStyle=deep;g.fillRect(0,0,w,H);
 g.fillStyle=vertical(0,y,noon?[[0,'#124a6f'],[.41,'#5096bb'],[.87,'#f2d3a9'],[1,'#ffe0bc']]:[[0,warm?'#101732':'#090e27'],[.37,warm?'#344e75':'#253467'],[.64,warm?'#917e94':'#52688c'],[1,warm?'#f1ad82':'#8587aa']]);g.fillRect(0,0,w,y+2);
 if(bright){
   g.fillStyle=vertical(0,y,sky==='Day'?[[0,'#369fc7'],[.53,'#9fddea'],[1,'#d7eddd']]:noon?[[0,'#72bbd7'],[.53,'#c0e1e8'],[1,'#feebc8']]:[[0,'#9cadd8'],[.6,'#f2c3a2'],[1,'#ffe4a3']]);g.fillRect(0,0,w,y+2)
 }
 const blue: Stops=bright?[[0,'#fffae7ea'],[.5,'#f5f9e2ad'],[1,'#fff9dc00']]:[[0,'#0e1a34f7'],[.48,'#142945bb'],[1,'#11213e00']];
 haze(0,100,w*.48,y*1.5,blue);
 haze(w*.95,55,w*.44,y*1.16,blue);
 haze(sunX,sunY,w*.36,y*1.17,[[0,noon?'#fff7db':warm?'#ffd595':'#abc8df'],[.32,noon?'#f4e0c380':warm?'#f2977e99':'#69adc877'],[.67,noon?'#95c2eb33':warm?'#ca839438':'#7190b231'],[1,'#bb78ae00']]);
 // A thin veil of light over the ridge.
 g.save();g.globalCompositeOperation='lighter';
 for(let j=0;j<2;j++){
   for(let n=0;n<w;n+=1.15){
    const k=n/w,base=y*(.26+.14*Math.sin(k*8+1.7)+.042*Math.cos(k*26)+.15*j),e=y*(.38+.17*Math.sin(k*19)+.09*rand());
    g.globalAlpha=(bright?0:1)*(.055+.1*Math.sin(k*13)**2)*(.26+Math.sin(k*4)**2);
    g.fillStyle=vertical(base-e,base+5,[[0,'#54b5be00'],[.74,j?'#9986ff74':'#75fcdf77'],[.97,j?'#ac88f63b':'#65e3ee99'],[1,'#68f0e000']]);
    g.fillRect(n,base-e,1.2,e+5);
   }
 }
 g.restore();
 g.save();g.globalAlpha=noon||bright?.02:1;
 for(let n=0;n<w*.205;n++){
   const x=rand()*w,b=rand()*y*.7,alpha=(1-b/y)*pick(.27,.95),r=pick(.25,1.04);
   dot(x,b,r,'rgba(255,244,217,'+alpha+')');
   if(rand()<.055){
    haze(x,b,6,6,[[0,'#ffdb9c77'],[1,'#ffdb9c00']]);line(x-2.6,b,x+2.6,b,'#fff8e38c',.6);line(x,b-3.3,x,b+3.3,'#fff8e38c',.6)
   }
 }
 g.restore();
 for(let n=0;n<35;n++){
    const x=pick(.12,.9)*w,b=pick(.44,.87)*y,ww=pick(30,180);
    haze(x,b,ww,pick(.6,4.5),[[0,warm?'#ffdbab35':'#d7e4eb33'],[1,'#ffdaa700']])
 }
 if(bright){
    for(const [cx,cy,size] of [[.19,.19,.7],[.365,.415,.58],[.575,.22,.83],[.8,.35,1.12],[.952,.15,.54]]){
      const x=cx*w,b=y*cy;
      for(let n=0;n<75;n++){
        const a=n*1.517,offset=Math.sin(a)*76*size,fraction=1-Math.abs(offset/(78*size));
        const dx=x+offset+14*Math.cos(n*.73),dy=b-(Math.sin(9*a+.7)*6+Math.cos(a*.7)*9+7)*fraction;
        haze(dx,dy,(15+Math.cos(n*7.11)*11)*size,5+Math.cos(n*.85)*4,[[0,'#fffef694'],[1,'#fffcee00']])
      }
      haze(x,b,112*size,5,[[0,'#fffdec9c'],[1,'#fffbe700']])
    }
 }
 const r=small?13:bright?24:20;
 haze(sunX,sunY,148,111,[[0,warm?'#ffeba4':'#daedfc'],[.29,noon?'#fcf6c26e':warm?'#ffb65d99':'#cedcef70'],[1,'#ffce8200']]);
 haze(sunX,sunY,42,42,[[0,'#fff3ade6'],[1,'#ffcb6600']]);
 dot(sunX,sunY,r,bright?'#fffbdb':warm?'#fff7cc':'#e0f0ff');
 if(bright){
   for(let n=0;n<23;n++){
      const a=n*2*Math.PI/23,u=Math.cos(a),v=Math.sin(a),l=r+8+(n%3)*3;
      line(sunX+u*(r+4),sunY+v*(r+4),sunX+u*l,sunY+v*l,'#fffbe0a0',1.65)
   }
 }
 for(let n=0;n<6;n++){
  const x=sunX+pick(-.13,.14)*w,b=sunY+pick(-7,16);
  haze(x,b,w*.095,1.8,[[0,'#fff2d299'],[1,'#ffe4b100']]);
 }
 function fir(x: number,b: number,h: number,c: string){
    const width=h*pick(.13,.22),lean=pick(-.045,.045)*h;
    line(x,b,x+lean,b-h,c,Math.max(.7,h*.026));
    for(let side=-1;side<2;side+=2){
     const p: Point[]=[[x+lean,b-h]];
     for(let j=1;j<=10;j++){
       const t=j/11, v=x+lean*(1-t),u=b-h+t*h,dx=width*side*t*pick(.77,1.31);
       p.push([v+dx*.6,u-h*.049],[v+dx*.93,u+h*.011],[v+dx*.82,u+h*.01],[v+dx*1.09,u+h*.05],[v+dx*.45,u+h*.006])
     }
     p.push([x,b-h*.08]);poly(p,c)
    }
 }
 const land: Point[][]=[
 [[0,.53],[.13,.65],[.23,.57],[.285,.68],[.32,.6],[.365,.67],[.402,.74],[.44,.796],[.49,.744],[.524,.665],[.58,.72],[.63,.628],[.7,.76],[.78,.644],[.92,.61],[1,.5]],
 [[0,.55],[.12,.69],[.195,.58],[.265,.69],[.291,.72],[.338,.68],[.39,.78],[.453,.86],[.514,.825],[.58,.725],[.61,.76],[.682,.69],[.794,.774],[.92,.57],[1,.5]],
 [[0,.59],[.09,.62],[.155,.76],[.228,.788],[.31,.818],[.4,.9],[.49,.96],[.574,.85],[.617,.865],[.719,.766],[.783,.812],[.949,.72],[1,.64]],
 [[0,.756],[.106,.815],[.208,.896],[.28,.913],[.354,.957],[.451,.998],[.565,.969],[.704,.875],[.769,.886],[.858,.879],[1,.752]]
 ];
 const terrain: string[][]=noon?[['#718ca2','#c3bfac'],['#536b83','#a2b2ad'],['#30546b','#71877f'],['#18394e','#426768']]:warm?[['#a06d78','#dd9b84'],['#665b77','#a77f87'],['#344564','#6c6980'],['#162f4a','#38566b']]:[['#536385','#8998b5'],['#384a72','#6283a2'],['#243f5e','#567990'],['#142940','#35536c']];
 if(bright)terrain.splice(0,4,['#98aebb','#e9d8bb'],['#779aa9','#c9d4c7'],['#488487','#9ab7a1'],['#266464','#73a185']);
 land.forEach((points,index)=>{
   const edge: Point[]=[];let i=1;
   for(let x=0;x<w+2;x++){
    const t=x/w;
    if(t>=points[i][0]&&i<points.length-1)i++;
    const [a,b]=points[i-1],[A,B]=points[i];
    const shift=(Math.sin(x*.08+index*3)*1.6+Math.sin(x*.26)*1.02+Math.sin(x*.37)*.6+pick(-1.05,1.05));
    const pos=(b+(B-b)*(t-a)/(A-a))*y+shift;
    edge.push([x,pos])
   }
   const [c1,c2]=terrain[index];
   poly(edge.concat([[w,y+2],[0,y+2]]),vertical(y*(.55+index*.085),y+1,[[0,c1],[1,c2]]));
   if(index===0&&bright){
      for(let j=12;j<w-16;j+=3){
        const [x,b]=edge[j];
        if(b>y*.74)continue;
        const depth=Math.max(0,(y*.689-b)*.2+.75+Math.sin(x*.25)*3.1);
        poly([[x-3,b+1],[x,b],[x+6,b+2],[x+5,b+depth*.35],[x-3,b+depth]],'#ffffff93')
      }
   }
   if(index>=2) for(let j=0;j<w;j+=1.7){
     const [x,b]=edge[Math.floor(j)];
     fir(x,b+3,pick(3,index===2?6:13),bright?(index===2?'#679490':'#387675'):(index===2?'#495973':'#283f58'))
   }
   if(index<3) haze(sunX,y*.855,w*(.26-index*.035),46,[[0,warm?'#ffb45382':'#c4e6ff70'],[1,'#ffcf8700']])
 });
 // Birds above the first light.
 g.lineCap='round';
 for(const [dx,dy,k] of [[-69,-46,1],[-47,-53,.65],[-37,-37,.78],[46,-14,.56],[56,-25,.43]]){
   const x=sunX+dx,b=sunY+dy;
   g.strokeStyle='#343752';g.lineWidth=1.3*k;g.beginPath();g.moveTo(x-6*k,b-1*k);g.quadraticCurveTo(x-1*k,b-1*k,x,b+2*k);g.quadraticCurveTo(x+2*k,b-2*k,x+6*k,b-3*k);g.stroke()
 }
 function island(side: number,color: string,span: number,height: number,density: number){
   const rim: Point[]=[];
   for(let n=0;n<=w*span;n++){
    const t=1-n/(w*span),x=side===1?w-n:n,b=y-height*Math.pow(t,1.23)-2*Math.sin(t*10)*t+rand()*2;
    rim.push([x,b]);if(rand()<density)fir(x,b+2,pick(.28,1.2)*(height*.95*t+6),color);
   }
   poly(rim.concat([[rim.at(-1)![0],y+1],[rim[0][0],y+1]]),color)
 }
 island(0,bright?'#2e7470':'#102b43',.399,38,.48);
 island(1,bright?'#3c7770':'#132e47',.42,30,.49);
 island(1,bright?'#205657':'#0a2035',.317,25,.39);
 island(0,bright?'#1e5654':'#091e32',.299,31,.4);
 function cabin(x: number,b: number,s: number){
    g.save();g.translate(x,b);g.scale(s,s);
    g.fillStyle='#192334';g.fillRect(-20,-15,42,15);g.fillRect(8,-29,5,12);
    poly([[-20,-15],[-11,-26],[20,-26],[29,-15]],'#162335');
    poly([[-25,-14],[-11,-29],[22,-29],[31,-14]],bright?'#b95634':'#0b192b');
    poly([[-23,-15],[-11,-26],[0,-15],[0,0],[-23,0]],bright?'#dea263':'#392e34');
    line(-24,-15,-11,-28,'#dea677',1);line(-11,-28,1,-15,'#98634c',1);
    g.fillStyle='#202233';g.fillRect(-15,-11,8,11);
    for(const [a,c] of [[-13,-20],[-13,-10],[6,-10],[15,-10]]){
      haze(a+2,c+3,12,12,[[0,'#ffbe4ccc'],[1,'#e9743700']]);
      g.fillStyle='#ffda85';g.fillRect(a,c,4,5);line(a+2,c,a+2,c+5,'#9f5828',.6)
    }
    for(let n=0;n<10;n++)haze(10+n*.86,-31-n*1.9,5+n,4+n,[[0,'#dbd3c32a'],[1,'#acc0d000']]);
    g.restore()
 }
 const cx=w*.827;
 cabin(cx,y-4,small?.51:.86);cabin(cx-w*.051,y-2,small?.29:.45);
 for(const [x,b] of [[.005,123],[.039,88],[.066,68],[.113,48],[.122,70],[.158,42],[.22,38],[.714,29],[.738,44],[.873,53],[.926,73],[.964,96],[.994,135]]){
   fir(w*x,y+1,b*(small?.64:1),bright?'#153f43':'#081c2f')
 }
 g.fillStyle=vertical(y,y+195,bright?[[0,'#72b5bc'],[.17,'#b4d7d8'],[.46,'#eaf2e9'],[1,deep]]:[[0,'#355572'],[.14,'#1a3750'],[.54,'#10273f'],[1,deep]]);g.fillRect(0,y,w,196);
 haze(sunX,y,w*.21,69,[[0,warm?'#ffc87b9c':'#95c8f57e'],[.54,'#b8a3c326'],[1,'#b9c3ed00']]);
 for(let j=0;j<62;j++){
    const stretch=Math.max(1,y-j*1.32);
    const shift=(rand()-.5)*j*.56;
    g.globalAlpha=.68*Math.pow(1-j/62,1.9);
    g.drawImage(canvas,0,stretch*dpr,w*dpr,1.4*dpr,shift,y+j,w,1.02)
 }
 g.globalAlpha=1;
 for(let n=0;n<w*1.46;n++){
   const x=rand()*w,b=Math.pow(rand(),2.4)*161,dx=pick(1,23);
   const pale=Math.abs(x-sunX)<pick(6,w*.13);
   g.globalAlpha=pick(.05,.26)*(1-b/161);
   line(x,b+y,x+dx,b+y,pale?'#f9ebbf':(rand()>.5?(bright?'#effeff':'#7695b6'):(bright?'#518585':'#071d32')),pick(.25,1))
 }
 for(let n=0;n<202;n++){
   const b=rand()**2*117, x=sunX+(rand()+rand()-1)*(.8*b+22);
   g.globalAlpha=pick(.1,.95)*(1-b/117);
   line(x,b+y,x+pick(2,19),b+y,bright?'#fffbdd':warm?'#ffdb8b':'#c0edff',pick(.3,1.25))
 }
 for(let n=0;n<65;n++){
   const b=rand()**2*48,x=cx+(rand()+rand()-1)*(.56*b+20);
   g.globalAlpha=pick(.15,.75)*(1-b/48);line(x,b+y,x+pick(1,6),b+y,'#efd090',.84)
 }
 g.globalAlpha=1;
 if(bright){
   haze(0,small?90:122,w*(small?.96:.395),small?102:132,[[0,'#fff9deed'],[.65,'#fffbe0bd'],[1,'#faffdf00']]);
   haze(w*.751,small?175:132,w*(small?.85:.274),81,[[0,'#fff9e3b3'],[.54,'#fff8de73'],[1,'#ffe9d100']]);
   g.fillStyle=vertical(y+12,y+100,[[0,'#faf7ec00'],[.72,'#f9f8ef7a'],[1,'#f9f8ef00']]);g.fillRect(0,y+12,w,90);
 }else{
 haze(0,small?90:130,w*(small?.96:.385),small?100:134,[[0,'#071d38ae'],[.58,'#0c1c387e'],[1,'#0b173300']]);
 if(noon){
   haze(0,80,w*.45,161,[[0,'#0c203cb3'],[1,'#0a193000']]);
   haze(w*.8,120,w*.35,178,[[0,'#132741a3'],[1,'#192d4300']])
 }
 if(!small)haze(w*.743,134,w*.27,84,[[0,'#0c183990'],[.64,'#16264350'],[1,'#14214200']]);
 }
 for(let n=0;n<w*.085;n++){
    const x=rand()*w,b=pick(y+42,H);
    dot(x,b,pick(.2,1.1),'#e8f9ff30')
 }
 // Fine paper texture.
 const noise=document.createElement('canvas');noise.width=172;noise.height=152;
 const ng=noise.getContext('2d')!,image=ng.createImageData(172,152);
 for(let n=0;n<image.data.length;n+=4){const v=rand()<.5?0:255;image.data[n]=image.data[n+1]=image.data[n+2]=v;image.data[n+3]=Math.floor(rand()*(bright?8:11))}
 ng.putImageData(image,0,0);g.fillStyle=g.createPattern(noise,'repeat')!;g.fillRect(0,0,w,y+68)
}

/** The light outside, unless they chose one. */
export const skyAt = (d: Date): 'Daylight' | 'Dawn' | 'Moonlight' => { const h = d.getHours(); return h >= 8 && h < 17 ? 'Daylight' : (h >= 5 && h < 8) || (h >= 17 && h < 20) ? 'Dawn' : 'Moonlight' }
