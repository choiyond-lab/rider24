'use strict';
/* 라이더 24시 — 말풍선, 날씨 입자, 소리 */

const Fx = (function () {
  const F = { muted: false, vol: 0.7 };
  let scene = null;

  /* ---------- 말풍선 스프라이트 ---------- */
  const bubbles = [];
  F.init = function (sc) {
    scene = sc;
    for (let i = 0; i < 10; i++) {
      const cv = document.createElement('canvas'); cv.width = 384; cv.height = 128;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
      sp.visible = false; sp.renderOrder = 10; scene.add(sp);
      bubbles.push({ sp, cv, tex, life: 0, dur: 1 });
    }
    initWeather();
  };
  F.bubble = function (x, y, z, text, dur, scale) {
    let b = bubbles.find(o => o.life <= 0) || bubbles.reduce((a, o) => o.life < a.life ? o : a);
    const g = b.cv.getContext('2d');
    g.clearRect(0, 0, 384, 128);
    const emojiOnly = text.length <= 2;
    if (emojiOnly) {
      g.font = '100px "Segoe UI Emoji", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 192, 70);
    } else {
      g.font = 'bold 44px "Malgun Gothic", sans-serif';
      const w = Math.min(370, g.measureText(text).width + 40);
      g.fillStyle = 'rgba(255,255,255,.95)'; g.strokeStyle = '#222'; g.lineWidth = 5;
      g.beginPath(); g.roundRect((384 - w) / 2, 20, w, 84, 26); g.fill(); g.stroke();
      g.fillStyle = '#c0261a'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 192, 64, 350);
    }
    b.tex.needsUpdate = true;
    const s = (scale || 1) * 3.2;
    b.sp.scale.set(s, s / 3, 1);
    b.sp.position.set(x, y + Terrain.h(x, z), z);
    b.sp.material.opacity = 1; b.sp.visible = true;
    b.life = b.dur = dur || 1.8;
  };
  F.update = function (dt, cam) {
    for (const b of bubbles) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.sp.position.y += dt * 0.5;
      b.sp.material.opacity = clamp(b.life / (b.dur * 0.4), 0, 1);
      if (b.life <= 0) b.sp.visible = false;
    }
    updateWeather(dt, cam);
  };

  /* ---------- 비·눈 ---------- */
  let rain, snow, rainOff, snowOff, lastCam = null, weather = 'clear';
  const NR = 1500, NS = 1800, BOX = 34, BH = 18;
  function initWeather() {
    rainOff = new Float32Array(NR * 3);
    for (let i = 0; i < NR; i++) { rainOff[i * 3] = (Math.random() - .5) * BOX; rainOff[i * 3 + 1] = Math.random() * BH - 4; rainOff[i * 3 + 2] = (Math.random() - .5) * BOX; }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NR * 6), 3));
    rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaec6dd, transparent: true, opacity: 0.55 }));
    rain.frustumCulled = false; rain.visible = false; scene.add(rain);

    snowOff = new Float32Array(NS * 3);
    for (let i = 0; i < NS; i++) { snowOff[i * 3] = (Math.random() - .5) * BOX; snowOff[i * 3 + 1] = Math.random() * BH - 4; snowOff[i * 3 + 2] = (Math.random() - .5) * BOX; }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NS * 3), 3));
    snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.08, transparent: true, opacity: 0.9 }));
    snow.frustumCulled = false; snow.visible = false; scene.add(snow);
  }
  F.setWeather = function (w) {
    weather = w;
    rain.visible = w === 'rain'; snow.visible = w === 'snow';
    setNoise(w === 'rain' ? 0.16 : 0);
  };
  function updateWeather(dt, cam) {
    if (!cam) return;
    const cx = cam.x, cy = cam.y, cz = cam.z;
    const dx = lastCam ? cx - lastCam.x : 0, dz = lastCam ? cz - lastCam.z : 0;
    lastCam = { x: cx, z: cz };
    const wrap = (v, h) => v > h ? v - 2 * h : v < -h ? v + 2 * h : v;
    if (weather === 'rain') {
      const p = rain.geometry.attributes.position.array, H2 = BOX / 2;
      for (let i = 0; i < NR; i++) {
        let x = wrap(rainOff[i * 3] - dx, H2), y = rainOff[i * 3 + 1] - 24 * dt, z = wrap(rainOff[i * 3 + 2] - dz, H2);
        if (y < -4) y += BH;
        rainOff[i * 3] = x; rainOff[i * 3 + 1] = y; rainOff[i * 3 + 2] = z;
        const k = i * 6;
        p[k] = cx + x; p[k + 1] = cy + y; p[k + 2] = cz + z;
        p[k + 3] = cx + x + 0.05; p[k + 4] = cy + y + 0.8; p[k + 5] = cz + z;
      }
      rain.geometry.attributes.position.needsUpdate = true;
    } else if (weather === 'snow') {
      const p = snow.geometry.attributes.position.array, H2 = BOX / 2, t = performance.now() / 1000;
      for (let i = 0; i < NS; i++) {
        let x = wrap(snowOff[i * 3] - dx + Math.sin(t + i) * dt * 0.6, H2), y = snowOff[i * 3 + 1] - (1.8 + (i % 5) * 0.25) * dt, z = wrap(snowOff[i * 3 + 2] - dz, H2);
        if (y < -4) y += BH;
        snowOff[i * 3] = x; snowOff[i * 3 + 1] = y; snowOff[i * 3 + 2] = z;
        p[i * 3] = cx + x; p[i * 3 + 1] = cy + y; p[i * 3 + 2] = cz + z;
      }
      snow.geometry.attributes.position.needsUpdate = true;
    }
  }

  /* ---------- 소리 (WebAudio 합성) ---------- */
  let ac = null, master, engOsc, engOsc2, engGain, engFilter, sirenOsc, sirenGain, noiseGain;
  F.initAudio = function () {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { return; }
    master = ac.createGain(); master.gain.value = F.vol * 0.7; master.connect(ac.destination);
    engFilter = ac.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 500;
    engGain = ac.createGain(); engGain.gain.value = 0;
    engOsc = ac.createOscillator(); engOsc.type = 'sawtooth'; engOsc.frequency.value = 50;
    engOsc2 = ac.createOscillator(); engOsc2.type = 'square'; engOsc2.frequency.value = 25;
    engOsc.connect(engFilter); engOsc2.connect(engFilter); engFilter.connect(engGain); engGain.connect(master);
    engOsc.start(); engOsc2.start();
    sirenOsc = ac.createOscillator(); sirenOsc.type = 'triangle'; sirenGain = ac.createGain(); sirenGain.gain.value = 0;
    sirenOsc.connect(sirenGain); sirenGain.connect(master); sirenOsc.start();
    // 빗소리용 노이즈
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ns = ac.createBufferSource(); ns.buffer = buf; ns.loop = true;
    const nf = ac.createBiquadFilter(); nf.type = 'highpass'; nf.frequency.value = 1800;
    noiseGain = ac.createGain(); noiseGain.gain.value = weather === 'rain' ? 0.16 : 0;
    ns.connect(nf); nf.connect(noiseGain); noiseGain.connect(master); ns.start();
  };
  function setNoise(v) { if (ac && noiseGain) noiseGain.gain.setTargetAtTime(v, ac.currentTime, 0.5); }
  F.setVolume = function (v) { F.vol = v; F.muted = v <= 0; if (master) master.gain.value = v * 0.7; };
  F.engine = function (ratio, throttle, on, loud) {
    if (!ac) return;
    const t = ac.currentTime;
    const f = 42 + ratio * 150;
    engOsc.frequency.setTargetAtTime(f, t, 0.05); engOsc2.frequency.setTargetAtTime(f / 2, t, 0.05);
    engFilter.frequency.setTargetAtTime(300 + ratio * 900 + (throttle ? 400 : 0), t, 0.08);
    engGain.gain.setTargetAtTime(on ? (0.05 + (throttle ? 0.07 : 0.02)) * (loud ? 1.8 : 1) : 0, t, 0.08);
  };
  F.siren = function (on, dist) {
    if (!ac) return;
    const t = ac.currentTime;
    sirenGain.gain.setTargetAtTime(on ? clamp(0.16 - dist / 900, 0.03, 0.16) : 0, t, 0.1);
    if (on) sirenOsc.frequency.setTargetAtTime((Math.floor(t * 2) % 2) ? 760 : 580, t, 0.03);
  };
  function tone(freq, dur, type, vol, slide) {
    if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function burst(dur, vol, freq) {
    if (!ac) return;
    const buf = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = ac.createBufferSource(); s.buffer = buf;
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq || 900;
    const g = ac.createGain(); g.gain.value = vol || 0.4;
    s.connect(f); f.connect(g); g.connect(master); s.start();
  }
  F.sfx = function (name) {
    switch (name) {
      case 'horn': tone(410, 0.38, 'square', 0.12); tone(330, 0.38, 'square', 0.1); break;
      case 'beep': tone(620, 0.32, 'square', 0.13); tone(520, 0.32, 'square', 0.1); break;
      case 'coin': tone(880, 0.09, 'triangle', 0.2); setTimeout(() => tone(1320, 0.16, 'triangle', 0.2), 80); break;
      case 'call': tone(660, 0.1, 'sine', 0.2); setTimeout(() => tone(880, 0.1, 'sine', 0.2), 110); setTimeout(() => tone(1100, 0.16, 'sine', 0.2), 220); break;
      case 'ok': tone(520, 0.08, 'triangle', 0.18); setTimeout(() => tone(780, 0.12, 'triangle', 0.18), 70); break;
      case 'bad': tone(220, 0.3, 'sawtooth', 0.14, 110); break;
      case 'crash': burst(0.5, 0.6, 700); tone(90, 0.35, 'sawtooth', 0.2, 40); break;
      case 'bump': burst(0.12, 0.35, 300); break;
      case 'punch': burst(0.07, 0.55, 900); tone(150, 0.09, 'sine', 0.28, 60); break;
      case 'block': burst(0.05, 0.3, 2200); tone(420, 0.05, 'square', 0.06); break;
      case 'shutter': burst(0.06, 0.4, 4000); setTimeout(() => burst(0.05, 0.3, 3000), 90); break;
      case 'step': burst(0.05, 0.18, 500); break;
      case 'alert': tone(980, 0.12, 'square', 0.1); setTimeout(() => tone(980, 0.12, 'square', 0.1), 170); break;
      case 'nitro': burst(0.9, 0.5, 2500); break;
    }
  };
  return F;
})();
