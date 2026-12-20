// Living pictures for Rogue Planeswalker: the painting itself moves a little (drifting clouds and smoke, embers, light, water),
// on full-art cards, on the main menu and at the merchant. Drawn with one shared WebGL canvas and copied into the page.
// The still picture always stays underneath, so without WebGL, with reduced motion or when switched off, nothing is missing.
(function () {
  const HEAD = `precision highp float; varying vec2 v; uniform sampler2D tex; uniform vec4 crop; uniform float t; uniform vec2 res; uniform vec4 eye; uniform vec3 wub; uniform vec2 rg;
  float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.5; } return s; }
  float lum(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
  float sat(vec3 c){ return max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)); }
  vec3 px(vec2 p){ return texture2D(tex,clamp(p,.002,.998)).rgb; }
  float box(vec2 p,vec2 a,vec2 b,float e){ vec2 l=smoothstep(a-e,a+e,p),r=1.-smoothstep(b-e,b+e,p); return l.x*l.y*r.x*r.y; }
  // the painting streams along dir and never jumps: two copies fade into each other
  vec3 flow(vec2 p,vec2 dir,float sp){ float a=fract(t*sp),b=fract(t*sp+.5); return mix(px(p-dir*(a-.5)),px(p-dir*(b-.5)),abs(1.-2.*a)); }
  // small glowing dots that rise (up > 0) or fall
  float sparks(vec2 p,float scale,float up,float seed){ float s=0.; for(int k=0;k<3;k++){ float fk=float(k); vec2 q=p*scale*(1.+fk*.6); q.y+=t*up*(1.+fk*.35); q.x+=sin(q.y*1.3+fk*2.+seed)*.35; vec2 i=floor(q),f=fract(q)-.5; float r=h(i+seed+fk*17.); vec2 o=vec2(h(i+3.7+seed)-.5,h(i+9.1+seed)-.5)*.7; s+=step(.72,r)*smoothstep(.11*r,0.,length(f-o))*(.55+.45*sin(t*(2.+4.*r)+r*40.)); } return s; }
  `;
  const CARD = HEAD + `void main(){
    float W=wub.x,U=wub.y,B=wub.z,R=rg.x,G=rg.y,A=1.-min(1.,W+U+B+R+G); vec2 q=v; float asp=res.y/res.x; vec2 sq=vec2(v.x,v.y*asp);
    // the middle of the picture sways a little more than its edges, so it seems to stand in front
    float d=smoothstep(.62,.08,length((v-vec2(.5,.42))*vec2(1.,.8)));
    q+=vec2(sin(t*.55),cos(t*.43)*.6)*.011*(d-.35); q=(q-.5)*(1.-.018*d*(.5+.5*sin(t*.8)))+.5;
    float edge=smoothstep(.12,.5,length(v-vec2(.5,.42)));
    vec2 w=vec2(fbm(sq*4.+vec2(0.,t*.35))-.5,fbm(sq*4.+vec2(5.,t*.3))-.5);
    q+=w*(.010+.012*R+.008*B)*edge;
    q+=vec2(sin(v.y*34.+t*2.1),sin(v.x*26.+t*1.7))*.0028*U*(.3+edge);
    q+=vec2(sin(t*1.3+v.y*9.+v.x*5.),0.)*.004*G*edge;
    vec3 c=px(crop.xy+q*crop.zw); float L=lum(c),S=sat(c);
    // light in the painting breathes
    c+=c*smoothstep(.45,.95,L+.35*S)*(.10+.22*sin(t*1.6+fbm(sq*3.)*9.));
    float em=sparks(sq,5.,1.1,2.); c+=vec3(1.,.48,.14)*em*R*1.2; c+=vec3(1.,.35,.06)*R*.22*smoothstep(.55,1.05,v.y+.22*fbm(sq*5.+vec2(0.,t*1.1)))*(.8+.2*sin(t*7.+sin(t*3.)*2.));
    float ca=abs(sin(sq.x*11.+fbm(sq*4.+t*.3)*7.+t*.5)*sin(sq.y*9.-fbm(sq*4.-t*.26)*7.)); c+=vec3(.35,.75,1.)*U*.26*pow(1.-ca,7.); c+=vec3(.6,.85,1.)*U*sparks(sq,6.,.5,9.)*.6;
    float sm=smoothstep(.38,.78,fbm(sq*vec2(2.6,3.2)+vec2(t*.10,t*.22))+.28*(v.y-.5)); c=mix(c,vec3(.10,.05,.16)+vec3(.20,.10,.30)*fbm(sq*6.-t*.2),sm*B*.55); c+=vec3(.6,.35,1.)*B*sparks(sq,5.5,.45,5.)*.75;
    c+=vec3(.75,1.,.45)*G*sparks(sq,5.,.28,13.)*.95; c+=vec3(.5,.8,.25)*G*.10*smoothstep(.5,.9,fbm(sq*2.2+vec2(t*.12,-t*.05)));
    float a=atan(v.x-.25,v.y+.35); float ray=smoothstep(.45,.9,n(vec2(a*13.,t*.22))*.7+n(vec2(a*29.,-t*.17))*.4); c+=vec3(1.,.93,.7)*W*ray*.26*(1.-v.y); c+=vec3(1.,.95,.75)*W*sparks(sq,5.5,-.22,21.)*.85;
    float sh=smoothstep(.10,0.,abs(fract((v.x+v.y*.6)*.45-t*.13)-.5)*.6); c+=vec3(1.,.95,.85)*A*sh*.17;
    gl_FragColor=vec4(c,1.); }`;
  // the garden: clouds drift, leaves stir, the crowd shuffles, and somebody is watching you
  const GARDEN = HEAD + `void main(){
    vec2 p=crop.xy+v*crop.zw, m=p*vec2(970.,1282.), q=p; vec3 c0=px(p); float L=lum(c0);
    float torso=smoothstep(300.,60.,length((m-vec2(350.,960.))*vec2(1.,.8))); float br=sin(t*1.25);
    q.y+=torso*br*.0022; q.x+=torso*(p.x-.36)*br*.012;
    float green=smoothstep(.02,.12,c0.g-max(c0.r*.94,c0.b)), red=smoothstep(.1,.3,c0.r-c0.g)*box(p,vec2(.6,.6),vec2(1.,.8),.03);
    float leaf=max(green*(1.-smoothstep(.44,.5,p.y))*smoothstep(.33,.38,p.x),red);
    q+=leaf*vec2(sin(t*1.5+m.x*.05+m.y*.03),cos(t*1.2+m.x*.04))*.0022;
    float crowd=box(p,vec2(.40,.455),vec2(.70,.525),.012); q.y+=crowd*.0020*sin(t*2.3+floor(m.x/17.)*2.4);
    float cape=box(p,vec2(.67,.13),vec2(.82,.27),.03); q+=cape*vec2(sin(t*1.1+p.y*18.),cos(t*.9+p.x*14.))*.0035;
    // the eye: the iris follows you; now and then it blinks
    vec2 e=m-vec2(365.,768.); float top=sqrt(max(0.,1.-pow(e.x/115.,2.)))*130.+e.x*-.02; float hgt=-e.y/max(top,1.);
    vec2 io=eye.xy*vec2(20.,10.); vec2 c1=vec2(313.,692.)+io; float ir=smoothstep(86.,44.,length((m-c1)*vec2(1.,.95)));
    float in1=step(0.,hgt)*smoothstep(1.02,.92,hgt)*step(abs(e.x),114.); q-=ir*in1*io/vec2(970.,1282.);
    vec3 c=px(q);
    float sky=box(p,vec2(.40,-.1),vec2(.78,.20),.035)*smoothstep(.62,.82,L); c=mix(c,flow(p+vec2(fbm(p*9.)*.01,0.),vec2(.05,.004),.07),sky);
    float lid=1.-eye.z*1.04; float shut=in1*smoothstep(lid-.02,lid+.02,hgt)*step(.01,eye.z);
    if(shut>0.){ vec3 sk=px(vec2((330.+e.x*.75)/970.,(905.+e.y*.35)/1282.)); sk*=.78+.4*hgt; sk*=1.-.55*smoothstep(.10,0.,abs(hgt-lid-.02)); c=mix(c,sk,shut); }
    c+=vec3(1.)*in1*(1.-shut)*.05*sin(t*1.7+m.x*.03);
    float a=atan(p.x-.53,p.y+.16); float ray=smoothstep(.45,.95,n(vec2(a*12.,t*.12))*.75+n(vec2(a*27.,-t*.1))*.4); c+=vec3(1.,.95,.72)*ray*.17*smoothstep(.75,.1,p.y)*(.4+.6*L);
    vec2 sq=p*vec2(.757,1.); c+=vec3(1.,.96,.72)*sparks(sq,9.,-.16,3.)*.6; c+=vec3(1.,.72,.82)*sparks(sq+vec2(t*.012,0.),6.,-.42,31.)*.45;
    gl_FragColor=vec4(c,1.); }`;
  // the workshop: the glass tanks churn, the lamp flickers, runes on the floor wake up and the coat moves
  const MERCHANT = HEAD + `void main(){
    vec2 p=crop.xy+v*crop.zw, m=p*vec2(816.,1300.), q=p; vec3 c0=px(p);
    float coat=smoothstep(.42,.86,p.y)*(1.-smoothstep(.90,.955,p.y))*smoothstep(.20,.27,p.x)*(1.-smoothstep(.93,.97,p.x)); q.x+=coat*(sin(t*.9+p.y*5.)*.0034+sin(t*1.7+p.y*11.)*.0012);
    float scarf=box(p,vec2(.42,.14),vec2(.59,.27),.03); q+=scarf*vec2(sin(t*1.4+p.y*40.),cos(t*1.1+p.x*30.))*.0019;
    float hang=box(p,vec2(.60,.22),vec2(.91,.58),.02); q.x+=hang*.0016*sin(t*1.5+floor(p.x*9.)*1.9+p.y*7.);
    vec3 c=px(q);
    float tk=max(max(box(p,vec2(-.1,.16),vec2(.083,.335),.012),box(p,vec2(-.1,.415),vec2(.07,.535),.012)),max(box(p,vec2(.928,.255),vec2(1.1,.39),.012),box(p,vec2(.94,.455),vec2(1.1,.56),.012)));
    tk=max(tk,box(p,vec2(.135,.43),vec2(.17,.52),.008)*.7);
    vec2 wv=vec2(fbm(p*14.+t*.16)-.5,fbm(p*14.+9.-t*.2)-.5); vec3 fl=flow(p+wv*.022,vec2(.012,-.05),.11); c=mix(c,fl*(1.05+.5*fbm(p*18.-vec2(0.,t*.35))),tk*.9);
    float fk=.75+.16*sin(t*9.+sin(t*5.3)*2.)+.12*n(vec2(t*6.,1.)); float ld=length((m-vec2(660.,162.))*vec2(1.,.85)); c+=vec3(1.,.62,.24)*fk*(.50*smoothstep(95.,0.,ld)+.16*smoothstep(420.,0.,ld)*c0);
    float l2=length(m-vec2(95.,708.)),l3=length(m-vec2(160.,736.)); c+=vec3(1.,.66,.28)*(.75+.25*sin(t*3.1))*.34*(smoothstep(60.,0.,l2)+smoothstep(55.,0.,l3));
    float top=smoothstep(.10,0.,p.y)*box(p,vec2(.4,-.1),vec2(.75,.2),.08); c+=vec3(.25,.65,1.)*top*(.16+.12*sin(t*1.1));
    float blue=smoothstep(.10,.28,c0.b-c0.r)*smoothstep(.74,.78,p.y); float ring=.5+.5*sin(t*1.6-atan(p.x-.48,p.y-.86)*2.); c+=vec3(.25,.65,1.)*blue*ring*1.15;
    vec2 sq=p*vec2(.628,1.); c+=vec3(1.,.82,.5)*sparks(sq,8.,.12,4.)*.5; c+=vec3(.5,.8,1.)*sparks(sq,10.,.2,17.)*.35*smoothstep(.5,.8,p.y);
    gl_FragColor=vec4(c,1.); }`;
  const SRC = { card: CARD, garden: GARDEN, merchant: MERCHANT };

  const store = UI.store, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let gl = null, cv = null, dead = false, progs = {}, texs = new Map(), items = [], running = false, last = 0, turn = 0, slow = 0, quality = 1;
  const on = () => { const s = store.get('rogue.living', null); return s == null ? !calm() : s; };
  function start() {
    if (gl || dead) return !!gl;
    cv = document.createElement('canvas'); gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
    if (!gl) { dead = true; return false; }
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; dead = true; items.forEach(x => x.cv.remove()); items = []; });
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return true;
  }
  function program(kind) {
    if (progs[kind] !== undefined) return progs[kind];
    const p = gl.createProgram(), mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('living', kind, gl.getShaderInfoLog(s)); gl.attachShader(p, s); };
    mk(gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main(){ v=vec2(a.x*.5+.5,.5-a.y*.5); gl_Position=vec4(a,0.,1.); }'); mk(gl.FRAGMENT_SHADER, SRC[kind]);
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return progs[kind] = null;
    const u = {}; ['tex', 'crop', 't', 'res', 'eye', 'wub', 'rg'].forEach(k => u[k] = gl.getUniformLocation(p, k));
    return progs[kind] = { p, u };
  }
  // paintings are kept for a while, because the table redraws its cards often
  function texture(url) {
    let x = texs.get(url); if (x) { texs.delete(url); texs.set(url, x); return x; }
    x = { ok: false }; texs.set(url, x);
    const im = new Image(); if (!/^data:/.test(url)) im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (!gl) return;
      try {
        x.id = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x.id); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
        for (const [k, w] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
        x.w = im.width; x.h = im.height; x.ok = true; kick();
      } catch (e) { x.bad = true; }
    };
    im.onerror = () => { x.bad = true; }; im.src = url;
    if (texs.size > 26) for (const [k, o] of texs) if (!items.some(i => i.url === k)) { if (o.id) gl.deleteTexture(o.id); texs.delete(k); break; }
    return x;
  }
  const seen = window.IntersectionObserver ? new IntersectionObserver(es => es.forEach(e => { if (e.target._live) e.target._live.off = !e.isIntersecting; })) : null;
  // size: 'cover' or '118% auto' (width); pos: percentages, as in CSS
  function add(host, kind, url, o = {}) {
    if (!on() || !url || !start() || !program(kind)) return;
    const c = document.createElement('canvas'); c.className = 'living'; c.setAttribute('aria-hidden', 'true'); c.style.opacity = 0; host.prepend(c);
    const it = { host, kind, url, cv: c, c2: c.getContext('2d'), tex: texture(url), born: performance.now(), seed: o.seed || 0, px: o.x == null ? .5 : o.x, py: o.y == null ? .5 : o.y, colors: o.colors || '', css: o.css, off: false, eye: [0, 0, 0] };
    c._live = it; if (seen) seen.observe(c);
    items.push(it); kick(); return it;
  }
  function crop(it, w, h) {
    let bw, bh; const iw = it.tex.w, ih = it.tex.h;
    if (it.css) { const s = getComputedStyle(it.host), z = s.backgroundSize, m = z.match(/^([\d.]+)%/), ps = s.backgroundPosition.split(' ').map(parseFloat); it.px = ps[0] / 100; it.py = (ps[1] == null ? 50 : ps[1]) / 100; if (/^100% 100%/.test(z)) return [0, 0, 1, 1]; if (m) { bw = w * m[1] / 100; bh = bw * ih / iw; } it.css = false; it.mode = m && +m[1]; }
    else if (it.mode) { bw = w * it.mode / 100; bh = bw * ih / iw; }
    if (!bw) { const k = Math.max(w / iw, h / ih); bw = iw * k; bh = ih * k; }
    return [(bw - w) * it.px / bw, (bh - h) * it.py / bh, w / bw, h / bh];
  }
  let mouse = null, moved = 0, blinkAt = 4; addEventListener('pointermove', e => { mouse = [e.clientX, e.clientY]; moved = performance.now(); }, { passive: true });
  function look(it, now, T) { // where the eye looks: at your pointer, or around when nothing moves
    let x, y; if (mouse && now - moved < 6000) { const r = it.cv.getBoundingClientRect(); x = (mouse[0] - r.left - r.width * .4) / (innerWidth * .5); y = (mouse[1] - r.top - r.height * .55) / (innerHeight * .5); } else { const k = Math.floor(T / 2.6); x = Math.sin(k * 12.9) * .9; y = Math.cos(k * 7.3) * .5; }
    const cl = v => Math.max(-1, Math.min(1, v)); x = cl(x); if (x < 0) x *= .75; it.eye[0] += (x - it.eye[0]) * .14; it.eye[1] += (cl(y) - it.eye[1]) * .14;
    if (T > blinkAt + .34) blinkAt = T + 2.6 + Math.random() * 4.5; const b = (T - blinkAt) / .34; it.eye[2] = b > 0 && b < 1 ? Math.min(1, Math.sin(b * Math.PI) * 1.35) : 0;
  }
  function draw(it, now) {
    const w = it.host.clientWidth, h = it.host.clientHeight; if (!w || !h || !it.tex.ok) return;
    const k = Math.min(Math.min(devicePixelRatio || 1, it.kind === 'card' ? 2 : 1.25) * quality, (it.kind === 'card' ? 420 : 1000) / w), W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
    if (it.W !== W || it.H !== H) { it.W = it.cv.width = W; it.H = it.cv.height = H; it.crop = crop(it, w, h); if (it.host.classList.contains('rg-ts-man')) it.css = true; }
    if (cv.width < W || cv.height < H) { cv.width = Math.max(cv.width, W); cv.height = Math.max(cv.height, H); }
    const { p, u } = program(it.kind), T = now / 1000, cs = it.colors, f = c => cs.includes(c) ? 1 / Math.sqrt(cs.length) : 0;
    if (it.kind === 'garden') look(it, now, T);
    gl.viewport(0, cv.height - H, W, H); gl.useProgram(p); gl.bindTexture(gl.TEXTURE_2D, it.tex.id);
    gl.uniform1i(u.tex, 0); gl.uniform4f(u.crop, ...it.crop); gl.uniform1f(u.t, (T + it.seed) % 900); gl.uniform2f(u.res, W, H); if (u.eye) gl.uniform4f(u.eye, ...it.eye, 0); if (u.wub) gl.uniform3f(u.wub, f('W'), f('U'), f('B')); if (u.rg) gl.uniform2f(u.rg, f('R'), f('G'));
    gl.drawArrays(gl.TRIANGLES, 0, 3); it.c2.drawImage(cv, 0, 0, W, H, 0, 0, W, H);
    if (!it.shown) { it.shown = true; it.cv.style.opacity = 1; }
  }
  function frame(now) {
    if (!gl || !on()) { running = false; return; }
    items = items.filter(x => { const ok = x.host.isConnected || (!x.seen && now - x.born < 8000); if (x.host.isConnected) x.seen = true; if ((!ok || x.tex.bad) && seen) seen.unobserve(x.cv); return ok && !x.tex.bad; });
    if (!items.length) { running = false; return; }
    requestAnimationFrame(frame);
    const gap = now - last; if (gap < 31) return; last = now;
    // a device that cannot keep up gets a coarser picture, and then none
    if (gap < 400) { slow = slow * .95 + (gap > 70 ? .05 : 0); if (slow > .7) { slow = 0; if (quality > .5) { quality *= .7; } else { api.off = true; items.forEach(x => x.cv.remove()); items = []; return; } } }
    const vis = items.filter(x => !x.off && x.tex.ok && x.host.isConnected), big = vis.filter(x => x.kind !== 'card'), small = vis.filter(x => x.kind === 'card');
    big.forEach(x => draw(x, now)); const N = 8; for (let i = 0; i < Math.min(N, small.length); i++) draw(small[(turn + i) % small.length], now); turn = small.length > N ? (turn + N) % small.length : 0;
  }
  function kick() { if (!running && gl) { running = true; requestAnimationFrame(frame); } }
  const api = {
    add: (...a) => api.off ? null : add(...a), get on() { return on(); },
    set(v) { store.set('rogue.living', !!v); api.off = false; quality = 1; slow = 0; if (!v) { items.forEach(x => x.cv.remove()); items = []; } },
    card(host, d) { const r = d.raw || {}; if (r.art) api.add(host, 'card', r.art, { y: .2, colors: [...(d.colors || [])].join(''), seed: d.name.length * 7.3 }); },
    get state() { return { on: on(), gl: !!gl, dead, items: items.length, shown: items.filter(x => x.shown).length, quality, off: !!api.off, bad: [...texs.values()].filter(x => x.bad).length }; }
  };
  window.RogueLiving = api;
})();
