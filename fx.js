import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const maps = [
  { name: 'TROPICAL COAST', low: 0x3f7038, high: 0x7d8a4c, leaf: 0x2f6b3a, water: 0x1d8aa0, zenith: 0x2f7fd0, horizon: 0xbfe3ee },
  { name: 'DESERT CANYON', low: 0xc08a52, high: 0xa9623c, leaf: 0x77804a, water: 0x2c8c86, zenith: 0x4f86c6, horizon: 0xf1cfa0 },
  { name: 'SNOW PASS', low: 0xdfe8ee, high: 0xf7fafc, leaf: 0x49675c, water: 0x6f9fb8, zenith: 0x6d8fb5, horizon: 0xdbe5ec },
];

export function createSky(scene) {
  const uniforms = { zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, day: { value: 1 }, time: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 zenith,horizon,sunDir; uniform float day,time; varying vec3 d;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){ vec3 v=normalize(d); float y=max(v.y,0.);
        vec3 c=mix(horizon,zenith,pow(y,.55));
        vec2 p=v.xz/(y+.18)*2.+time*.015;
        float cl=smoothstep(.52,.85,n(p)*.6+n(p*2.3)*.3+n(p*5.1)*.1)*smoothstep(0.,.15,v.y);
        c=mix(c,vec3(1.)*(.12+.85*day),cl*.7);
        c+=vec3(1.,.65,.35)*pow(max(dot(v,sunDir),0.),60.)*.6*day;
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  scene.add(sky);
  return { mesh: sky, uniforms };
}

export function createPost(renderer, scene, camera) {
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.28, 0.4, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const resize = () => { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); };
  resize();
  return { composer, resize };
}

export function grain(repeat) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let i = 0; i < 65536; i++) { const v = 190 + Math.random() * 65; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i % 256, i >> 8, 1, 1); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// All sound is synthesised, so no audio files are needed.
export function createAudio() {
  let ctx, master, engine, engine2, engineGain, filter, wind, skid, water, muted = false, chirp = 0;
  function start() {
    if (ctx) return ctx.resume();
    ctx = new AudioContext();
    master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = (type, freq) => {
      const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = buffer; s.loop = true; f.type = type; f.frequency.value = freq; g.gain.value = 0;
      s.connect(f).connect(g).connect(master); s.start(); return g.gain;
    };
    wind = noise('lowpass', 500); skid = noise('bandpass', 1800); water = noise('lowpass', 320);
    engineGain = ctx.createGain(); engineGain.gain.value = 0;
    filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
    filter.connect(engineGain).connect(master);
    [engine, engine2] = ['sawtooth', 'square'].map(type => { const o = ctx.createOscillator(); o.type = type; o.connect(filter); o.start(); return o; });
  }
  function update(dt, s) {
    if (!ctx) return;
    const now = ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, now, 0.08);
    set(master.gain, muted || !s.active ? 0 : 0.6);
    const rpm = 45 + s.rev * 120;
    set(engine.frequency, rpm); set(engine2.frequency, rpm * 0.502);
    set(filter.frequency, 250 + s.rev * 900 + (s.throttle ? 500 : 0));
    set(engineGain.gain, s.throttle ? 0.13 : 0.07);
    set(wind, 0.02 + s.speed * s.speed * 0.25);
    set(skid, s.skid ? 0.09 : 0);
    set(water, s.lake * (0.12 + Math.sin(now * 1.3) * 0.05));
    chirp -= dt;
    if (chirp <= 0 && s.active && !muted) {
      chirp = 0.4 + Math.random() * (s.night ? 0.3 : 3);
      const o = ctx.createOscillator(), g = ctx.createGain(), f = s.night ? 4300 : 2000 + Math.random() * 1500;
      o.frequency.setValueAtTime(f, now); o.frequency.exponentialRampToValueAtTime(s.night ? f : f * 1.4, now + 0.12);
      g.gain.setValueAtTime(0.025, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      o.connect(g).connect(master); o.start(now); o.stop(now + 0.15);
    }
  }
  return { start, update, toggle: () => (muted = !muted) };
}
