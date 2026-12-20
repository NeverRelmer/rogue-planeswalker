// The reward wheel: your cards spin past face down in the middle of the screen, slow down, stop, and the winner turns over.
// spin({ title, cards: [{ front, back, hot, finish, label }] }) resolves when every card has been shown or the player skips.
(function () {
  const { el } = UI, FX = window.RogueFX, $ = UI.$ || ((q, n = document) => n.querySelector(q));
  const N = 13; // card backs on the wheel at once
  let ac = null;
  // a dry wooden tick for each card that passes, and a soft chime for the stop. Silent when the music is off.
  function sound(kind, v = 1) {
    const set = window.RogueMusic && RogueMusic.settings; if (!set || !set.on || document.hidden) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime, vol = Math.min(1, (set.vol == null ? .5 : set.vol)) * v;
      (kind === 'tick' ? [[1250, .035, .16]] : kind === 'win' ? [[523, .5, .16], [784, .6, .14, .08], [1046, .8, .12, .16], [1568, 1, .07, .24]] : [[392, .35, .14], [587, .45, .1, .07]]).forEach(([f, d, g, at = 0]) => {
        const o = ac.createOscillator(), a = ac.createGain(); o.type = kind === 'tick' ? 'triangle' : 'sine'; o.frequency.setValueAtTime(f, t + at); if (kind === 'tick') o.frequency.exponentialRampToValueAtTime(500, t + at + d);
        a.gain.setValueAtTime(0, t + at); a.gain.linearRampToValueAtTime(g * vol, t + at + .004); a.gain.exponentialRampToValueAtTime(.0001, t + at + d); o.connect(a).connect(ac.destination); o.start(t + at); o.stop(t + at + d + .02);
      });
    } catch (e) { }
  }
  const ease = k => { const c = .9, x = k - 1; return 1 + (c + 1) * x * x * x * x * x + c * x * x * x * x; }; // long slow-down with a tiny step back
  function spin({ title, cards }) {
    if (FX.calm() || !cards.length) return Promise.resolve();
    const ov = el('div', 'overlay rg-spin', `<div class="rg-spin-in"><h2>${title}</h2><div class="rg-wheel" role="button" tabindex="0" aria-label="Stop the wheel"><i class="ptr"></i><div class="reel"></div><i class="ptr b"></i></div><div class="cap" aria-live="polite"></div><div class="rg-won">${cards.map(() => '<span></span>').join('')}</div><button class="btn" data-skip>Show all</button></div>`);
    document.body.appendChild(ov);
    const wheel = ov.querySelector('.rg-wheel'), reel = ov.querySelector('.reel'), cap = ov.querySelector('.cap'), slots = [...ov.querySelectorAll('.rg-won span')];
    const backs = Array.from({ length: N }, () => { const b = el('div', 'wc'); reel.appendChild(b); return b; });
    let skip = false, hurry = false, pos = Math.random() * 5; const gone = () => skip || !ov.isConnected;
    ov.querySelector('[data-skip]').onclick = e => { e.stopPropagation(); skip = true; };
    wheel.onclick = () => { hurry = true; }; wheel.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hurry = true; } };
    // card k stands at k - pos steps from the middle; the row bends away from you at both ends
    const lay = speed => { const w = backs[0].offsetWidth || 150; for (let i = 0; i < N; i++) { let d = ((i - pos) % N + N) % N; if (d > N / 2) d -= N; const a = Math.abs(d); backs[i].style.transform = `translate(-50%,-50%) translateX(${(d * w * 1.1 - Math.sign(d) * a * a * w * .035).toFixed(1)}px) translateZ(${(-a * a * 16 - 10).toFixed(1)}px) rotateY(${(-d * 13).toFixed(1)}deg) scale(${(1.1 - Math.min(1, a) * .1).toFixed(3)})`; backs[i].style.zIndex = 50 - Math.round(a * 4); backs[i].style.opacity = a > 5.4 ? 0 : 1; backs[i].style.filter = speed > .25 ? `blur(${Math.min(2.2, speed * 2.4).toFixed(1)}px)` : ''; } };
    const turn = (steps, ms) => new Promise(done => {
      const from = pos, to = Math.round(pos + steps); let t0 = performance.now(), beat = Math.floor(from), prev = from, ended = false;
      const end = () => { if (ended) return; ended = true; pos = to; lay(0); done(); };
      const tick = now => { if (ended) return; if (gone()) return end(); if (hurry) { hurry = false; const k = (now - t0) / ms; if (k < .72) t0 = now - ms * .72; } const k = Math.min(1, (now - t0) / ms); pos = from + (to - from) * ease(k); lay(Math.abs(pos - prev)); prev = pos; const b = Math.floor(pos + .5); if (b !== beat) { beat = b; sound('tick', .5 + .5 * k); wheel.classList.remove('tk'); void wheel.offsetWidth; wheel.classList.add('tk'); } k < 1 ? requestAnimationFrame(tick) : end(); };
      requestAnimationFrame(tick); setTimeout(end, ms + 1500); // a hidden tab draws no frames
    });
    const nap = async ms => { const t = Date.now(); while (Date.now() - t < ms && !gone()) { if (hurry) { hurry = false; break; } await FX.wait(40); } };
    lay(0);
    return (async () => {
      await nap(250);
      for (let i = 0; i < cards.length && !gone(); i++) {
        const c = cards[i], sp = Math.max(.5, +UI.settings.speed || 1); cap.textContent = cards.length > 1 ? `Card ${i + 1} of ${cards.length}` : '';
        await turn((i ? 17 : 26) + Math.floor(Math.random() * 4), (i ? 1900 : 3000) * sp); if (gone()) break;
        // it stops: the winner steps forward, still face down, and shows a hint of what it is
        const mid = backs[((Math.round(pos) % N) + N) % N], flip = el('div', 'rg-flip big' + (c.hot ? ' hot' : '') + (c.finish ? ' shiny' : '')), inner = el('div', 'in'), bk = el('div', 'bk'); inner.append(bk, c.front); flip.appendChild(inner); wheel.appendChild(flip); mid.style.visibility = 'hidden'; wheel.classList.add('stop');
        flip.animate([{ transform: 'translate(-50%,-50%) scale(.86)' }, { transform: 'translate(-50%,-50%) scale(1.06)', offset: .7 }, { transform: 'translate(-50%,-50%)' }], { duration: 320, easing: 'ease-out' });
        await nap(c.hot || c.finish ? 950 : 480); if (gone()) break;
        flip.classList.add('open'); sound(c.hot || c.finish ? 'win' : 'stop'); cap.innerHTML = c.label || '';
        setTimeout(() => flip.isConnected && FX.burst(FX.mid(flip), c.finish ? FX.FIVE : c.hot ? FX.COL.gold : '#e9dcc0', c.finish === 'full' ? 54 : c.finish || c.hot ? 34 : 12, c.finish === 'full' ? 260 : c.finish || c.hot ? 180 : 110), 250);
        await nap(c.finish ? 2400 : c.hot ? 1900 : 1350); if (gone()) break;
        // then it joins the row below
        const a = flip.getBoundingClientRect(), s = slots[i], b = s.getBoundingClientRect(), keep = c.front.cloneNode(true);
        await Promise.race([flip.animate([{ transform: 'translate(-50%,-50%)' }, { transform: `translate(-50%,-50%) translate(${b.left + b.width / 2 - a.left - a.width / 2}px,${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${b.width / a.width})` }], { duration: 380, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'forwards' }).finished.catch(() => { }), FX.wait(600)]);
        s.appendChild(keep); s.className = 'on'; flip.remove(); mid.style.visibility = ''; wheel.classList.remove('stop'); cap.textContent = '';
      }
      if (!gone()) await nap(450);
      ov.classList.add('bye'); await FX.wait(220); ov.remove();
    })();
  }
  window.RogueWheel = { spin };
})();
