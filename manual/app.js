'use strict';
const $=id=>document.getElementById(id), view=$('view'), vc=view.getContext('2d');
const S={map:null,mips:[],mapBlob:null,mapName:'',track:null,trackText:'',trackName:'',pts:[],R:0,fit:null,id:null,mode:'edit',t:0,cam:{x:0,y:0,z:1},busy:false};
const mmss=s=>{s=Math.max(0,Math.round(s));const h=Math.floor(s/3600),m=Math.floor(s/60)%60,q=String(s%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${q}`:`${m}:${q}`};
let msgT;function say(t,bad){clearTimeout(msgT);$('msg').innerHTML='';$('msg').className=bad?'bad':'';if(!t)return;const s=document.createElement('span');s.textContent=t;$('msg').append(s);msgT=setTimeout(()=>say(''),bad?9000:5000)}

/* ---------- loading ---------- */
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
async function loadPdf(blob){
  if(!window.pdfjsLib){await new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';s.onload=ok;s.onerror=()=>no(Error('The PDF reader could not load. Check your connection, or use a picture of the map.'));document.head.append(s)});
    pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'}
  const page=await(await pdfjsLib.getDocument({data:await blob.arrayBuffer()}).promise).getPage(1),v=page.getViewport({scale:1}),vp=page.getViewport({scale:4200/Math.max(v.width,v.height)});
  const c=mk(Math.round(vp.width),Math.round(vp.height));await page.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;return c}
async function decode(blob,name){
  if(blob.type==='application/pdf'||/\.pdf$/i.test(name))return loadPdf(blob);
  const u=URL.createObjectURL(blob),i=new Image;i.src=u;
  try{await i.decode()}catch{throw Error('That file is not a picture this browser can open. Try PNG, JPG or PDF.')}
  const small=/iPhone|iPad|Android/.test(navigator.userAgent)||(navigator.maxTouchPoints>2&&/Mac/.test(navigator.platform)),cap=small?16e6:60e6,k=Math.min(1,Math.sqrt(cap/(i.naturalWidth*i.naturalHeight)));
  const c=mk(Math.round(i.naturalWidth*k),Math.round(i.naturalHeight*k)),x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(i,0,0,c.width,c.height);URL.revokeObjectURL(u);return c}
function useMap(c,blob,name){S.mode='edit';box=null;$('crop').textContent='Crop map';
  S.map=c;S.mapBlob=blob;S.mapName=name;S.mips=[c];
  for(let q=c;q.width>1200&&S.mips.length<4;){const h=mk(q.width>>1,q.height>>1),x=h.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(q,0,0,h.width,h.height);S.mips.push(q=h)}
  S.pts=[];S.R=0;S.fit=null;S.id=null;
  $('width').value=Math.max(3,Math.min(30,Math.round(Math.max(c.width,c.height)/420)));
  $('mapGot').hidden=false;$('mapGot').textContent=`${name}, ${c.width} × ${c.height}`;$('empty').hidden=true;frame();ui()}
const kids=(e,n)=>[...e.getElementsByTagNameNS('*',n)];
function parseTrack(text){
  const d=new DOMParser().parseFromString(text,'application/xml');
  let P=kids(d,'trkpt').map(p=>({t:Date.parse(kids(p,'time')[0]?.textContent),la:+p.getAttribute('lat'),lo:+p.getAttribute('lon'),hr:+(kids(p,'hr')[0]?.textContent||0)}));
  if(!P.length)P=kids(d,'Trackpoint').filter(p=>kids(p,'LatitudeDegrees')[0]).map(p=>({t:Date.parse(kids(p,'Time')[0]?.textContent),la:+kids(p,'LatitudeDegrees')[0].textContent,lo:+kids(p,'LongitudeDegrees')[0].textContent,hr:+(kids(kids(p,'HeartRateBpm')[0]||p,'Value')[0]?.textContent||0)}));
  if(P.length<10)throw Error('No GPS points found. Choose a GPX or TCX file from your watch.');
  if(P.some(p=>!isFinite(p.t)))throw Error('This track has no times in it. Export it from your watch app instead.');
  P=P.filter((p,i)=>!i||p.t>P[i-1].t);
  const la0=P[P.length>>1].la,lo0=P[P.length>>1].lo,kx=111320*Math.cos(la0*Math.PI/180),t0=P[0].t/1000,N=Math.floor(P[P.length-1].t/1000-t0)+1;
  if(N>6*3600)throw Error('This track is longer than 6 hours. Use a file with only the race day activity.');
  const X=new Float64Array(N),Y=new Float64Array(N),HR=new Float32Array(N);let j=0;           // one sample per second
  for(let i=0;i<N;i++){const t=t0+i;while(j<P.length-2&&P[j+1].t/1000<=t)j++;const a=P[j],b=P[j+1],f=Math.min(1,Math.max(0,(t-a.t/1000)/((b.t-a.t)/1000)));
    X[i]=(a.lo+(b.lo-a.lo)*f-lo0)*kx;Y[i]=-(a.la+(b.la-a.la)*f-la0)*110800;HR[i]=a.hr&&b.hr?a.hr+(b.hr-a.hr)*f:0}
  return{X,Y,HR,N}}
function useTrack(text,name){S.track=parseTrack(text);S.trackText=text;S.trackName=name;S.fit=null;$('gpxGot').hidden=false;$('gpxGot').textContent=`${name}, ${mmss(S.track.N)}`;ui();if(S.pts.length>=4)place()}
async function take(files){for(const f of files){try{
  if(/\.(gpx|tcx)$/i.test(f.name))useTrack(await f.text(),f.name);
  else if(/\.fit$/i.test(f.name))throw Error('FIT files are not supported. Export the activity as GPX instead.');
  else{say('Opening the map');useMap(await decode(f,f.name),f,f.name);say(S.track?'Click the start on the map.':'Now choose your track.')}}catch(e){say(e.message,1)}}}

/* ---------- fitting the track to the clicked course ---------- */
// similarity transform (rotate, scale, move) from metres to map pixels, least squares
function lsq(X,Y,idx,Q){const n=Q.length;let mx=0,my=0,qx=0,qy=0;for(let i=0;i<n;i++){mx+=X[idx[i]];my+=Y[idx[i]];qx+=Q[i].x;qy+=Q[i].y}mx/=n;my/=n;qx/=n;qy/=n;
  let a=0,b=0,v=0;for(let i=0;i<n;i++){const x=X[idx[i]]-mx,y=Y[idx[i]]-my,u=Q[i].x-qx,w=Q[i].y-qy;a+=x*u+y*w;b+=x*w-y*u;v+=x*x+y*y}
  if(v<1)return null;a/=v;b/=v;return{a,b,e:qx-a*mx+b*my,f:qy-b*mx-a*my,s:Math.hypot(a,b)}}
const err2=(T,X,Y,idx,Q)=>{let s=0;for(let i=0;i<Q.length;i++){const x=X[idx[i]],y=Y[idx[i]];s+=(T.a*x-T.b*y+T.e-Q[i].x)**2+(T.b*x+T.a*y+T.f-Q[i].y)**2}return s};
// visit the controls in order: dynamic programming over the samples, with a small cost for time so waiting is trimmed
function visit(T,X,Y,Q,lam,back){const N=X.length,n=Q.length;let prev=new Float64Array(N),cur=new Float64Array(N);
  for(let i=0;i<n;i++){let m=Infinity,mi=-1;const q=Q[i];for(let t=0;t<N;t++){const dx=T.a*X[t]-T.b*Y[t]+T.e-q.x,dy=T.b*X[t]+T.a*Y[t]+T.f-q.y,d=dx*dx+dy*dy;
      if(!i){cur[t]=d;continue}
      if(t){m+=lam;if(prev[t-1]+lam<m){m=prev[t-1]+lam;mi=t-1}}cur[t]=m+d;if(back)back[i*N+t]=mi}
    [prev,cur]=[cur,prev]}
  let bi=0;for(let t=1;t<N;t++)if(prev[t]<prev[bi])bi=t;
  if(!back)return prev[bi];const idx=new Array(n);let t=bi;for(let i=n-1;i>=0;i--){idx[i]=t;if(i)t=back[i*N+t]}return{cost:prev[bi],idx}}
const pick=(A,ix)=>Float64Array.from(ix,i=>A[i]);
function autoFit(tr,Q){
  const{X,Y,N}=tr,n=Q.length;let D=new Float64Array(N);for(let i=1;i<N;i++)D[i]=D[i-1]+Math.hypot(X[i]-X[i-1],Y[i]-Y[i-1]);
  const M=Math.min(260,N),ci=[];for(let k=0,j=0;k<M;k++){while(j<N-1&&D[j]<D[N-1]*k/(M-1))j++;ci.push(j)}
  const cx=pick(X,ci),cy=pick(Y,ci);let a=0,b=1,far=0;for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const d=Math.hypot(Q[i].x-Q[j].x,Q[i].y-Q[j].y);if(d>far){far=d;a=i;b=j}}
  const vx=Q[b].x-Q[a].x,vy=Q[b].y-Q[a].y;
  const search=lim=>{const best=[];for(let i=0;i<M;i++)for(let j=i+1;j<M;j++){const px=cx[j]-cx[i],py=cy[j]-cy[i],l=px*px+py*py;if(l<2500)continue;
      const ta=(px*vx+py*vy)/l,tb=(px*vy-py*vx)/l;if(Math.abs(Math.atan2(tb,ta))>lim)continue;
      const T={a:ta,b:tb,e:Q[a].x-ta*cx[i]+tb*cy[i],f:Q[a].y-tb*cx[i]-ta*cy[i]};const c=visit(T,cx,cy,Q,0);
      if(best.length<14||c<best[best.length-1].c){best.push({c,T});best.sort((p,q)=>p.c-q.c);if(best.length>14)best.pop()}}
    let win=null;const st=Math.max(1,Math.round(N/2500)),fi=[];for(let i=0;i<N;i+=st)fi.push(i);const fx=pick(X,fi),fy=pick(Y,fi),bk=new Int32Array(n*fi.length);
    for(const{T:T0}of best){let T=T0,r;for(let k=0;k<12;k++){const s=Math.hypot(T.a,T.b);r=visit(T,fx,fy,Q,s*s*.15*st,bk);const U=lsq(fx,fy,r.idx,Q);if(!U)break;const done=Math.abs(U.a-T.a)+Math.abs(U.b-T.b)<1e-6*s;T=U;if(done)break}
      const e=err2(T,fx,fy,r.idx,Q);if(!win||e<win.e)win={e,T}}
    if(!win)return null;let T=win.T,r;const B=new Int32Array(n*N);for(let k=0;k<8;k++){r=visit(T,X,Y,Q,T.s*T.s*.15,B);T=lsq(X,Y,r.idx,Q)||T}
    return{T,idx:r.idx,rms:Math.sqrt(err2(T,X,Y,r.idx,Q)/n)}};
  let r=search(.45);if(!r||r.rms>far*.05){const q=search(Math.PI);if(q&&(!r||q.rms<r.rms*.6))r=q}return r}
// the clock often starts a little before the start triangle, so the start itself is left out of the fit
function splitFit(tr,Q0,sp){const{X,Y,N}=tr,Q=Q0.slice(1);let w=null;const idx=new Array(Q.length);
  for(let o=0;o+sp[sp.length-1]<N;o++){for(let i=0;i<Q.length;i++)idx[i]=o+sp[i+1];const T=lsq(X,Y,idx,Q);if(!T)continue;const e=err2(T,X,Y,idx,Q);if(!w||e<w.e)w={e,T,o}}
  return w&&{T:w.T,idx:sp.map(v=>w.o+v),rms:Math.sqrt(w.e/Q.length)}}
function readSplits(txt,n){const m=txt.match(/\d+(?::\d\d){1,2}/g);if(!m)return null;let s=m.map(q=>q.split(':').reduce((a,b)=>a*60+ +b,0));
  if(s.length!==n)throw Error(`You pasted ${s.length} times, but the course has ${n} (controls and finish).`);
  if(s.some((v,i)=>i&&v<=s[i-1])){let c=0;s=s.map(v=>c+=v)}return[0,...s]}
// forked courses: a control visited several times has loops between the visits, and they can be run in any order or direction
function forks(P){const out=[],seen=new Set;P.forEach((p,i)=>{const at=P.flatMap((q,j)=>Math.hypot(q.x-p.x,q.y-p.y)<2?[j]:[]);if(at.length<3||at.length>4||seen.has(at[0]))return;seen.add(at[0]);
    const loops=at.slice(1).map((e,k)=>[...Array(e-at[k]-1)].map((_,m)=>at[k]+1+m)),perm=a=>a.length<2?[a]:a.flatMap((x,k)=>perm([...a.slice(0,k),...a.slice(k+1)]).map(q=>[x,...q])),V=[];
    for(const o of perm(loops))for(let m=0;m<1<<o.length;m++)V.push(o.flatMap((l,k)=>[...(m>>k&1?[...l].reverse():l),at[k+1]]));out.push({a:at[0]+1,b:at[at.length-1]+1,V})});return out}
function bestOrder(P,fit){let r=fit(P),ord=P.map((_,i)=>i);if(!r||r.rms/r.T.s<8)return{r,ord};const first=r;
  for(let k=0;k<2;k++)for(const f of forks(P)){let w={r,ord};for(const v of f.V){const o=[...ord.slice(0,f.a),...v,...ord.slice(f.b)],q=fit(o.map(i=>P[i]));if(q&&q.rms<w.r.rms*.97)w={r:q,ord:o}}({r,ord}=w)}
  return r.rms<first.rms*.6?{r,ord}:{r:first,ord:P.map((_,i)=>i)}}
function place(){
  if(!S.track||S.pts.length<4)return;let r,sp=null,ran='';
  try{sp=readSplits($('splits').value,S.pts.length-1);
    if(sp&&sp[sp.length-1]>=S.track.N)throw Error('Your track is shorter than the split times. Check that it is the right race.');
    const b=bestOrder(S.pts,Q=>sp?splitFit(S.track,Q,sp):autoFit(S.track,Q));r=b.r;if(r&&b.ord.some((v,i)=>v!==i)){ran=b.ord.slice(1,-1).join(', ');S.pts=b.ord.map(i=>S.pts[i])}}catch(e){say(e.message,1);return}
  if(!r){say('The track could not be placed. Check that the points are in the right order.',1);return}
  const{T,idx}=r,{X,Y,HR}=S.track,o=idx[0],dur=idx[idx.length-1]-o,m=dur*2+1,U=new Float64Array(m),V=new Float64Array(m),H=new Float32Array(m),at=(A,t)=>{t=Math.min(A.length-1,Math.max(0,t));const i=Math.floor(t);return i+1<A.length?A[i]+(A[i+1]-A[i])*(t-i):A[i]};
  const G=[];let gs=0;for(let k=-6;k<=6;k++){const g=Math.exp(-.5*(k*.5/1.1)**2);G.push(g);gs+=g}
  for(let i=0;i<m;i++){let x=0,y=0;for(let k=-6;k<=6;k++){const t=o+(i+k)/2;x+=G[k+6]*at(X,t);y+=G[k+6]*at(Y,t)}x/=gs;y/=gs;U[i]=T.a*x-T.b*y+T.e;V[i]=T.b*x+T.a*y+T.f;H[i]=at(HR,o+i/2)}
  const sm=idx.map(i=>i-o),miss=S.pts.map((q,i)=>Math.hypot(U[sm[i]*2]-q.x,V[sm[i]*2]-q.y)/T.s),D=new Float64Array(m);for(let i=1;i<m;i++)D[i]=D[i-1]+Math.hypot(U[i]-U[i-1],V[i]-V[i-1])/T.s;
  S.fit={s:T.s,rot:Math.atan2(T.b,T.a),dur,sp:sm,miss,U,V,H,D,X:U,Y:V,hr:H.some(v=>v>0),rms:r.rms/T.s,exact:!!sp};pull();
  const bad=S.fit.rms>25;$('fit').hidden=false;$('fit').textContent=`${sp?`Race time ${mmss(dur)}.`:`${mmss(dur)} from the start triangle to the finish, read from your track.`} The track passes within ${Math.max(1,Math.round(S.fit.rms))} m of the controls on average.${ran?` You ran the loops in another order than you clicked, so the points were renumbered: ${ran}.`:''}`;
  say(bad?'The track does not fit well. Check the order of the points, or add split times.':'Track placed.',bad);S.t=0;ui();store()}
function pull(){const f=S.fit;if(!f)return;if(!$('pull').checked){f.X=f.U;f.Y=f.V;return}
  const m=f.U.length,X=new Float64Array(m),Y=new Float64Array(m);let k=0;                  // spread each control's small offset along the legs
  const first=f.miss[0]>30?1:0,off=S.pts.map((q,i)=>i<first?[0,0]:[q.x-f.U[f.sp[i]*2],q.y-f.V[f.sp[i]*2]]);
  for(let i=0;i<m;i++){while(k<f.sp.length-2&&i>=f.sp[k+1]*2)k++;const a=f.sp[k]*2,b=f.sp[k+1]*2,w=Math.min(1,Math.max(0,(i-a)/Math.max(1,b-a)));X[i]=f.U[i]+off[k][0]*(1-w)+off[k+1][0]*w;Y[i]=f.V[i]+off[k][1]*(1-w)+off[k+1][1]*w}
  f.X=X;f.Y=Y}

/* ---------- drawing ---------- */
const look=()=>({c:$('color').value,w:+$('width').value,o:1-$('fade').value/100,credit:$('credit').value.trim()});
function drawMap(c,a,b,e,f){const z=Math.hypot(a,b);let i=0;while(i<S.mips.length-1&&z*S.map.width/S.mips[i+1].width<=1)i++;const m=S.mips[i];
  c.save();c.transform(a,b,-b,a,e,f);c.scale(S.map.width/m.width,S.map.height/m.height);c.imageSmoothingQuality='high';c.drawImage(m,0,0);c.restore()}
function line(c,i0,i1,step,fx,w,col){const f=S.fit;c.beginPath();for(let i=i0;i<i1;i+=step){const p=fx(f.X[i],f.Y[i]);i===i0?c.moveTo(p[0],p[1]):c.lineTo(p[0],p[1])}const p=fx(f.X[i1],f.Y[i1]);c.lineTo(p[0],p[1]);c.lineJoin=c.lineCap='round';c.strokeStyle=col;c.lineWidth=w;c.stroke()}
const label=()=>{const seen=[],n=S.pts.length;S.pts.forEach((p,i)=>{if(!i||i===n-1)return;const q=seen.find(s=>Math.hypot(s.x-p.x,s.y-p.y)<2);q?q.t+=' / '+i:seen.push({x:p.x,y:p.y,t:''+i})});return seen};
function drawCourse(c,fx,R,rot=0,col='#9b1f8c'){const P=S.pts.map(p=>fx(p.x,p.y)),n=P.length;c.save();c.globalAlpha=.8;c.strokeStyle=c.fillStyle=col;c.lineWidth=R*.13;c.lineJoin='round';
  for(let i=0;i+1<n;i++){const d=Math.hypot(P[i+1][0]-P[i][0],P[i+1][1]-P[i][1]);if(d<2.3*R)continue;const u=(P[i+1][0]-P[i][0])/d,v=(P[i+1][1]-P[i][1])/d;c.beginPath();c.moveTo(P[i][0]+u*R*1.1,P[i][1]+v*R*1.1);c.lineTo(P[i+1][0]-u*R*1.1,P[i+1][1]-v*R*1.1);c.stroke()}
  if(n){const a=n>1?Math.atan2(P[1][1]-P[0][1],P[1][0]-P[0][0]):-Math.PI/2;c.beginPath();for(let k=0;k<3;k++)c.lineTo(P[0][0]+Math.cos(a+k*2.0944)*R*1.15,P[0][1]+Math.sin(a+k*2.0944)*R*1.15);c.closePath();c.stroke()}
  for(let i=1;i<n;i++){c.beginPath();c.arc(P[i][0],P[i][1],R,0,7);c.stroke();if(i===n-1){c.beginPath();c.arc(P[i][0],P[i][1],R*.76,0,7);c.stroke()}}
  c.font=`500 ${R*1.7}px "Barlow Semi Condensed",Arial`;c.textBaseline='middle';for(const l of label()){const p=fx(l.x,l.y);c.fillText(l.t,p[0]+R*1.25,p[1]-R*1.1)}c.restore()}
const ringR=()=>S.R||Math.max(S.map.width,S.map.height)*.0115;
// where the camera is at race time t: next control at the top, previous at the bottom
function pose(t,W,H){const f=S.fit,q=S.pts,sp=f.sp,Z=+$('zoom').value,leg=k=>{const dx=q[k].x-q[k-1].x,dy=q[k].y-q[k-1].y,half=Math.max(Math.hypot(dx,dy)*1.1,225*f.s*Math.min(1,H/1080+.2));return[-Math.atan2(dy,dx)-Math.PI/2,Math.min(H/2,W*.9)/half*Z]};
  let k=1;while(k<sp.length-1&&t>=sp[k])k++;let[a,z]=leg(k);const turn=1.6*Math.max(1,+$('speed').value/2);if(k>1&&t-sp[k-1]<turn){let u=(t-sp[k-1])/turn;u=u*u*u*(u*(6*u-15)+10);const[a0,z0]=leg(k-1);let d=(a-a0)%(2*Math.PI);if(d>Math.PI)d-=2*Math.PI;if(d<-Math.PI)d+=2*Math.PI;a=a0+d*u;z=z0*(z/z0)**u}
  const i=Math.min(f.X.length-1,t*2),j=Math.floor(i),g=i-j,n=Math.min(j+1,f.X.length-1);return{a,z,k,x:f.X[j]+(f.X[n]-f.X[j])*g,y:f.Y[j]+(f.Y[n]-f.Y[j])*g,j}}
function drawFrame(c,W,H,t){const f=S.fit,L=look(),p=pose(t,W,H),A=Math.cos(p.a)*p.z,B=Math.sin(p.a)*p.z,e=W/2-(A*p.x-B*p.y),g=H/2-(B*p.x+A*p.y),fx=(x,y)=>[A*x-B*y+e,B*x+A*y+g],u=Math.min(W,H)/1080;
  c.globalAlpha=1;c.fillStyle='#fff';c.fillRect(0,0,W,H);drawMap(c,A,B,e,g);if($('course').checked)drawCourse(c,fx,ringR()*p.z);
  const tail=+$('tail').value,i0=tail?Math.max(0,p.j-tail*2):0;if(p.j>i0){c.globalAlpha=L.o;line(c,i0,p.j,2,fx,10*u,'#fff');line(c,i0,p.j,2,fx,6*u,L.c);const q=fx(f.X[p.j],f.Y[p.j]);c.beginPath();c.moveTo(q[0],q[1]);c.lineTo(W/2,H/2);c.stroke();c.globalAlpha=1}
  for(const[r,k]of[[16,'#fff'],[13.5,'#111'],[11,L.c]]){c.beginPath();c.arc(W/2,H/2,r*u,0,7);c.fillStyle=k;c.fill()}
  const txt=(s,x,y,z,al)=>{c.font=`600 ${z*u}px "Barlow Semi Condensed",Arial`;c.textAlign=al;c.textBaseline='alphabetic';c.lineJoin='round';c.strokeStyle='#fff';c.lineWidth=z*u*.22;c.strokeText(s,x,y);c.fillStyle='#111';c.fillText(s,x,y)};
  if($('info').checked){const q=Math.floor(t*4)/4,i=Math.round(q*2),a=Math.max(0,i-5),b=Math.min(f.D.length-1,i+5),v=(f.D[b]-f.D[a])/((b-a)/2),pc=v<.55?'-:--':mmss(1000/v);
    txt(mmss(Math.floor(t)),28*u,70*u,64,'left');txt(p.k===S.pts.length-1?'To the finish':`To control ${p.k}`,28*u,112*u,32,'left');txt(`${pc} /km`,W-28*u,60*u,46,'right');if(f.hr)txt(`${Math.round(f.H[Math.min(f.H.length-1,i)])} bpm`,W-28*u,108*u,46,'right')}
  if(L.credit)txt(L.credit,W-20*u,H-20*u,20,'right');c.textAlign='left'}
function picture(){const L=look(),pad=L.credit?Math.round(S.map.width*.018)+16:0,c=mk(S.map.width,S.map.height+pad),x=c.getContext('2d'),id=(a,b)=>[a,b];x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(S.map,0,0);
  if($('course').checked)drawCourse(x,id,ringR());
  const o=mk(S.map.width,S.map.height),y=o.getContext('2d'),e=S.fit.X.length-1;line(y,0,e,1,id,L.w*1.65,'#fff');line(y,0,e,1,id,L.w,L.c);x.globalAlpha=L.o;x.drawImage(o,0,0);x.globalAlpha=1;
  if(pad){x.fillStyle='#333';x.font=`500 ${pad*.62}px "Barlow Semi Condensed",Arial`;x.textBaseline='middle';x.fillText(L.credit,pad*.5,S.map.height+pad/2)}return c}
let raf=0;function draw(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;paint()})}
function paint(){const d=devicePixelRatio||1,W=view.clientWidth,H=view.clientHeight;if(view.width!==Math.round(W*d)||view.height!==Math.round(H*d)){view.width=Math.round(W*d);view.height=Math.round(H*d)}
  vc.setTransform(1,0,0,1,0,0);vc.clearRect(0,0,view.width,view.height);
  if(!S.map){contours(view.width,view.height);return}
  if(S.mode==='video'){const[w,h]=$('vsize').value.split('x').map(Number),k=Math.min((W-32)/w,(H-110)/h);vc.save();vc.setTransform(d*k,0,0,d*k,d*(W-w*k)/2,d*(16+(H-110-h*k)/2));vc.beginPath();vc.rect(0,0,w,h);vc.clip();
    drawFrame(vc,w,h,S.t);vc.restore();return}
  const{x,y,z}=S.cam,fx=(a,b)=>[a*z+x,b*z+y],L=look();vc.setTransform(d,0,0,d,0,0);drawMap(vc,z,0,x,y);if($('course').checked)drawCourse(vc,fx,ringR()*z);
  if(S.fit){vc.globalAlpha=L.o;const e=S.fit.X.length-1;line(vc,0,e,1,fx,L.w*1.65*z,'#fff');line(vc,0,e,1,fx,L.w*z,L.c);vc.globalAlpha=1}
  if(S.mode==='crop'&&box){const[a,b,q,r]=box;vc.fillStyle='rgba(20,20,20,.5)';vc.beginPath();vc.rect(0,0,W,H);vc.rect(Math.min(a,q),Math.min(b,r),Math.abs(q-a),Math.abs(r-b));vc.fill('evenodd');vc.strokeStyle='#9b1f8c';vc.lineWidth=2;vc.strokeRect(a,b,q-a,r-b)}
  S.pts.forEach((p,i)=>{const[a,b]=fx(p.x,p.y);vc.beginPath();vc.arc(a,b,S.fit?3.5:7,0,7);vc.fillStyle='#9b1f8c';vc.fill();vc.lineWidth=2;vc.strokeStyle='#fff';vc.stroke()});
  if(!S.fit){vc.font='700 17px "Barlow Semi Condensed",Arial';vc.textBaseline='middle';vc.lineWidth=4;vc.lineJoin='round';const n=S.pts.length,l=label();if(n)l.push({...S.pts[0],t:'Start'});if(n>1)l.push({...S.pts[n-1],t:`${n-1} (last)`});
    for(const q of l){if(q.t===''+(n-1))continue;const[a,b]=fx(q.x,q.y);vc.strokeText(q.t,a+11,b);vc.fillStyle='#76146a';vc.fillText(q.t,a+11,b)}}}

/* ---------- terrain for the empty page and the example map ---------- */
const hills=(sx,sy,seed)=>{let r=seed;const R=()=>(r=(r*16807)%2147483647)/2147483647,B=[...Array(16)].map(()=>[R()*sx,R()*sy,(.06+R()*.13)*Math.max(sx,sy),R()*2-.6]);return(x,y)=>{let h=0;for(const[a,b,s,k]of B)h+=k*Math.exp(-((x-a)**2+(y-b)**2)/(2*s*s));return h+.05*Math.sin(x/sx*23)*Math.cos(y/sy*19)}};
function iso(c,W,H,h,g,step,w,col){const nx=Math.ceil(W/g)+1,ny=Math.ceil(H/g)+1,A=new Float32Array(nx*ny);for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)A[j*nx+i]=h(i*g,j*g);c.strokeStyle=col;c.lineCap='round';
  for(let n=-14;n<30;n++){const L=n*step+.001;c.lineWidth=n%5?w:w*1.9;c.beginPath();for(let j=0;j<ny-1;j++)for(let i=0;i<nx-1;i++){const q=[A[j*nx+i],A[j*nx+i+1],A[(j+1)*nx+i+1],A[(j+1)*nx+i]],E=[];
      for(let k=0;k<4;k++){const a=q[k],b=q[(k+1)%4];if((a<L)!==(b<L)){const f=(L-a)/(b-a);E.push(k===0?[i+f,j]:k===1?[i+1,j+f]:k===2?[i+1-f,j+1]:[i,j+1-f])}}
      for(let k=0;k+1<E.length;k+=2){c.moveTo(E[k][0]*g,E[k][1]*g);c.lineTo(E[k+1][0]*g,E[k+1][1]*g)}}c.stroke()}}
function contours(W,H){const d=devicePixelRatio||1;vc.fillStyle='#fff1d6';vc.fillRect(0,0,W,H);iso(vc,W,H,hills(W,H,77),12*d,.11,1.1*d,'#dd9a5c')}
function example(){const W=2600,H=1900,c=mk(W,H),x=c.getContext('2d'),h=hills(W,H,4242);x.fillStyle='#fff';x.fillRect(0,0,W,H);
  for(let j=0;j<H;j+=10)for(let i=0;i<W;i+=10){const v=Math.sin(i/210+3*Math.sin(j/330))+Math.cos(j/170+2*Math.sin(i/410));if(v>1.15){x.fillStyle=v>1.6?'#8ad58b':'#c5e8c0';x.fillRect(i,j,11,11)}else if(v<-1.35){x.fillStyle='#ffcf7a';x.fillRect(i,j,11,11)}}
  iso(x,W,H,h,10,.085,2.6,'#c8641b');x.setLineDash([26,12]);x.lineWidth=5;x.strokeStyle='#222';for(const k of[0,1]){x.beginPath();for(let i=0;i<=W;i+=20)x.lineTo(i,H*(.36+.33*k)+130*Math.sin(i/(330+90*k)+k));x.stroke()}x.setLineDash([]);
  const P=[[420,1500],[640,980],[1130,760],[980,330],[1650,300],[2210,620],[1820,1010],[2280,1430],[1560,1560],[1130,1220],[760,1600],[480,1420]].map(p=>({x:p[0],y:p[1]}));
  S.map=c;S.pts=P;S.R=40;drawCourse(x,(a,b)=>[a,b],40);
  let r=99;const R=()=>(r=(r*48271)%2147483647)/2147483647-.5,s=1.9,T=[],put=(a,b,hr)=>T.push([a/s,b/s,hr]);let t=0;                                 // invented runner, 1.9 px per metre
  for(let i=0;i<260;i++)put(P[0].x+90*Math.sin(i/40),P[0].y+110*Math.sin(i/27),105);
  for(let k=1;k<P.length;k++){const a=P[k-1],b=P[k],d=Math.hypot(b.x-a.x,b.y-a.y)/s,n=Math.round(d/(2.6+R()*.8)),A=(R()*.5)*d*s*.55,w=(R()*.4)*d*s*.2;for(let i=0;i<n;i++){const f=i/n,o=A*Math.sin(Math.PI*f)+w*Math.sin(3*Math.PI*f);put(a.x+(b.x-a.x)*f-(b.y-a.y)/d/s*o+R()*5,a.y+(b.y-a.y)*f+(b.x-a.x)/d/s*o+R()*5,168+10*Math.sin(t++/70))}for(let i=0;i<4;i++)put(b.x,b.y,176)}
  const t0=Date.UTC(2026,5,6,10);return{c,P,gpx:`<gpx><trk><trkseg>${T.map((q,i)=>`<trkpt lat="${(59.4-q[1]/110800).toFixed(7)}" lon="${(17.9+q[0]/(111320*Math.cos(59.4*Math.PI/180))).toFixed(7)}"><time>${new Date(t0+i*1000).toISOString()}</time><extensions><hr>${Math.round(q[2])}</hr></extensions></trkpt>`).join('')}</trkseg></trk></gpx>`}}

/* ---------- one picture of a window the person picks, then a crop ---------- */
$('grab').hidden=!navigator.mediaDevices?.getDisplayMedia;
$('grab').onclick=async()=>{let st;try{st=await navigator.mediaDevices.getDisplayMedia({video:{width:{ideal:7680},height:{ideal:4320}},audio:false})}catch{return say('Nothing was captured. Pick the Livelox window or tab when the browser asks.')}
  try{const v=document.createElement('video');v.muted=true;v.playsInline=true;v.srcObject=st;await v.play();await new Promise(r=>setTimeout(r,700));const c=mk(v.videoWidth,v.videoHeight);c.getContext('2d').drawImage(v,0,0);st.getTracks().forEach(t=>t.stop());
    const b=await new Promise(r=>c.toBlob(r));useMap(c,b,'Livelox capture');if(!$('credit').value)$('credit').value='Source: Livelox';window.focus();cropping(true)}catch(e){st.getTracks().forEach(t=>t.stop());say(e.message,1)}};
addEventListener('paste',e=>{const f=[...e.clipboardData.files].find(q=>q.type.startsWith('image/'));if(!f||S.busy||S.mode==='video')return;e.preventDefault();decode(f,'').then(c=>{useMap(c,f,'Pasted map');cropping(true)}).catch(x=>say(x.message,1))});
let box=null;
function cropping(on){S.mode=on?'crop':'edit';box=null;$('crop').textContent=on?'Keep the whole picture':'Crop map';say(on?'Drag a box around the map.':S.track?'Click the start on the map.':'Now choose your track.');draw()}
$('crop').onclick=()=>cropping(S.mode!=='crop');
view.addEventListener('pointerdown',e=>{if(S.mode==='crop'){view.setPointerCapture(e.pointerId);box=[e.offsetX,e.offsetY,e.offsetX,e.offsetY]}});
view.addEventListener('pointermove',e=>{if(S.mode==='crop'&&box){box[2]=e.offsetX;box[3]=e.offsetY;draw()}});
view.addEventListener('pointerup',async()=>{if(S.mode!=='crop'||!box)return;const q=box,m=(v,o,n)=>Math.round(Math.min(n,Math.max(0,(v-o)/S.cam.z))),x0=m(Math.min(q[0],q[2]),S.cam.x,S.map.width),x1=m(Math.max(q[0],q[2]),S.cam.x,S.map.width),y0=m(Math.min(q[1],q[3]),S.cam.y,S.map.height),y1=m(Math.max(q[1],q[3]),S.cam.y,S.map.height);box=null;
  if(x1-x0<150||y1-y0<150){draw();return say('That box is too small. Drag from one corner of the map to the opposite corner.')}
  const c=mk(x1-x0,y1-y0);c.getContext('2d').drawImage(S.map,-x0,-y0);useMap(c,await new Promise(r=>c.toBlob(r)),S.mapName);cropping(false)});

/* ---------- clicking on the map ---------- */
function frame(){const W=view.clientWidth,H=view.clientHeight,z=Math.min(W/S.map.width,H/S.map.height)*.96;S.cam={z,x:(W-S.map.width*z)/2,y:(H-S.map.height*z)/2}}
// if the click is near a printed purple circle, use its exact centre
function snap(x,y,tol){const w=Math.ceil(tol+90),x0=Math.max(0,Math.round(x)-w),y0=Math.max(0,Math.round(y)-w),W=Math.min(S.map.width-x0,2*w),H=Math.min(S.map.height-y0,2*w);if(W<20||H<20)return null;
  const d=S.map.getContext('2d').getImageData(x0,y0,W,H).data,pur=new Uint8Array(W*H);for(let i=0;i<W*H;i++){const r=d[i*4],g=d[i*4+1],b=d[i*4+2];pur[i]=r-g>28&&b-g>28&&r<225?1:0}
  const hit=(cx,cy,R,wd)=>{let s=0;for(let k=0;k<36;k++){const a=k*Math.PI/18;let q=0;for(let e=-wd;e<=wd&&!q;e++){const u=Math.round(cx+Math.cos(a)*(R+e)),v=Math.round(cy+Math.sin(a)*(R+e));q=u>=0&&v>=0&&u<W&&v<H&&pur[v*W+u]}s+=q}return s/36};
  let best=null;const rs=[];if(S.R)for(let r=S.R-2;r<=S.R+2;r++)rs.push(r);else for(let r=8;r<=70;r+=r<24?1:2)rs.push(r);
  const px=x-x0,py=y-y0,st=Math.max(1,Math.round(tol/14));
  for(let oy=-tol;oy<=tol;oy+=st)for(let ox=-tol;ox<=tol;ox+=st)for(const R of rs){if(Math.hypot(ox,oy)>Math.max(tol,R))continue;const a=hit(px+ox,py+oy,R,0);if(a<.45)continue;const q=a-.6*hit(px+ox,py+oy,R*.78,0)-.4*hit(px+ox,py+oy,R*1.25,0)-Math.hypot(ox,oy)/tol*.05;if(!best||q>best.q)best={q,x:px+ox,y:py+oy,R}}
  // the finish is a double circle: score both rings together
  if(S.R){let f=null;for(let oy=-tol;oy<=tol;oy+=2)for(let ox=-tol;ox<=tol;ox+=2)for(const R of[S.R*1.12,S.R*1.17,S.R*1.22]){const o=hit(px+ox,py+oy,R,1);if(o<.8)continue;for(const k of[.72,.76,.8,.84]){const q=(o+hit(px+ox,py+oy,R*k,1))/2;if(q>.85&&(!f||q>f.q))f={q,x:px+ox+x0,y:py+oy+y0,R:S.R}}}if(f)return f}
  if(!best)return null;for(let k=0;k<2;k++){const b0=best;for(let oy=-st;oy<=st;oy++)for(let ox=-st;ox<=st;ox++)for(const dr of[-1,0,1]){const R=b0.R+dr,a=hit(b0.x+ox,b0.y+oy,R,0),q=a-.6*hit(b0.x+ox,b0.y+oy,R*.78,0)-.4*hit(b0.x+ox,b0.y+oy,R*1.25,0);if(q>best.q)best={q,x:b0.x+ox,y:b0.y+oy,R}}}
  return best.q>.42?{x:best.x+x0,y:best.y+y0,R:best.R}:null}
const near=(x,y)=>{let b=-1,d=14;S.pts.forEach((p,i)=>{const q=Math.hypot(p.x*S.cam.z+S.cam.x-x,p.y*S.cam.z+S.cam.y-y);if(q<d){d=q;b=i}});return b};
function addPoint(sx,sy){const n=near(sx,sy);let p;if(n>=0){if(n===S.pts.length-1)return;p={...S.pts[n]}}
  else{const x=(sx-S.cam.x)/S.cam.z,y=(sy-S.cam.y)/S.cam.z;if(x<0||y<0||x>S.map.width||y>S.map.height)return;const c=S.pts.length?snap(x,y,Math.min(60,Math.max(8,16/S.cam.z))):null;if(c&&!S.R)S.R=c.R;p=c?{x:c.x,y:c.y}:{x,y}}
  S.pts.push(p);S.fit=null;ui()}
const ptr=new Map;let act=null;
view.addEventListener('pointerdown',e=>{if(!S.map||S.mode!=='edit')return;view.setPointerCapture(e.pointerId);const p=[e.offsetX,e.offsetY];ptr.set(e.pointerId,p);if(ptr.size===2){const[a,b]=[...ptr.values()];act={k:'pinch',d:Math.hypot(a[0]-b[0],a[1]-b[1]),m:[(a[0]+b[0])/2,(a[1]+b[1])/2],c:{...S.cam}}}else act={k:'tap',p,c:{...S.cam},n:near(...p)}});
view.addEventListener('pointermove',e=>{if(!ptr.has(e.pointerId)||!act)return;const p=[e.offsetX,e.offsetY];ptr.set(e.pointerId,p);
  if(act.k==='pinch'&&ptr.size===2){const[a,b]=[...ptr.values()],d=Math.hypot(a[0]-b[0],a[1]-b[1]),m=[(a[0]+b[0])/2,(a[1]+b[1])/2],z=Math.min(12,Math.max(.03,act.c.z*d/act.d)),k=z/act.c.z;S.cam={z,x:m[0]-(act.m[0]-act.c.x)*k,y:m[1]-(act.m[1]-act.c.y)*k};draw();return}
  if(act.k==='tap'&&Math.hypot(p[0]-act.p[0],p[1]-act.p[1])>5)act.k=act.n>=0?'move':'pan',view.classList.add('drag');
  if(act.k==='pan'){S.cam={...act.c,x:act.c.x+p[0]-act.p[0],y:act.c.y+p[1]-act.p[1]};draw()}
  if(act.k==='move'){const o=S.pts[act.n],q={x:(p[0]-S.cam.x)/S.cam.z,y:(p[1]-S.cam.y)/S.cam.z};S.pts=S.pts.map(s=>s.x===o.x&&s.y===o.y?{...q}:s);act.had=act.had||!!S.fit;S.fit=null;draw()}});
const up=e=>{if(!ptr.delete(e.pointerId)||!act)return;view.classList.remove('drag');const a=act;if(ptr.size){act={k:'none'};return}act=null;if(e.type==='pointercancel')return;if(a.k==='tap')addPoint(...a.p);if(a.k==='move'){ui();if(a.had)place()}};
view.addEventListener('pointerup',up);view.addEventListener('pointercancel',up);
view.addEventListener('wheel',e=>{if(!S.map||S.mode!=='edit')return;e.preventDefault();const k=Math.exp(-e.deltaY*(e.ctrlKey?.01:.0018)),z=Math.min(12,Math.max(.03,S.cam.z*k)),q=z/S.cam.z;S.cam={z,x:e.offsetX-(e.offsetX-S.cam.x)*q,y:e.offsetY-(e.offsetY-S.cam.y)*q};draw()},{passive:false});

/* ---------- panel ---------- */
const icon={s:'<svg width="22" height="20" viewBox="0 0 22 20"><path d="M11 2 20 18H2Z" fill="none" stroke="#9b1f8c" stroke-width="2"/></svg>',f:'<svg width="22" height="20" viewBox="0 0 22 20"><g fill="none" stroke="#9b1f8c" stroke-width="2"><circle cx="11" cy="10" r="8.5"/><circle cx="11" cy="10" r="5"/></g></svg>'};
function ui(){const n=S.pts.length,f=S.fit;$('crop').hidden=!S.map||n>0;$('sheet').hidden=!n;$('undo').disabled=$('clear').disabled=!n;$('place').disabled=!(S.track&&n>=4);$('look').hidden=!f;if(!f)$('fit').hidden=true;
  $('sheet').tBodies[0].innerHTML=S.pts.map((p,i)=>`<tr><td>${!i?icon.s:i===n-1&&f?icon.f:i}</td><td>${f?mmss(f.sp[i]):''}</td><td>${f&&i?mmss(f.sp[i]-f.sp[i-1]):''}</td><td${f&&f.miss[i]>30&&i?' class="off"':''}>${f?Math.round(f.miss[i])+' m off':!i?'Start':''}</td></tr>`).join('');
  if(f){const v=$('part').value;$('part').innerHTML='<option value="0">Whole race</option>'+S.pts.slice(1).map((_,i)=>`<option value="${i+1}">${i?`Control ${i}`:'Start'} to ${i+1===n-1?'finish':i+1}</option>`).join('');$('part').value=v&&+v<n?v:'0'}
  draw()}
const range=()=>{const k=+$('part').value,f=S.fit;return k?[f.sp[k-1],Math.min(f.dur,f.sp[k]+(k<f.sp.length-1?3:0))]:[0,f.dur]};
function est(){if(!S.fit)return;const[a,b]=range(),d=(b-a)/$('speed').value,mb=d*$('rate').value/8;$('est').textContent=`${mmss(d)} long, about ${mb<950?Math.max(1,Math.round(mb))+' MB':(mb/1000).toFixed(1)+' GB'}.`}
function seek(t){S.t=t;$('clock').textContent=mmss(Math.floor(t));const[a,b]=range();$('seek').value=(t-a)/Math.max(1,b-a);draw()}
let playing=0;function stop(){cancelAnimationFrame(playing);playing=0;$('play').textContent='Play'}
$('play').onclick=()=>{if(playing)return stop();$('play').textContent='Pause';let last=performance.now();const[a,b]=range();if(S.t>=b-.1)S.t=a;const go=n=>{seek(Math.min(b,S.t+(n-last)/1000*$('speed').value));last=n;S.t>=b?stop():playing=requestAnimationFrame(go)};playing=requestAnimationFrame(go)};
$('seek').oninput=e=>{stop();const[a,b]=range();seek(a+(b-a)*e.target.value)};
function mode(m){S.mode=m;$('edit').hidden=m==='video';$('video').hidden=$('player').hidden=m!=='video';view.classList.toggle('video',m==='video');stop();$('panel').scrollTop=0;if(m==='video'){est();seek(range()[0])}draw()}
$('toVideo').onclick=()=>mode('video');$('back').onclick=()=>{if(S.busy)cancel=true;mode('edit')};
for(const i of['vsize','part','fps','speed','rate','zoom','tail','info'])$(i).addEventListener('input',()=>{est();if(i==='part')seek(range()[0]);draw()});
for(const i of['color','width','fade','course','credit'])$(i).addEventListener('input',()=>{draw();keep()});
$('pull').onchange=()=>{pull();draw()};
$('undo').onclick=()=>{S.pts.pop();S.fit=null;ui()};$('clear').onclick=()=>{S.pts=[];S.R=0;S.fit=null;ui()};$('place').onclick=()=>{say('Placing the track');setTimeout(place,40)};
for(const i of['mapFile','gpxFile'])$(i).onchange=e=>{take([...e.target.files]);e.target.value=''};
addEventListener('dragover',e=>{e.preventDefault();$('empty').classList.add('over')});addEventListener('dragleave',()=>$('empty').classList.remove('over'));
addEventListener('drop',e=>{e.preventDefault();$('empty').classList.remove('over');if(!S.busy)take([...e.dataTransfer.files].sort(a=>/\.(gpx|tcx)$/i.test(a.name)?1:-1))});
new ResizeObserver(draw).observe($('stage'));document.fonts?.ready.then(draw);
$('demo').onclick=()=>{const x=example();x.c.toBlob(b=>{useMap(x.c,b,'Example map');S.pts=x.P;S.R=40;try{useTrack(x.gpx,'Example track')}catch(e){say(e.message,1)}})};
const base=()=>(S.trackName||S.mapName||'race').replace(/\.[^.]+$/,'').replace(/[^\p{L}\p{N} ._-]+/gu,'').trim()||'race';
function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4)}
$('save').onclick=()=>picture().toBlob(b=>{if(!b)return say('The picture is too large for this browser. Try a smaller map.',1);download(b,base()+' map.png');say('Picture saved.')},'image/png');

/* ---------- video ---------- */
let cancel=false;
function sink(){                                                       // collects the file in pieces, so long races do not need one huge buffer
  const parts=[];let end=0,head=null,buf=[],bl=0;const flush=()=>{if(bl){parts.push(new Blob(buf));buf=[];bl=0}};
  return{write(d,pos){d=d.slice();if(pos===end){if(!head||head.length<65536){const h=new Uint8Array((head?.length||0)+d.length);if(head)h.set(head);h.set(d,head?.length||0);head=h}else{buf.push(d);bl+=d.length;if(bl>16e6)flush()}end+=d.length}
      else if(pos+d.length<=head.length)head.set(d,pos);else throw Error('The video file could not be written.')},
    blob(){flush();return new Blob([head,...parts],{type:'video/mp4'})}}}
async function render(){
  if(!('VideoEncoder'in window))return say('This browser cannot make videos. Use the latest Safari, Chrome or Edge on a computer.',1);
  const[W,H]=$('vsize').value.split('x').map(Number),fps=+$('fps').value,sp=+$('speed').value,[a,b]=range(),N=Math.max(1,Math.round((b-a)/sp*fps)),bitrate=$('rate').value*1e6;let cfg=null;
  for(const codec of['avc1.640028','avc1.64002a','avc1.4d002a','avc1.42e02a','avc1.42002a','avc1.420033'])for(const hardwareAcceleration of['prefer-hardware','no-preference']){const c={codec,width:W,height:H,bitrate,framerate:fps,hardwareAcceleration,avc:{format:'avc'}};try{if(!cfg&&(await VideoEncoder.isConfigSupported(c)).supported)cfg=c}catch{}}
  if(!cfg)return say('This browser cannot make MP4 video. Use the latest Safari, Chrome or Edge.',1);
  stop();S.busy=true;cancel=false;$('render').hidden=true;$('prog').hidden=false;const lock=document.querySelectorAll('#video select,#video input,#seek,#play');lock.forEach(e=>e.disabled=true);let wake;try{wake=await navigator.wakeLock?.request('screen')}catch{}
  const out=sink(),mux=new Mp4Muxer.Muxer({target:new Mp4Muxer.StreamTarget({onData:(d,p)=>out.write(d,p)}),video:{codec:'avc',width:W,height:H,frameRate:fps},fastStart:false});let bad=null;
  const enc=new VideoEncoder({output:(c,m)=>{try{mux.addVideoChunk(c,m)}catch(e){bad=e}},error:e=>bad=e});
  try{enc.configure(cfg);const c=mk(W,H),x=c.getContext('2d',{alpha:false}),t0=performance.now();let ui=0;
    for(let n=0;n<N&&!cancel;n++){if(bad)throw bad;drawFrame(x,W,H,Math.min(b,a+n/fps*sp));const f=new VideoFrame(c,{timestamp:Math.round(n*1e6/fps),duration:Math.round(1e6/fps)});enc.encode(f,{keyFrame:n%(fps*4)===0});f.close();
      while(enc.encodeQueueSize>6&&!bad)await new Promise(r=>{let k=setTimeout(r,60);enc.addEventListener?.('dequeue',()=>{clearTimeout(k);r()},{once:true})});
      const now=performance.now();if(now-ui>250){ui=now;$('bar').value=n/N;const left=(now-t0)/1000/(n+1)*(N-n);$('ptext').textContent=n<fps?'Starting':`${Math.floor(n/N*100)}% done, about ${left<90?Math.ceil(left)+' seconds':Math.ceil(left/60)+' minutes'} left. Keep this tab open.`;await new Promise(r=>{const m=new MessageChannel;m.port1.onmessage=r;m.port2.postMessage(0)})}}
    if(cancel)say('Video cancelled.');else{await enc.flush();if(bad)throw bad;mux.finalize();download(out.blob(),base()+(+$('part').value?` leg ${$('part').value}`:'')+' map video.mp4');say('Video saved.')}
  }catch(e){console.error(e);say(`The video stopped: ${e.message||e}`,1)}finally{if(enc.state!=='closed')enc.close();wake?.release?.();S.busy=false;$('render').hidden=false;$('prog').hidden=true;$('bar').value=0;lock.forEach(e=>e.disabled=false);draw()}}
$('render').onclick=render;$('cancel').onclick=()=>cancel=true;
addEventListener('beforeunload',e=>{if(S.busy)e.preventDefault()});

/* ---------- saved races (IndexedDB, this browser only) ---------- */
const db=new Promise((ok,no)=>{try{const r=indexedDB.open('race-map',1);r.onupgradeneeded=()=>r.result.createObjectStore('races',{keyPath:'id'});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}catch(e){no(e)}});db.catch(()=>{});
const tx=async(m,f)=>{const s=(await db).transaction('races',m).objectStore('races');return new Promise((ok,no)=>{const r=f(s);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})};
async function store(){if(!S.fit||S.mapName==='Example map')return;S.id=S.id||Date.now();try{await tx('readwrite',s=>s.put({id:S.id,name:base(),map:S.mapBlob,mapName:S.mapName,track:S.trackText,trackName:S.trackName,pts:S.pts,R:S.R,splits:$('splits').value,look:{color:$('color').value,width:$('width').value,fade:$('fade').value,credit:$('credit').value,course:$('course').checked}}));list()}catch{}}
let kt;const keep=()=>{clearTimeout(kt);kt=setTimeout(store,800)};
async function list(){let R=[];try{R=await tx('readonly',s=>s.getAll())}catch{}$('lib').hidden=!R.length;$('races').innerHTML='';for(const r of R.reverse()){const li=document.createElement('li'),o=document.createElement('button'),d=document.createElement('button');o.textContent=r.name;d.textContent='Delete';d.setAttribute('aria-label','Delete '+r.name);
    o.onclick=async()=>{try{useMap(await decode(r.map,r.mapName),r.map,r.mapName);S.R=r.R;S.pts=r.pts;S.id=r.id;$('splits').value=r.splits||'';for(const k of['color','width','fade','credit'])$(k).value=r.look[k];$('course').checked=r.look.course;useTrack(r.track,r.trackName)}catch(e){say(e.message,1)}};
    d.onclick=async()=>{if(confirm(`Delete ${r.name}? This cannot be undone.`)){await tx('readwrite',s=>s.delete(r.id));if(S.id===r.id)S.id=null;list()}};li.append(o,d);$('races').append(li)}}
list();ui();
