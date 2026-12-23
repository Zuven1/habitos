/* cosmos.js — dibujo con WebGL puro: red cósmica, galaxias, estrellas, agujeros negros, planetas y suelo.
   Todo son puntos o un solo rectángulo por pasada, para que vaya ligero en el móvil. */
'use strict';
const Cos = (() => {
  const { h32, rng, clamp, smooth, lerp } = Sim;
  let gl, cv, P = {}, quad, noiseT, ok = false, fps = 60;
  const F = 1.7; // distancia focal

  /* ───────── ruido en JS (relieve) ───────── */
  const lat = (x, y, z, s) => h32(s, x, y, z) / 4294967296;
  const vn = (x, y, z, s) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let a = x - X, b = y - Y, c = z - Z; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c);
    const l = (i, j, k) => lat(X + i, Y + j, Z + k, s), m = (p, q, t) => p + (q - p) * t;
    return m(m(m(l(0, 0, 0), l(1, 0, 0), a), m(l(0, 1, 0), l(1, 1, 0), a), b), m(m(l(0, 0, 1), l(1, 0, 1), a), m(l(0, 1, 1), l(1, 1, 1), a), b), c);
  };
  /* altura en un punto de la esfera; los continentes derivan con la edad (tectónica) */
  const height = (Pl, x, y, z) => {
    const s = Pl.p.seed, d = Pl.p.kind === 'roca' ? Pl.age / 1100 * Math.min(1.6, Pl.p.m + .3) : 0; let h = 0, a = .5, f = 1.55;
    const wx = vn(x * 1.4 + d * .5, y * 1.4, z * 1.4, s + 9) - .5;
    for (let i = 0; i < 4; i++) { let n = vn(x * f + d * (i ? .8 : 1) + wx * 1.2 + 9, y * f - d * .45 + 5, z * f + d * .35 * (i & 1 ? -1 : 1), s + i); if (i === 1) n = 1 - Math.abs(n * 2 - 1); h += a * n; a *= .5; f *= 2.13; }
    return h / .9375;
  };
  const HW = 256, HH = 128;
  const newMap = () => ({ d: new Uint8Array(HW * HH * 4), w: new Uint8Array(HW * HH * 4), row: 0, hist: null, tex: null, ready: false, age: -1, pid: '' });
  const mapRows = (M, Pl, n) => { // relieve en filas repartidas entre fotogramas
    if (M.pid !== Pl.p.id) { M.pid = Pl.p.id; M.row = 0; M.ready = false; M.age = -1; }
    if (M.row === 0) { if (M.ready && Math.abs(Pl.age - M.age) < 3 && M.nc === Pl.crat.length) return; M.age = Pl.age; M.nc = Pl.crat.length; M.cr = Pl.crat.map(c => { const q = Math.sqrt(1 - c.z * c.z); return [q * Math.cos(c.lon), c.z, q * Math.sin(c.lon), Math.min(.55, c.d / 520 + .025), Math.exp(-(Pl.k - c.k) / (Pl.liq > .1 ? 160 : 2500))]; }).filter(c => c[4] > .05); }
    for (; n > 0 && M.row < HH; n--, M.row++) {
      const la = (M.row / (HH - 1) - .5) * Math.PI, y = Math.sin(la), c = Math.cos(la);
      for (let i = 0; i < HW; i++) {
        const lo = (i / HW - .5) * 6.283185, x = c * Math.cos(lo), z = c * Math.sin(lo); let h = height(Pl, x, y, z), e = 0;
        for (const q of M.cr) { const dd = Math.sqrt((x - q[0]) ** 2 + (y - q[1]) ** 2 + (z - q[2]) ** 2) / q[3]; if (dd < 1.7) { const r = dd < 1 ? (dd * dd - .8) * .16 : .032 * (1.7 - dd) / .7; h += r * q[4] * Math.min(1, q[3] * 9); e = Math.max(e, (1.7 - dd) / 1.7 * q[4]); } }
        const o = (M.row * HW + i) * 4; M.w[o] = clamp((h - .2) / .65) * 255; M.w[o + 1] = vn(x * 3 + 40, y * 3, z * 3, Pl.p.seed + 50) * 255; M.w[o + 2] = e * 255; M.w[o + 3] = 255;
      }
    }
    if (M.row >= HH) { M.row = 0; const t = M.d; M.d = M.w; M.w = t; M.ready = true; M.dirty = true; const H = new Float32Array(257); let T = 0; for (let j = 0; j < HH; j++) { const w = Math.cos((j / (HH - 1) - .5) * Math.PI); for (let i = 0; i < HW; i += 2) { H[M.d[(j * HW + i) * 4] + 1] += w; T += w; } } for (let i = 1; i < 257; i++) H[i] = H[i - 1] + H[i] / T; M.hist = H; }
  };
  const seaLevel = (M, f) => { if (!M.hist || f <= 0) return -.05; let i = 0; while (i < 256 && M.hist[i + 1] < f) i++; return (i + 1) / 256; };
  const mapAt = (M, lon, la) => { const i = ((Math.floor((lon / 6.283185 + .5) * HW) % HW) + HW) % HW, j = clamp(Math.floor((la / Math.PI + .5) * HH), 0, HH - 1); return M.d[(j * HW + i) * 4] / 255; };

  /* ───────── colores ───────── */
  const black = T => { // color de cuerpo negro
    const t = clamp(T, 800, 4e4) / 100; let r, g, b; r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -.1332); g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -.0755); b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
    return [clamp(r / 255), clamp(g / 255), clamp(b / 255)];
  };
  const hsl = (h, s, l) => { const f = n => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
  const css = (c, a = 1) => `rgba(${c[0] * 255 | 0},${c[1] * 255 | 0},${c[2] * 255 | 0},${a})`;

  /* ───────── programas ───────── */
  const VQ = 'attribute vec2 a;varying vec2 v;uniform vec4 uB;void main(){v=a;gl_Position=vec4(a*uB.zw+uB.xy,0.,1.);}';
  const NO = 'uniform sampler2D uN;vec3 tri(vec3 n,float s){vec3 w=pow(abs(n),vec3(5.));w/=w.x+w.y+w.z;return texture2D(uN,n.yz*s).rgb*w.x+texture2D(uN,n.zx*s+.37).rgb*w.y+texture2D(uN,n.xy*s+.71).rgb*w.z;}';
  const SRC = {
    /* materia y galaxias de la red cósmica */
    web: ['attribute vec3 q,d;attribute vec4 c;attribute float b;uniform mat3 uR;uniform vec3 uT;uniform vec4 uV;uniform float uG,uS,uK,uPx;varying vec4 vc;varying float vs,vr;void main(){vec3 p=uR*((q+uG*d-uT)*uS);float w=uV.x-p.z;bool g=c.a>1.5;float on=g?smoothstep(b,b+160.,uK):1.;float f=1.-smoothstep(5.,7.6,length(q-uT));gl_Position=vec4(p.x*uV.y/uV.z,p.y*uV.y,0.,w);if(w<.02||on*f<=0.)gl_Position=vec4(2.,2.,2.,1.);float sz=(g?c.a-1.:.05)*uPx/max(w,.02)*(g?.085:.36);vs=sz;vr=b*7.13;gl_PointSize=clamp(sz,1.3,90.);float l=g?1.:.5;vc=vec4(c.rgb,on*f*l*min(1.,sz/1.3+.12)*uV.w);}',
      'precision mediump float;varying vec4 vc;varying float vs,vr;void main(){vec2 p=gl_PointCoord*2.-1.;float a;if(vs>7.){float s=sin(vr),c=cos(vr);p=vec2(p.x*c-p.y*s,(p.x*s+p.y*c)*(1.4+1.4*fract(vr*3.7)));float r=length(p),t=atan(p.y,p.x);a=exp(-r*4.6)*1.5+exp(-r*3.2)*.6*(.5+.5*sin(2.*t+r*9.+vr));a*=smoothstep(1.,.55,r);}else{float r=dot(p,p);a=max(0.,1.-r);a*=a;}gl_FragColor=vec4(vc.rgb*a*vc.a,1.);}'],
    /* estrellas de una galaxia: nacen, viven y mueren según su masa */
    gal: ['attribute vec3 p;attribute vec4 s;uniform mat3 uR;uniform vec3 uT;uniform vec4 uV;uniform float uK,uFl,uPx,uA;varying vec4 vc;void main(){float ca=cos(uA),sa=sin(uA);vec3 P0=vec3(p.x*ca-p.z*sa,p.y,p.x*sa+p.z*ca);vec3 q=uR*(P0-uT);float w=uV.x-q.z;gl_Position=vec4(q.x*uV.y/uV.z,q.y*uV.y,0.,w);float m=s.x,a=uK-s.y;if(s.w>0.&&a>0.)a=mod(a,s.w);float lm=log(m)/2.303;vec3 c=m<1.?mix(vec3(1.,.5,.28),vec3(1.,.86,.62),smoothstep(-.9,0.,lm)):mix(vec3(1.,.9,.72),vec3(.6,.75,1.),smoothstep(0.,.9,lm));float sz=.95+.7*max(0.,lm+.9),l=.62+.38*smoothstep(-.6,.8,lm);if(a<0.){l=0.;}else if(a>s.z){float d=a-s.z;if(m>8.&&d<uFl){float k=1.-d/uFl;sz=9.*k+2.;l=1.6;c=mix(vec3(1.,.6,.5),vec3(.9,.95,1.),k);}else{sz=.5;l=m>22.?0.:.13;c=vec3(.75,.85,1.);}}else if(a>.92*s.z){c=vec3(1.,.45,.25);sz=1.7;l=.75;}if(w<.004)l=0.;gl_PointSize=clamp(sz*uPx*(.55+.5/max(w,.03)),1.,46.);vc=vec4(c,l*uV.w);if(l<=0.)gl_Position=vec4(2.,2.,2.,1.);}',
      'precision mediump float;varying vec4 vc;void main(){vec2 p=gl_PointCoord*2.-1.;float r=dot(p,p),a=max(0.,1.-r);a=a*a*(.6+.9*exp(-r*7.));gl_FragColor=vec4(vc.rgb*a*vc.a,1.);}'],
    /* nubes de gas y cielo de fondo */
    dot: ['attribute vec3 p;attribute vec4 c;uniform mat3 uR;uniform vec3 uT;uniform vec4 uV;uniform float uPx,uA;varying vec4 vc;void main(){float ca=cos(uA),sa=sin(uA);vec3 P0=vec3(p.x*ca-p.z*sa,p.y,p.x*sa+p.z*ca);vec3 q=uR*(P0-uT);float w=uV.x-q.z;gl_Position=vec4(q.x*uV.y/uV.z,q.y*uV.y,0.,w);if(w<.03)gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=c.a<.01?min(c.a*uPx/w,3.4):min(c.a*uPx/max(w,.05),260.);vc=vec4(c.rgb,uV.w);}',
      'precision mediump float;varying vec4 vc;void main(){vec2 p=gl_PointCoord*2.-1.;float a=max(0.,1.-dot(p,p));gl_FragColor=vec4(vc.rgb*a*a*vc.a,1.);}'],
    /* plasma primordial y fondo de microondas */
    bg: [VQ, 'precision highp float;varying vec2 v;uniform vec3 uC;uniform vec4 uP;' + NO + 'void main(){vec2 p=v*vec2(uP.x,1.);float r=length(p),f=0.;for(int i=0;i<3;i++){float k=fract(uP.y+float(i)/3.),z=exp2(-k*2.6)*1.5;vec2 q=p*z+float(i)*.37;vec3 n=texture2D(uN,q).rgb;f+=(n.r*.55+texture2D(uN,q*2.6+n.xy*.3).g*.45)*(.5-.5*cos(6.28318*k))*.667;}f=smoothstep(.3,.68,f);vec3 c=uC*(.2+.62*f)*mix(vec3(1.),uC*1.25,1.-f);c+=uC*exp(-r*3.4)*(.35+.2*sin(uP.z*3.));gl_FragColor=vec4(c*uP.w+vec3(.024,.018,.035)*(1.-uP.w),1.);}'],
    star: [VQ, 'precision highp float;varying vec2 v;uniform vec3 uC;uniform vec4 uP;' + NO + 'void main(){vec2 p=v*6.;float r=length(p);vec3 o=vec3(0.);{float z=sqrt(max(0.,1.-r*r));vec3 n=vec3(p,z);float t=uP.x;vec3 q=vec3(n.x*cos(t)+n.z*sin(t),n.y,n.z*cos(t)-n.x*sin(t));float g=tri(q,.9).r*.6+tri(q+.3,2.3).g*.4;float s=smoothstep(.36,.28,tri(q,.45).b)*uP.y;o=(uC*(.55+.62*z)*(.72+.62*g)*(1.-.55*s)+vec3(1.)*.22*z)*smoothstep(1.03,.95,r);}float d=max(0.,r-1.);float a=atan(p.y,p.x);float ry=texture2D(uN,vec2(a*.32,uP.x*.35)).r;o+=uC*(exp(-d*2.6)*.55*(.6+.8*ry)+exp(-d*.95)*.16)*smoothstep(.95,1.03,r)*smoothstep(6.,3.4,r);o+=uC*exp(-r*1.1)*.05*smoothstep(6.,3.,r);gl_FragColor=vec4(o*uP.w,1.);}'],
    /* agujero negro: cada rayo de luz se curva con la geodésica de Schwarzschild */
    hole: [VQ, 'precision highp float;varying vec2 v;uniform mat3 uR;uniform vec4 uP;uniform vec2 uQ;' + NO + 'vec3 sky(vec3 d){vec3 g=floor(d*46.);float h=fract(sin(dot(g,vec3(12.99,78.23,37.72)))*43758.5);vec3 f=fract(d*46.)-.5;float s=smoothstep(.985,1.,h)*smoothstep(.36,.0,length(f));vec3 n=tri(d,.5);return vec3(1.,.93,.86)*s*1.2+mix(vec3(.16,.06,.12),vec3(.05,.08,.2),n.g)*smoothstep(.42,.75,n.r)*.6;}void main(){vec3 p=vec3(0.,0.,uP.x)*uR;vec3 d=normalize(vec3(v.x*uP.y,v.y,-1.7)*uR);vec3 h=cross(p,d);float h2=dot(h,h),al=1.;vec3 c=vec3(0.);for(int i=0;i<72;i++){float r=length(p);if(r<1.){al=0.;break;}float s=clamp(.13*(r-.75),.045,1.3);d-=1.5*h2*p/(r*r*r*r*r)*s;vec3 q=p+d*s;if(p.y*q.y<0.&&uQ.x>0.){vec3 k=mix(p,q,p.y/(p.y-q.y));float R=length(k.xz);if(R>2.7&&R<9.5){float t=atan(k.z,k.x)+uP.z*3.2/pow(R,1.5);float n=texture2D(uN,vec2(t*.4775,R*.13)).r*.65+texture2D(uN,vec2(t*.955,R*.41)).g*.45;float e=smoothstep(2.7,3.4,R)*smoothstep(9.5,4.5,R);vec3 vl=normalize(vec3(-k.z,0.,k.x));float dp=1.-.62*dot(vl,normalize(d))/sqrt(R*.42);dp=dp*dp*dp;vec3 col=mix(vec3(1.,.36,.12),vec3(1.,.93,.86),clamp(1.35-R*.16+.25*(dp-1.),0.,1.));c+=al*col*e*n*dp*1.7*uQ.x;al*=1.-.72*e;}}p=q;if(r>uP.x+3.&&dot(p,d)>0.)break;}c+=al*sky(normalize(d));gl_FragColor=vec4(c*uP.w,1.);}'],
    /* planeta: relieve real + mar, hielo, lava, plantas, nubes, atmósfera y ciudades */
    globe: [VQ, 'precision highp float;varying vec2 v;uniform sampler2D uH;uniform mat3 uR;uniform vec3 uSun,uA,uB1,uLa,uSe,uVe,uSt;uniform vec4 uP,uQ,uW,uHit,uZ;' + NO +
      'void main(){vec2 p=v*1.4;float r2=dot(p,p),al=uZ.x;if(r2>1.){float d=sqrt(r2)-1.;vec3 n=vec3(p/sqrt(r2),0.);float l=smoothstep(-.35,.6,dot(n,uSun));float a=exp(-d*mix(26.,9.,clamp(uW.x,0.,1.)))*clamp(uW.x,0.,1.)*.8*smoothstep(.4,.0,d);vec3 c=uB1*a*l;gl_FragColor=vec4(c*al,a*l*al);return;}' +
      'vec3 n=vec3(p,sqrt(1.-r2)),q=n*uR;float l=dot(n,uSun);vec3 c;vec3 em=vec3(0.);float gloss=0.;' +
      'if(uZ.y>.5){vec3 w=tri(q*vec3(.5,1.,.5)+uW.z*.004,.55);float la=q.y+(w.r-.5)*.17*uZ.z;float b=sin(la*uZ.w)+.45*sin(la*uZ.w*2.3+1.7)+(tri(q,1.7).g-.5)*.9;c=mix(uLa,uSe,smoothstep(-.9,.9,b));c=mix(c,uVe,smoothstep(.7,1.5,b)*.7);vec3 sp=q-normalize(vec3(.75,-.36,.55));float s=length(sp*vec3(1.,2.1,1.));c=mix(c,uVe*1.1,smoothstep(.27,.12,s)*uZ.z*.8);}' +
      'else{vec2 u=vec2(atan(q.z,q.x)/6.283185+.5,asin(clamp(q.y,-1.,1.))/3.141593+.5);vec4 h=texture2D(uH,u);vec3 dn=tri(q,uP.w),d2=tri(q,uP.w*4.3);float H=h.r+(dn.r-.5)*.085+(d2.g-.5)*.035;float hx=texture2D(uH,u+vec2(.0045,0.)).r-h.r,hy=texture2D(uH,u+vec2(0.,.009)).r-h.r;float sea=uP.x;float e=H-sea;float ice=uP.y;float cold=smoothstep(-.07,.07,abs(q.y)*.86+(dn.g-.5)*.22-(1.-ice*1.18)+max(0.,e)*.55*step(.03,ice));cold*=uQ.w;' +
      'if(e<0.){c=mix(uSe*1.35+vec3(.02,.05,.05),uSe*.55,smoothstep(0.,-.16,e));gloss=1.-cold;c=mix(c,uVe*.6,uQ.y*.22*smoothstep(-.09,0.,e));}else{float dry=h.g+(dn.b-.5)*.5;c=mix(uLa,uA,smoothstep(.03,.34,e+(dn.b-.5)*.12));c=mix(c,uLa*1.25+.05,smoothstep(.02,.0,e)*step(0.,sea));c=mix(c,uVe*(.62+.7*dn.r),uQ.x*smoothstep(.78,.4,dry+e*1.2)*smoothstep(.004,.02,e));c*=.82+.42*d2.r;l+=clamp(-hx*uSun.x*4.+hy*uSun.y*3.,-.35,.35)*(1.-r2)*smoothstep(0.,.06,e)*1.4;}' +
      'c=mix(c,vec3(.3,.26,.25)*(.7+.6*d2.g),h.b*.55*step(0.,e));c=mix(c,vec3(.88,.94,1.)*(.86+.2*dn.r),cold);' +
      'float lv=uP.z;if(lv>.004){float k=dn.r*.55+d2.b*.3+(1.-h.r)*.35+.04*sin(uW.z*.5+dn.g*14.);float m=smoothstep(1.02-lv*1.05,1.1-lv*.8,k+.18);float cr=smoothstep(.075,.0,abs(dn.b-.5))*min(1.,lv*4.);m=max(m,cr);c=mix(c,vec3(.09,.06,.06),min(1.,lv*3.)*.85);em+=mix(vec3(.85,.13,.02),vec3(1.,.72,.25),smoothstep(.6,1.,k))*m*1.15;}' +
      'float cl=uQ.z;if(cl>.01){vec3 t=q;float a1=uW.z*.006;t.xz=mat2(cos(a1),-sin(a1),sin(a1),cos(a1))*t.xz;vec3 k=tri(t*vec3(1.,1.6,1.),.62);float f=tri(t+k*.14,1.35).r*.62+k.g*.42;float m=smoothstep(.72-cl*.42,.92-cl*.36,f);c=mix(c,mix(vec3(.95,.95,.94),uB1*.6+.45,uZ.z),m*min(1.,cl*1.6));em*=1.-m*.65;gloss*=1.-m;}' +
      'if(uW.w>0.&&e>0.){float s=smoothstep(.61-.05*uW.w,.7,d2.r)*smoothstep(.5,.62,dn.g+.08);em+=vec3(1.,.8,.5)*s*uW.w*smoothstep(.1,-.12,l)*1.5;}}' +
      'float day=smoothstep(-.12,.35,l);vec3 o=c*(uSt*day*1.08+.022);vec3 hv=normalize(uSun+vec3(0.,0.,1.));o+=uSt*pow(max(0.,dot(n,hv)),90.)*gloss*.28*day;o+=em;float rim=pow(1.-n.z,2.6);o=mix(o,uB1*(day*1.05+.02),rim*clamp(uW.x,0.,1.)*.85);' +
      'if(uHit.w>0.){float dd=distance(q,uHit.xyz);o+=vec3(1.,.75,.45)*uHit.w*(exp(-dd*dd*90.)*3.+exp(-pow((dd-(1.-uHit.w)*.9)*14.,2.))*.7);}float ed=smoothstep(1.,.985,r2);gl_FragColor=vec4(o*al*ed,al*ed);}'],
    /* suelo visto desde arriba, o gota de agua al microscopio */
    ground: [VQ, 'precision highp float;varying vec2 v;uniform sampler2D uH;uniform vec4 uC,uP,uQ,uW;uniform vec3 uLa,uA,uSe,uVe,uSt;' + NO +
      'void main(){vec2 w=uC.xy+v*uC.zw*vec2(1.,-1.);vec2 u=w*.01;float t=uW.z;vec3 c;if(uW.x>.5){vec3 a=texture2D(uN,u*.9+t*.004).rgb,b=texture2D(uN,u*2.3-t*.007+a.xy*.12).rgb;float f=a.r*.6+b.g*.4;c=mix(uSe*.5,uSe*1.5+vec3(.03,.06,.05),f);c=mix(c,uVe*.7,uQ.y*.35*b.b);c+=pow(max(0.,1.-abs(a.g+b.r-1.)*7.),3.)*.05;c*=.55+.45*uSt;float vg=dot(v,v);c*=1.-.32*vg*.5;gl_FragColor=vec4(c*uW.w,1.);return;}' +
      'vec4 h=texture2D(uH,u);vec3 n=texture2D(uN,u*5.).rgb,m=texture2D(uN,u*17.).rgb;float e=h.r*2.-1.+uP.x+(n.r-.5)*.1;float hx=texture2D(uH,u+vec2(.012,.0)).r-h.r,hy=texture2D(uH,u+vec2(0.,.012)).r-h.r;float sh=1.+clamp((hx+hy)*3.2,-.32,.32);float ic=uP.y;' +
      'if(e<0.&&uP.w>.02){float d=-e;vec2 wv=texture2D(uN,u*7.+vec2(t*.013,t*.009)).rg,w2=texture2D(uN,u*11.-vec2(t*.011,-t*.015)).gb;float ca=pow(max(0.,1.-abs(wv.x+w2.x-1.)*5.),2.);vec3 bed=mix(uLa*.7,uSe*1.7+vec3(.02,.06,.06),.72);c=mix(bed*(.8+.3*m.r),uSe*.72,smoothstep(.0,.4,d));c=mix(c,uVe*.55,uQ.x*.35*smoothstep(.5,.1,d)*n.g);c+=ca*.04*uSt*(1.-d*.7);c+=smoothstep(.045,.0,d+.018*sin(t*1.1+n.g*9.))*.28*uSt;float k=smoothstep(.45,.7,ic+n.b*.25-.1);c=mix(c,vec3(.8,.89,.95)*(.85+.2*m.g),k);}' +
      'else{float dry=h.g+(n.b-.5)*.4;c=mix(uLa*1.18,uLa,smoothstep(.0,.12,e));c=mix(c,uA,smoothstep(.25,.75,e+(n.g-.5)*.3));c=mix(c,uVe*(.6+.55*n.r),uQ.x*smoothstep(.85,.35,dry)*smoothstep(.03,.14,e));c*=sh*(.8+.4*m.r);c=mix(c,vec3(.9,.94,.98)*(.82+.24*m.g)*sh,smoothstep(.5,.75,ic+e*.35+n.g*.2-.1));}' +
      'float lv=uP.z;if(lv>.003){float a=texture2D(uN,u*3.+vec2(t*.002,t*.003)).r,b=texture2D(uN,u*8.+a*.1).b;float k=smoothstep(1.-lv,1.12-lv*.7,a*.6+b*.35+(1.-h.r)*.4);float cr=smoothstep(.05,.0,abs(b-.5))*min(1.,lv*5.);float g=max(k,cr);c=mix(c,vec3(.12,.08,.08)*(.6+m.r),min(1.,lv*3.)*.9);vec3 hot=mix(vec3(.8,.1,.02),vec3(1.,.78,.3),clamp(b*1.6-.3+.1*sin(t+a*20.),0.,1.));gl_FragColor=vec4(mix(c*uW.y*uSt,hot,g)*uW.w,1.);return;}' +
      'float cs=smoothstep(.55,.8,texture2D(uN,u*.55+vec2(t*.004,t*.0025)).r)*uQ.z;c*=1.-.3*cs;vec3 lit=mix(vec3(.1,.13,.24),uSt,uW.y);gl_FragColor=vec4(c*lit*uW.w,1.);}'],
  };
  const mk = (vs, fs) => {
    const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) console.error('shader', gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error('link', gl.getProgramInfoLog(p)); const o = { p, u: {}, a: {} };
    let n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); while (n--) { const i = gl.getActiveUniform(p, n); o.u[i.name] = gl.getUniformLocation(p, i.name); } n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); while (n--) { const i = gl.getActiveAttrib(p, n); o.a[i.name] = gl.getAttribLocation(p, i.name); } return o;
  };
  const tex = (w, h, d, fl = gl.LINEAR) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fl); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
  let noiseD = null;
  const tileNoise = (n, seed, base, oct) => { // ruido 2D que se repite sin costuras
    const o = new Float32Array(n * n), r = rng(seed); let a = 1, S = 0;
    for (let k = 0, f = base; k < oct; k++, f *= 2, a *= .55) { const g = new Float32Array(f * f); for (let i = 0; i < f * f; i++) g[i] = r(); S += a; for (let y = 0; y < n; y++) { const Y = y * f / n, j = Y | 0; let v = Y - j; v = v * v * (3 - 2 * v); const j1 = (j + 1) % f; for (let x = 0; x < n; x++) { const X = x * f / n, i = X | 0; let u = X - i; u = u * u * (3 - 2 * u); const i1 = (i + 1) % f; o[y * n + x] += a * lerp(lerp(g[j * f + i], g[j * f + i1], u), lerp(g[j1 * f + i], g[j1 * f + i1], u), v); } } }
    let mn = 9, mx = -9; for (const v of o) { if (v < mn) mn = v; if (v > mx) mx = v; } for (let i = 0; i < o.length; i++) o[i] = (o[i] - mn) / (mx - mn); return o;
  };
  const init = c => {
    cv = c; gl = c.getContext('webgl', { alpha: false, antialias: true, depth: true, powerPreference: 'high-performance' }); if (!gl) return false; P = {}; if (!SRC.world) { /* el mismo planeta, visto con perspectiva real desde la nave: cada píxel lanza un rayo a la esfera */
      let f = SRC.globe[1]; const sw = (a, b) => { if (!f.includes(a)) throw Error('globo: ' + a); f = f.split(a).join(b); }; sw('uniform mat3 uR;', 'uniform mat3 uR;uniform vec4 uB,uCe,uPj;'); sw('vec2 p=v*1.4;float r2=dot(p,p),al=uZ.x;', 'vec2 nd=v*uB.zw+uB.xy;vec3 rd=normalize(vec3(nd.x/uPj.x,(nd.y-uPj.z)/uPj.y,-1.));float bb=dot(rd,uCe.xyz);vec3 hc=cross(rd,uCe.xyz);float h2=dot(hc,hc),RR=uCe.w*uCe.w,r2=(h2+(bb<0.?9.*bb*bb:0.))/RR,al=uZ.x;'); sw('vec3 n=vec3(p/sqrt(r2),0.);', 'vec3 n=normalize(rd*bb-uCe.xyz);'); sw('vec3 n=vec3(p,sqrt(1.-r2)),q=n*uR;', 'vec3 n=(rd*(bb-sqrt(max(0.,RR-h2)))-uCe.xyz)/uCe.w,q=n*uR;'); sw('uSun+vec3(0.,0.,1.)', 'uSun-rd'); sw('1.-n.z', '1.-dot(-rd,n)'); SRC.world = [VQ, f]; }
    for (const k in SRC) P[k] = mk(...SRC[k]);
    quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    if (!noiseD) { const N = 256, a = [5, 6, 7].map((s, i) => tileNoise(N, s * 991, 4 + i, 5)); noiseD = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { noiseD[i * 4] = a[0][i] * 255; noiseD[i * 4 + 1] = a[1][i] * 255; noiseD[i * 4 + 2] = a[2][i] * 255; noiseD[i * 4 + 3] = 255; } }
    noiseT = tex(256, 256, noiseD, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); buf = {}; skyB = null; return ok = true;
  };

  /* ───────── utilidades de cámara ───────── */
  const rot = (y, p) => { const a = Math.cos(y), b = Math.sin(y), c = Math.cos(p), d = Math.sin(p); return [a, b * d, -b * c, 0, c, d, b, -a * d, a * c]; };
  const mul = (m, x, y, z) => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
  const project = (m, dist, x, y, z, W, H) => { const q = mul(m, x, y, z), w = dist - q[2]; return w < .004 ? null : [(q[0] * F / (W / H) / w * .5 + .5) * W, (.5 - q[1] * F / w * .5) * H, w]; };
  const use = k => { const p = P[k]; gl.useProgram(p.p); return p; };
  const bind = (p, tx) => { let i = 0; for (const [n, t] of [['uN', noiseT], ...(tx || [])]) if (p.u[n] !== undefined) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(p.u[n], i++); } };
  const rect = (p, x = 0, y = 0, w = 1, h = 1) => { gl.uniform4f(p.u.uB, x, y, w, h); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(p.a.a); gl.vertexAttribPointer(p.a.a, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  const add = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); }, over = () => { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); };
  let buf = {}, skyB = null;
  const attribs = (p, b, spec, stride) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); for (const [n, s, o] of spec) if (p.a[n] !== undefined) { gl.enableVertexAttribArray(p.a[n]); gl.vertexAttribPointer(p.a[n], s, gl.FLOAT, false, stride * 4, o * 4); } };
  const off = () => { for (let i = 0; i < 6; i++) gl.disableVertexAttribArray(i); };
  const begin = (c = [.024, .018, .035]) => { gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.clearColor(c[0], c[1], c[2], 1); gl.clear(gl.COLOR_BUFFER_BIT); off(); };

  /* ───────── red cósmica ───────── */
  let web = { key: '', n: 0, list: [] };
  const RAD = 7;
  const buildWeb = t => { // se genera alrededor de donde estés: el universo no tiene borde
    const c = t.map(Math.floor), key = c.join(); if (web.key === key && buf.web) return; web = { key, n: 0, list: [], c }; const D = [], o = [0, 0, 0];
    for (let x = -RAD; x <= RAD; x++) for (let y = -RAD; y <= RAD; y++) for (let z = -RAD; z <= RAD; z++) {
      if (x * x + y * y + z * z > RAD * RAD) continue; const X = c[0] + x, Y = c[1] + y, Z = c[2] + z, near = x * x + y * y + z * z < 18;
      for (let n = 0; n < Sim.GPC; n++) { const s = h32(h32(Sim.U.seed, X, Y, Z), n, 11), r = rng(s), qx = X + r(), qy = Y + r(), qz = Z + r(), ty = r(), b = 180 + 700 * r(), sz = .55 + .9 * r(); Sim.displace(qx, qy, qz, o, 0); const C = ty > .62 && ty < .84 ? [1, .78, .56] : r() < .5 ? [.68, .78, 1] : [.95, .84, .8]; D.push(qx - c[0], qy - c[1], qz - c[2], o[0], o[1], o[2], C[0], C[1], C[2], 1 + sz * 2, b); if (near || x * x + y * y + z * z < 30) web.list.push([X + ',' + Y + ',' + Z + ',' + n, qx, qy, qz, o[0], o[1], o[2], b]); }
      const r = rng(h32(Sim.U.seed ^ 5, X, Y, Z)); for (let n = 0; n < (near ? 11 : 6); n++) { const qx = X + r(), qy = Y + r(), qz = Z + r(); Sim.displace(qx, qy, qz, o, 0); D.push(qx - c[0], qy - c[1], qz - c[2], o[0], o[1], o[2], .34, .2, .36, 1, 0); }
    }
    if (!buf.web) buf.web = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf.web); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.DYNAMIC_DRAW); web.n = D.length / 11;
  };
  const growth = a => Math.min(1.12, a === Infinity ? 1.12 : a / Math.pow(1 + 2.17 * a * a * a, .22) * 1.29); // crecimiento de estructuras
  const visS = a => a === Infinity ? 1.6 : Math.min(1.6, Math.pow(a, .4));
  const drawWeb = (cam, a, k, al) => { buildWeb(cam.t); const p = use('web'), m = rot(cam.y, cam.p); add(); gl.uniformMatrix3fv(p.u.uR, false, m); gl.uniform3f(p.u.uT, cam.t[0] - web.c[0], cam.t[1] - web.c[1], cam.t[2] - web.c[2]); gl.uniform4f(p.u.uV, cam.d, F, cv.width / cv.height, al); gl.uniform1f(p.u.uG, growth(a)); gl.uniform1f(p.u.uS, visS(a)); gl.uniform1f(p.u.uK, k); gl.uniform1f(p.u.uPx, cv.height * .9); attribs(p, buf.web, [['q', 3, 0], ['d', 3, 3], ['c', 4, 6], ['b', 1, 10]], 11); gl.drawArrays(gl.POINTS, 0, web.n); off(); };
  const webPos = (g, G) => [g[1] + G * g[4], g[2] + G * g[5], g[3] + G * g[6]];

  /* ───────── galaxia ───────── */
  let gal = { id: '', n: 0 };
  const buildGal = g => {
    if (gal.id === g.id && buf.gal) return; const D = new Float32Array(g.N * 7), o = {}; for (let i = 0; i < g.N; i++) { Sim.starRec(g, i, o); D.set([o.x, o.y, o.z, o.m, o.birth, o.life, o.per], i * 7); }
    buf.gal = buf.gal || gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf.gal); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW);
    const C = [], r = rng(h32(g.seed, 88)), R = g.size; for (let i = 0; i < (g.type === 1 ? 16 : 105); i++) { let x, z, y = R * .012 * Sim.gauss(r), c; if (g.type === 0 && i > 14) { const rr = R * (.16 + .85 * Math.pow(r(), .8)), th = (r() * g.arms | 0) / g.arms * 6.28318 + Math.log(rr / (R * .12)) / g.pitch * .62 + .13 * Sim.gauss(r); x = rr * Math.cos(th); z = rr * Math.sin(th); c = r() < .28 ? [.15, .04, .07] : [.055, .062, .115]; C.push(x, y, z, ...c, .12 + .2 * r()); } else { const rr = R * .3 * r() * r(), f = 6.28 * r(); C.push(rr * Math.cos(f), y, rr * Math.sin(f), .12, .082, .05, .2 + .35 * r()); } }
    buf.gas = buf.gas || gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf.gas); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(C), gl.DYNAMIC_DRAW); gal = { id: g.id, n: g.N, d: D, gas: C.length / 7 };
  };
  const drawGal = (g, cam, k, fl, ang, al) => {
    buildGal(g); const m = rot(cam.y, cam.p), asp = cv.width / cv.height; add(); let p = use('dot'); gl.uniformMatrix3fv(p.u.uR, false, m); gl.uniform3fv(p.u.uT, cam.t); gl.uniform4f(p.u.uV, cam.d, F, asp, al * clamp(cam.d / g.size / 2.2, .12, 1) * smooth(g.birth - 60, g.birth + 500, k) * clamp(1.6 - k / 6e4, .1, 1)); gl.uniform1f(p.u.uPx, cv.height * .9); gl.uniform1f(p.u.uA, ang); attribs(p, buf.gas, [['p', 3, 0], ['c', 4, 3]], 7); gl.drawArrays(gl.POINTS, 0, gal.gas); off();
    p = use('gal'); gl.uniformMatrix3fv(p.u.uR, false, m); gl.uniform3fv(p.u.uT, cam.t); gl.uniform4f(p.u.uV, cam.d, F, asp, al); gl.uniform1f(p.u.uK, k); gl.uniform1f(p.u.uFl, fl); gl.uniform1f(p.u.uPx, cv.height / 420); gl.uniform1f(p.u.uA, ang); attribs(p, buf.gal, [['p', 3, 0], ['s', 4, 3]], 7); gl.drawArrays(gl.POINTS, 0, gal.n); off();
  };

  /* ───────── fondo de estrellas ───────── */
  const sky = (y, p0, al, k) => { if (al <= 0) return; if (!skyB) { const r = rng(4242), D = []; for (let i = 0; i < 620; i++) { const z = 2 * r() - 1, f = 6.283 * r(), s = Math.sqrt(1 - z * z), b = .12 + .75 * Math.pow(r(), 5), c = black(3000 + 9000 * r() * r()); D.push(s * Math.cos(f), z * (r() < .5 ? .25 : 1), s * Math.sin(f), c[0] * b, c[1] * b, c[2] * b, .0022 + .003 * r()); } skyB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, skyB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.STATIC_DRAW); } add(); const p = use('dot'); gl.uniformMatrix3fv(p.u.uR, false, rot(y, p0)); gl.uniform3f(p.u.uT, 0, 0, 0); gl.uniform4f(p.u.uV, .001, F * .7, cv.width / cv.height, al * clamp(1.4 - k / 5e4, .05, 1)); gl.uniform1f(p.u.uPx, cv.height * .9); gl.uniform1f(p.u.uA, 0); attribs(p, skyB, [['p', 3, 0], ['c', 4, 3]], 7); gl.drawArrays(gl.POINTS, 0, 620); off(); };

  const plasma = (T, al, t, zz) => { if (al <= 0) return; gl.disable(gl.BLEND); const p = use('bg'), h = clamp((Math.log10(T) - 5) / 6), b0 = black(T * 1.05), hot = [.98, .62, .86], c = [0, 1, 2].map(i => lerp(b0[i], hot[i], h)); bind(p); gl.uniform3fv(p.u.uC, c); gl.uniform4f(p.u.uP, cv.width / cv.height, zz, t, al); rect(p); off(); };
  const starQ = (x, y, r, T, t, al, spots = 1) => { const p = use('star'), W = cv.width, H = cv.height; add(); bind(p); gl.uniform3fv(p.u.uC, black(T)); gl.uniform4f(p.u.uP, t * .12, spots, 0, al); rect(p, x / W * 2 - 1, 1 - y / H * 2, r * 12 / W, r * 12 / H); off(); };
  const holeQ = (cam, disc, t, al) => { const p = use('hole'); gl.disable(gl.BLEND); bind(p); gl.uniformMatrix3fv(p.u.uR, false, rot(cam.y, cam.p)); gl.uniform4f(p.u.uP, cam.d, cv.width / cv.height, t, al); gl.uniform2f(p.u.uQ, disc, 0); rect(p); off(); };

  /* aspecto de un planeta a partir de su estado físico */
  const look = (Pl, M) => {
    const p = Pl.p, r = rng(h32(p.seed, 61)), a = r(), b = r(), c = r(); if (p.kind !== 'roca') { const h = p.kind === 'gas' ? .04 + .1 * a : .5 + .14 * a, s = p.kind === 'gas' ? .25 + .35 * b : .35 + .25 * b; return { gas: 1, la: hsl(h, s, .42 + .12 * c), se: hsl((h + .03) % 1, s * .8, .68), ve: hsl((h + .97) % 1, s, .82), A: [0, 0, 0], B: hsl(h, .5, .7), dens: .75, bands: 7 + 11 * c, turb: p.kind === 'gas' ? 1 : .25 }; }
    const ox = clamp(Pl.O * 6 + (Pl.fl.run ? .6 : 0)), la = hsl(.055 + .05 * a, .16 + .28 * b + .2 * ox, .32 + .12 * c), A = hsl(.06 + .06 * b, .1 + .1 * a, .3 + .16 * a), se = Pl.O > .01 ? hsl(.555 + .05 * a, .62, .26) : hsl(.47 + .09 * a, .42, .25), pig = Pl.pig ?? .5, ph = Pl.phB || 0;
    const lp = Pl.sp.reduce((s, q) => s + (q.g[1] > .5 && q.g[3] > .5 && q.st === 2 ? q.B : 0), 0), cool = starTint(p.star), hv = clamp(.3 - .06 * (1 - cool) + (pig - .5) * .2, .05, .95);
    const ve = hsl(hv, .5 - .12 * (1 - cool), lerp(.15, .3, cool)); const vap = Pl.vap * Math.min(1, Pl.W * 2), thick = clamp(Math.log10(Pl.press + 1e-4) / 2 + .55), hot = clamp((Pl.T - 420) / 200) * clamp(Pl.C / 5);
    const lv = 1 - .82 * clamp(Pl.magma * 2.2);
    const Bc = Pl.magma > .3 ? [.95, .5, .3] : Pl.O > .02 ? [.42, .66, 1] : Pl.fl.run || hot > .3 ? [.95, .78, .5] : Pl.C > .3 ? [.86, .68, .56] : [.62, .72, .86];
    return { gas: 0, hv, la, se, ve, A, B: Bc, dens: thick * clamp(Pl.press * 6) * (.35 + .65 * lv), sea: Pl.sea * (1 - Pl.vap), ice: Pl.ice, wet: Math.min(1, Pl.W * 8), lava: Pl.magma > .01 ? clamp(Pl.magma * 1.15) : clamp((Pl.v - 2.4) * .035), veg: clamp(lp * .75), algae: clamp(ph * .4), cloud: Math.max(clamp(Pl.liq * .72 * clamp(Pl.press * 2)), vap * 1.6, hot * 1.5) * lv, haze: Math.max(hot, vap * .6) };
  };
  const starTint = s => clamp((s.T - 3200) / 2600);
  const upMap = M => { if (M.dirty || !M.tex) { if (!M.tex || !gl.isTexture(M.tex)) M.tex = tex(HW, HH, M.d); else { gl.bindTexture(gl.TEXTURE_2D, M.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, HW, HH, gl.RGBA, gl.UNSIGNED_BYTE, M.d); } M.dirty = false; } };
  const starLight = s => { const c = black(clamp(s.T || 3000, 2400, 12000)); return [lerp(1, c[0], .45), lerp(1, c[1], .45), lerp(1, c[2], .45)]; };
  const globe = (Pl, M, x, y, R, m, sun, t, al, hit, city, st, pv) => {
    const L = look(Pl, M), p = use(pv ? 'world' : 'globe'), W = cv.width, H = cv.height; upMap(M); over(); bind(p, [['uH', M.tex]]); gl.uniformMatrix3fv(p.u.uR, false, m); gl.uniform3fv(p.u.uSun, sun); gl.uniform3fv(p.u.uA, L.A); gl.uniform3fv(p.u.uB1, L.B); gl.uniform3fv(p.u.uLa, L.la); gl.uniform3fv(p.u.uSe, L.se); gl.uniform3fv(p.u.uVe, L.ve); const sl = st.L > 0 && !Pl.rogue ? starLight(st) : [.05, .06, .09]; gl.uniform3fv(p.u.uSt, sl);
    const sea = L.gas ? 0 : L.wet < .05 ? -.05 : seaLevel(M, L.sea); gl.uniform4f(p.u.uP, sea, L.ice || 0, L.lava || 0, 2.2); gl.uniform4f(p.u.uQ, L.veg || 0, L.algae || 0, L.cloud || 0, L.wet || 0); gl.uniform4f(p.u.uW, L.dens, 0, t, city); gl.uniform4fv(p.u.uHit, hit || [0, 0, 0, 0]); gl.uniform4f(p.u.uZ, al, L.gas, L.gas ? L.turb : L.haze, L.bands || 0); if (pv) { gl.uniform4f(p.u.uCe, pv.c[0], pv.c[1], pv.c[2], R); gl.uniform4f(p.u.uPj, pv.fx, pv.fy, pv.sh, 0); rect(p, ...pv.b); } else rect(p, x / W * 2 - 1, 1 - y / H * 2, R * 2.8 / W, R * 2.8 / H); off(); return { L, sea };
  };

  /* ───────── parcela de suelo ───────── */
  const TN = 128;
  const newTile = (Pl, lon, la) => { const s = h32(Pl.p.seed, Math.round(lon * 60), Math.round(la * 60)), a = tileNoise(TN, s, 3, 5), b = tileNoise(TN, s + 1, 4, 3), D = new Uint8Array(TN * TN * 4); for (let i = 0; i < TN * TN; i++) { D[i * 4] = a[i] * 255; D[i * 4 + 1] = b[i] * 255; D[i * 4 + 3] = 255; } return { h: a, b, D, tex: null, off: 0 }; };
  const ground = (Pl, T, cam, asp, micro, day, t, al, st) => {
    const L = look(Pl), p = use('ground'); if (!T.tex || !gl.isTexture(T.tex)) T.tex = tex(TN, TN, T.D); gl.disable(gl.BLEND); bind(p, [['uH', T.tex]]); gl.uniform4f(p.u.uC, cam.x, cam.y, cam.h * asp, cam.h); gl.uniform4f(p.u.uP, T.off, L.wet > .02 ? T.ice : 0, L.lava > .06 ? L.lava : 0, Pl.liq > .02 || (Pl.ice > .6 && L.wet > .02) ? 1 : 0); gl.uniform4f(p.u.uQ, L.veg, L.algae, L.cloud, 0); gl.uniform4f(p.u.uW, micro, day, t, al);
    gl.uniform3fv(p.u.uLa, L.la); gl.uniform3fv(p.u.uA, L.A); gl.uniform3fv(p.u.uSe, L.se); gl.uniform3fv(p.u.uVe, L.ve); gl.uniform3fv(p.u.uSt, st.L > 0 && !Pl.rogue ? starLight(st) : [.12, .13, .18]); rect(p); off(); return L;
  };
  const lost = () => { buf = {}; skyB = null; web.key = ''; gal.id = ''; };
  return { F, gl: () => gl, canvas: () => cv, noise: () => noiseT, noiseD: () => noiseD, mk, init, begin, rot, mul, project, plasma, drawWeb, webPos, growth, visS, web: () => web, drawGal, gal: () => gal, sky, starQ, holeQ, globe, look, black, hsl, css, newMap, mapRows, seaLevel, mapAt, newTile, ground, TN, lost, height };
})();
