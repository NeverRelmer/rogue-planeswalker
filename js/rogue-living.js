// Living pictures for Rogue Planeswalker: a very slow camera drift with soft light, embers, mist and dust in front of it,
// on full-art cards, on the main menu and at the merchant. The painting itself is never bent, so faces and figures keep their shape. Drawn with one shared WebGL canvas and copied into the page.
// The still picture always stays underneath, so without WebGL, with reduced motion or when switched off, nothing is missing.
(function () {
  const HEAD = `precision highp float; varying vec2 v; uniform sampler2D tex; uniform vec4 crop; uniform float t; uniform vec2 res; uniform vec3 wub; uniform vec2 rg;
  float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.03+7.1; a*=.5; } return s; }
  float lum(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
  float sat(vec3 c){ return max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)); }
  vec3 px(vec2 p){ return texture2D(tex,clamp(p,.002,.998),-.6).rgb; }
  float box(vec2 p,vec2 a,vec2 b,float e){ vec2 l=smoothstep(a-e,a+e,p),r=1.-smoothstep(b-e,b+e,p); return l.x*l.y*r.x*r.y; }
  // the whole picture, seen by a camera that drifts very slowly (z is how much of the edge it may use)
  vec2 cam(float z){ return (v-.5)*(1.-z)+.5+vec2(sin(t*.16057),cos(t*.11868))*z*.42; }
  // small glowing dots that rise (up > 0) or fall
  float sparks(vec2 p,float scale,float up,float seed){ float s=0.; for(int k=0;k<3;k++){ float fk=float(k); vec2 q=p*scale*(1.+fk*.6); q.y+=t*up*(1.+fk*.35); q.x+=sin(q.y*1.3+fk*2.+seed)*.35; vec2 i=floor(q),f=fract(q)-.5; float r=h(i+seed+fk*17.); vec2 o=vec2(h(i+3.7+seed)-.5,h(i+9.1+seed)-.5)*.7; s+=step(.72,r)*smoothstep(.11*r,0.,length(f-o))*(.7+.3*sin(t*(.8+1.2*r)+r*40.)); } return s; }
  `;
  const CARD = HEAD + `void main(){
    float W=wub.x,U=wub.y,B=wub.z,R=rg.x,G=rg.y,A=1.-min(1.,W+U+B+R+G); vec2 sq=vec2(v.x,v.y*res.y/res.x);
    vec3 c=px(crop.xy+cam(.05)*crop.zw); float L=lum(c);
    c*=1.+smoothstep(.45,.95,L)*(.05+.05*sin(t*.8)); // bright parts glow slowly
    c+=vec3(1.,.50,.16)*R*(sparks(sq,5.5,.55,2.)*.9+.12*smoothstep(.6,1.1,v.y)*(.85+.15*sin(t*1.1)));
    c+=vec3(.55,.8,1.)*U*(sparks(sq,6.,.22,9.)*.45+.14*smoothstep(.45,.85,fbm(sq*vec2(1.6,2.6)+vec2(t*.05,0.)))*smoothstep(.2,.9,v.y));
    c=mix(c,vec3(.10,.06,.16),B*.30*smoothstep(.4,.8,fbm(sq*vec2(1.8,2.6)+vec2(t*.05,t*.03)))*smoothstep(.25,.95,v.y)); c+=vec3(.6,.4,1.)*B*sparks(sq,6.,.22,5.)*.5;
    c+=vec3(.8,1.,.5)*G*sparks(sq,5.5,.16,13.)*.65;
    float a=atan(v.x-.25,v.y+.35); float ray=smoothstep(.45,.95,n(vec2(a*9.,t*.08))*.7+n(vec2(a*19.,-t*.06))*.4); c+=vec3(1.,.93,.72)*W*(ray*.17*(1.-v.y)+sparks(sq,6.,-.12,21.)*.5);
    c+=vec3(1.,.95,.85)*A*.09*smoothstep(.16,0.,abs(fract((v.x+v.y*.6)*.45-t*.06)-.5));
    gl_FragColor=vec4(c,1.); }`;
  // the garden: sunbeams, drifting petals and dust
  const GARDEN = HEAD + `void main(){
    vec2 p=crop.xy+cam(.035)*crop.zw; vec3 c=px(p); float L=lum(c);
    float a=atan(p.x-.53,p.y+.16); float ray=smoothstep(.45,.95,n(vec2(a*9.,t*.06))*.75+n(vec2(a*19.,-t*.05))*.4); c+=vec3(1.,.95,.72)*ray*.16*smoothstep(.75,.1,p.y)*(.4+.6*L);
    vec2 sq=p*vec2(.757,1.); c+=vec3(1.,.96,.72)*sparks(sq,9.,-.09,3.)*.5; c+=vec3(1.,.72,.82)*sparks(sq+vec2(t*.008,0.),6.,-.20,31.)*.4;
    gl_FragColor=vec4(c,1.); }`;
  // the workshop: warm lamplight, glowing tanks and runes, dust in the air
  const MERCHANT = HEAD + `void main(){
    vec2 p=crop.xy+cam(.035)*crop.zw, m=p*vec2(816.,1300.); vec3 c=px(p), c0=c;
    float tk=max(max(box(p,vec2(-.1,.16),vec2(.083,.335),.03),box(p,vec2(-.1,.415),vec2(.07,.535),.03)),max(box(p,vec2(.928,.255),vec2(1.1,.39),.03),box(p,vec2(.94,.455),vec2(1.1,.56),.03))); c+=c0*tk*(.18+.18*sin(t*.7));
    float fk=.85+.08*sin(t*1.3)+.07*sin(t*2.1+1.); float ld=length((m-vec2(660.,162.))*vec2(1.,.85)); c+=vec3(1.,.62,.24)*fk*(.34*smoothstep(110.,0.,ld)+.16*smoothstep(420.,0.,ld)*c0);
    float l2=length(m-vec2(95.,708.)),l3=length(m-vec2(160.,736.)); c+=vec3(1.,.66,.28)*(.85+.15*sin(t*.9))*.22*(smoothstep(60.,0.,l2)+smoothstep(55.,0.,l3));
    float blue=smoothstep(.10,.28,c0.b-c0.r)*smoothstep(.74,.80,p.y); c+=vec3(.25,.65,1.)*blue*(.25+.25*sin(t*.8-atan(p.x-.48,p.y-.86)));
    vec2 sq=p*vec2(.628,1.); c+=vec3(1.,.82,.5)*sparks(sq,8.,.08,4.)*.45; c+=vec3(.5,.8,1.)*sparks(sq,10.,.12,17.)*.3*smoothstep(.5,.8,p.y);
    gl_FragColor=vec4(c,1.); }`;
  const SRC = { card: CARD, garden: GARDEN, merchant: MERCHANT };

  const store = UI.store, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let gl = null, cv = null, dead = false, progs = {}, texs = new Map(), items = [], running = false, last = 0, turn = 0, slow = 0, quality = 1, mips = false;
  const on = () => { const s = store.get('rogue.living', null); return s == null ? !calm() : s; };
  function start() {
    if (gl || dead) return !!gl;
    cv = document.createElement('canvas'); const want = { antialias: false, alpha: false, powerPreference: 'low-power' }; gl = cv.getContext('webgl2', want); mips = !!gl; gl = gl || cv.getContext('webgl', want);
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
    const u = {}; ['tex', 'crop', 't', 'res', 'wub', 'rg'].forEach(k => u[k] = gl.getUniformLocation(p, k));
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
        for (const [k, w] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
        if (mips) gl.generateMipmap(gl.TEXTURE_2D); // keeps small cards from shimmering while they drift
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
    const it = { host, kind, url, cv: c, c2: c.getContext('2d'), tex: texture(url), born: performance.now(), seed: o.seed || 0, px: o.x == null ? .5 : o.x, py: o.y == null ? .5 : o.y, colors: o.colors || '', css: o.css, off: false };
    it.quick = it.tex.ok; // the table was redrawn: carry on at once, without fading in again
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
  function draw(it, now) {
    const w = it.host.clientWidth, h = it.host.clientHeight; if (!w || !h || !it.tex.ok) return;
    const k = Math.min(Math.min(devicePixelRatio || 1, it.kind === 'card' ? 2 : 1.25) * quality, (it.kind === 'card' ? 420 : 1000) / w), W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
    if (it.W !== W || it.H !== H) { it.W = it.cv.width = W; it.H = it.cv.height = H; it.crop = crop(it, w, h); if (it.host.classList.contains('rg-ts-man')) it.css = true; }
    if (cv.width < W || cv.height < H) { cv.width = Math.max(cv.width, W); cv.height = Math.max(cv.height, H); }
    const { p, u } = program(it.kind), T = now / 1000, cs = it.colors, f = c => cs.includes(c) ? 1 / Math.sqrt(cs.length) : 0;
    gl.viewport(0, cv.height - H, W, H); gl.useProgram(p); gl.bindTexture(gl.TEXTURE_2D, it.tex.id);
    gl.uniform1i(u.tex, 0); gl.uniform4f(u.crop, ...it.crop); gl.uniform1f(u.t, (T + it.seed) % 900); gl.uniform2f(u.res, W, H); if (u.wub) gl.uniform3f(u.wub, f('W'), f('U'), f('B')); if (u.rg) gl.uniform2f(u.rg, f('R'), f('G'));
    gl.drawArrays(gl.TRIANGLES, 0, 3); it.c2.drawImage(cv, 0, 0, W, H, 0, 0, W, H);
    if (!it.shown) { it.shown = true; if (!it.quick) it.cv.style.transition = 'opacity .8s'; it.cv.style.opacity = 1; }
  }
  function frame(now) {
    if (!gl || !on()) { running = false; return; }
    items = items.filter(x => { const ok = x.host.isConnected || (!x.seen && now - x.born < 8000); if (x.host.isConnected) x.seen = true; if ((!ok || x.tex.bad) && seen) seen.unobserve(x.cv); return ok && !x.tex.bad; });
    if (!items.length) { running = false; return; }
    requestAnimationFrame(frame);
    items.forEach(x => { if (x.quick && !x.shown && !x.off && x.host.isConnected) draw(x, now); });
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
