import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import * as THREE from 'three';
import { FinoraBrandMark } from './FinoraIcons';

interface CinematicIntroProps {
  onHandoffStart?: () => void;
  onComplete: () => void;
}

function detectSoftwareOrReduced(): boolean {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface LogoTextures {
  silverTex: THREE.CanvasTexture;
  limeTex: THREE.CanvasTexture;
  wordmarkTex: THREE.CanvasTexture;
}

function createLogoTextures(): LogoTextures {
  // 1. Silver architectural F-crest texture (1024x1024, exact coordinates from finora-symbol.svg)
  const silverCanvas = document.createElement('canvas');
  silverCanvas.width = 1024;
  silverCanvas.height = 1024;
  const sCtx = silverCanvas.getContext('2d')!;
  sCtx.save();
  sCtx.scale(1024 / 64, 1024 / 64);

  const silverGrad = sCtx.createLinearGradient(12, 10, 50, 54);
  silverGrad.addColorStop(0, '#F7F6F0');
  silverGrad.addColorStop(0.48, '#C8CCC3');
  silverGrad.addColorStop(1, '#787E76');

  const crestPath = new Path2D(
    'M15 52V23.5C15 16.5964 20.5964 11 27.5 11H50L45.5 17.5H27.5C24.1863 17.5 21.5 20.1863 21.5 23.5V52H15Z'
  );
  sCtx.fillStyle = silverGrad;
  sCtx.fill(crestPath);

  // Base counterweight shadow
  sCtx.fillStyle = 'rgba(16, 18, 17, 0.35)';
  sCtx.fill(new Path2D('M15 47.5H21.5V52H15V47.5Z'));

  // Subtle top bevel edge highlight
  const sheenGrad = sCtx.createLinearGradient(14, 12, 48, 26);
  sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
  sheenGrad.addColorStop(1, 'rgba(241, 240, 232, 0.14)');
  sCtx.strokeStyle = sheenGrad;
  sCtx.lineWidth = 1.25;
  sCtx.lineCap = 'round';
  sCtx.stroke(new Path2D('M16.2 23.5C16.2 17.2592 21.2592 12.2 27.5 12.2H48.2'));
  sCtx.restore();

  const silverTex = new THREE.CanvasTexture(silverCanvas);
  silverTex.colorSpace = THREE.SRGBColorSpace;
  silverTex.minFilter = THREE.LinearMipmapLinearFilter;
  silverTex.magFilter = THREE.LinearFilter;
  silverTex.generateMipmaps = true;
  silverTex.needsUpdate = true;

  // 2. Lime financial growth arc + apex node mask (R channel encodes stroke progress 0.08 -> 1.0)
  const limeCanvas = document.createElement('canvas');
  limeCanvas.width = 1024;
  limeCanvas.height = 1024;
  const lCtx = limeCanvas.getContext('2d')!;
  lCtx.save();
  lCtx.scale(1024 / 64, 1024 / 64);

  const progressGrad = lCtx.createLinearGradient(20, 34, 51, 22);
  progressGrad.addColorStop(0, 'rgb(20, 210, 120)');
  progressGrad.addColorStop(0.68, 'rgb(185, 240, 150)');
  progressGrad.addColorStop(1, 'rgb(245, 255, 190)');

  lCtx.strokeStyle = progressGrad;
  lCtx.lineWidth = 4.4;
  lCtx.lineCap = 'round';
  lCtx.lineJoin = 'round';
  lCtx.stroke(new Path2D('M21.5 34.5H34.2C39 34.5 42.5 31.6 46.4 24.6'));

  // Apex growth node
  lCtx.fillStyle = 'rgb(255, 255, 220)';
  lCtx.beginPath();
  lCtx.arc(48.5, 22.5, 3, 0, Math.PI * 2);
  lCtx.fill();
  lCtx.restore();

  const limeTex = new THREE.CanvasTexture(limeCanvas);
  limeTex.colorSpace = THREE.NoColorSpace;
  limeTex.minFilter = THREE.LinearMipmapLinearFilter;
  limeTex.magFilter = THREE.LinearFilter;
  limeTex.generateMipmaps = true;
  limeTex.needsUpdate = true;

  // 3. Geometric FINORA wordmark texture (1024x256, exact vector paths from finora-logo-full.svg)
  const wordmarkCanvas = document.createElement('canvas');
  wordmarkCanvas.width = 1024;
  wordmarkCanvas.height = 256;
  const wCtx = wordmarkCanvas.getContext('2d')!;
  wCtx.save();
  // Wordmark bounds in finora-logo-full.svg: x=[78..239.8] (center 158.9), y=[23.6..48.4] (center 36.0)
  const wmScale = 5.1;
  wCtx.translate(512 - 158.9 * wmScale, 128 - 36.0 * wmScale);
  wCtx.scale(wmScale, wmScale);

  const wmGrad = wCtx.createLinearGradient(78, 22, 244, 50);
  wmGrad.addColorStop(0, '#F5F4EE');
  wmGrad.addColorStop(0.65, '#E5E4DC');
  wmGrad.addColorStop(1, '#C4C9C1');
  wCtx.fillStyle = wmGrad;

  const glyphs: Array<{ d: string; evenodd?: boolean }> = [
    { d: 'M78 24H96V28H82.2V34.5H93.8V38.5H82.2V48H78V24Z' },
    { d: 'M105.5 24H109.7V48H105.5V24Z' },
    { d: 'M120.5 24H124.8L137.3 40.9V24H141.5V48H137.4L124.7 30.8V48H120.5V24Z' },
    {
      d: 'M164.5 23.6C171.7 23.6 177.1 28.9 177.1 36C177.1 43.1 171.7 48.4 164.5 48.4C157.3 48.4 151.9 43.1 151.9 36C151.9 28.9 157.3 23.6 164.5 23.6ZM164.5 27.5C159.7 27.5 156.2 31.1 156.2 36C156.2 40.9 159.7 44.5 164.5 44.5C169.3 44.5 172.8 40.9 172.8 36C172.8 31.1 169.3 27.5 164.5 27.5Z',
      evenodd: true,
    },
    {
      d: 'M187 24H198.2C203.2 24 206.5 26.9 206.5 31.4C206.5 35.1 204.2 37.8 200.4 38.6L207 48H202.1L196 39H191.2V48H187V24ZM191.2 27.8V35.3H197.7C200.6 35.3 202.3 33.8 202.3 31.5C202.3 29.2 200.6 27.8 197.7 27.8H191.2Z',
      evenodd: true,
    },
    {
      d: 'M225.4 24H229.9L239.8 48H235.3L232.9 42H222.2L219.8 48H215.4L225.4 24ZM223.7 38.2H231.4L227.6 28.6L223.7 38.2Z',
      evenodd: true,
    },
  ];

  for (const g of glyphs) {
    const p = new Path2D(g.d);
    if (g.evenodd) {
      wCtx.fill(p, 'evenodd');
    } else {
      wCtx.fill(p);
    }
  }
  wCtx.restore();

  const wordmarkTex = new THREE.CanvasTexture(wordmarkCanvas);
  wordmarkTex.colorSpace = THREE.SRGBColorSpace;
  wordmarkTex.minFilter = THREE.LinearMipmapLinearFilter;
  wordmarkTex.magFilter = THREE.LinearFilter;
  wordmarkTex.generateMipmaps = true;
  wordmarkTex.needsUpdate = true;

  return { silverTex, limeTex, wordmarkTex };
}

export function CinematicIntro({ onHandoffStart, onComplete }: CinematicIntroProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fallbackWrapRef = useRef<HTMLDivElement | null>(null);
  const fallbackCrestRef = useRef<HTMLDivElement | null>(null);
  const fallbackWordmarkRef = useRef<HTMLDivElement | null>(null);
  const fallbackHairlineRef = useRef<HTMLDivElement | null>(null);
  const fallbackRingOuterRef = useRef<HTMLDivElement | null>(null);
  const fallbackRingInnerRef = useRef<HTMLDivElement | null>(null);

  const onHandoffRef = useRef(onHandoffStart);
  const onCompleteRef = useRef(onComplete);
  onHandoffRef.current = onHandoffStart;
  onCompleteRef.current = onComplete;

  const [useFallback, setUseFallback] = useState(false);

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rootEl = rootRef.current;
    if (!rootEl) return;

    if (prefersReduced) {
      setUseFallback(true);
      const reducedTl = gsap.timeline({
        onComplete: () => onCompleteRef.current(),
      });
      reducedTl
        .set([fallbackWrapRef.current, fallbackCrestRef.current, fallbackWordmarkRef.current], {
          opacity: 1,
          scale: 1,
          y: 0,
          filter: 'blur(0px)',
        })
        .set(fallbackHairlineRef.current, { opacity: 1, scaleX: 1 })
        .to({}, { duration: 0.28 })
        .call(() => onHandoffRef.current?.())
        .to(rootEl, { opacity: 0, duration: 0.4, ease: 'power2.out' });

      return () => {
        reducedTl.kill();
      };
    }

    const container = mountRef.current;
    const useSoftwareFallback = !container || detectSoftwareOrReduced();
    if (useSoftwareFallback) {
      setUseFallback(true);
    }

    // Master shader parameters animated directly by GSAP
    const shaderState = {
      ambient: 0,
      lens: 0,
      symbolReveal: 0,
      flowReveal: 0,
      metallicSweep: -0.65,
      wordmarkReveal: 0,
      expand: 0,
      dissolve: 0,
    };

    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let camera: THREE.OrthographicCamera | null = null;
    let quadGeo: THREE.PlaneGeometry | null = null;
    let material: THREE.ShaderMaterial | null = null;
    let logoTextures: LogoTextures | null = null;
    let uniforms: {
      uTime: { value: number };
      uAmbient: { value: number };
      uLens: { value: number };
      uSymbolReveal: { value: number };
      uFlowReveal: { value: number };
      uMetallicSweep: { value: number };
      uWordmarkReveal: { value: number };
      uExpand: { value: number };
      uDissolve: { value: number };
      uResolution: { value: THREE.Vector2 };
      uSymbolSilverTex: { value: THREE.Texture };
      uSymbolLimeTex: { value: THREE.Texture };
      uWordmarkTex: { value: THREE.Texture };
    } | null = null;
    let rafId = 0;
    let disposed = false;

    const handleResize = () => {
      if (!renderer || !container || !uniforms) return;
      const w = Math.max(container.clientWidth, window.innerWidth);
      const h = Math.max(container.clientHeight, window.innerHeight);
      renderer.setSize(w, h);
      uniforms.uResolution.value.set(w, h);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setUseFallback(true);
    };

    if (!useSoftwareFallback && container) {
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
        });
        const width = Math.max(container.clientWidth, window.innerWidth);
        const height = Math.max(container.clientHeight, window.innerHeight);

        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
        container.appendChild(renderer.domElement);

        scene = new THREE.Scene();
        camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
        camera.position.z = 1;

        logoTextures = createLogoTextures();

        uniforms = {
          uTime: { value: 0 },
          uAmbient: { value: 0 },
          uLens: { value: 0 },
          uSymbolReveal: { value: 0 },
          uFlowReveal: { value: 0 },
          uMetallicSweep: { value: -0.65 },
          uWordmarkReveal: { value: 0 },
          uExpand: { value: 0 },
          uDissolve: { value: 0 },
          uResolution: { value: new THREE.Vector2(width, height) },
          uSymbolSilverTex: { value: logoTextures.silverTex },
          uSymbolLimeTex: { value: logoTextures.limeTex },
          uWordmarkTex: { value: logoTextures.wordmarkTex },
        };

        material = new THREE.ShaderMaterial({
          uniforms,
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = vec4(position.xy, 0.0, 1.0);
            }
          `,
          fragmentShader: `
            precision highp float;
            varying vec2 vUv;

            uniform float uTime;
            uniform float uAmbient;
            uniform float uLens;
            uniform float uSymbolReveal;
            uniform float uFlowReveal;
            uniform float uMetallicSweep;
            uniform float uWordmarkReveal;
            uniform float uExpand;
            uniform float uDissolve;
            uniform vec2 uResolution;

            uniform sampler2D uSymbolSilverTex;
            uniform sampler2D uSymbolLimeTex;
            uniform sampler2D uWordmarkTex;

            void main() {
              vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
              vec2 p = (vUv - 0.5) * aspect;

              // Responsive scale factor so portrait viewports keep full emblem + wordmark inside frame
              float responsiveScale = clamp(aspect.x / 0.72, 0.56, 1.0);
              vec2 sp = p / responsiveScale;

              // Deep obsidian black #050605 transitioning seamlessly into #101211
              vec3 deepBlack = vec3(0.0196, 0.0235, 0.0196);
              vec3 targetBg = vec3(0.0627, 0.0706, 0.0667);
              vec3 baseColor = mix(deepBlack, targetBg, uDissolve);

              vec3 silver = vec3(0.945, 0.941, 0.910);
              vec3 titanium = vec3(0.573, 0.596, 0.565);
              vec3 lime = vec3(0.718, 0.890, 0.420);
              vec3 brightLime = vec3(0.867, 0.965, 0.678);

              // Gravitational lens field centered around the emblem anchor
              vec2 lensCenter = vec2(0.0, 0.045);
              vec2 lp = sp - lensCenter;
              float r = length(lp);
              float angle = atan(lp.y, lp.x);

              // Subtle ambient horizon glow before lens crystallizes
              float ambientRadial = exp(-r * r * 5.0) * uAmbient * (1.0 - uDissolve * 0.7);

              // Calm gravitational light bending
              float baseRadius = mix(0.115, 0.215, uLens) + uExpand * 0.68;
              float warpStrength = 0.032 * uLens * (1.0 - uExpand * 0.85);
              vec2 lensedP = lp - normalize(lp + 1e-4) * (warpStrength / (r + 0.11));
              float lensedR = length(lensedP);

              // Primary silver Einstein ring + slow azimuthal shimmer
              float ringDist = abs(r - baseRadius);
              float angularMod = 0.78 + 0.22 * sin(angle * 2.0 - uTime * 0.8);
              float primaryRing = exp(-ringDist * 42.0) * angularMod * uLens;

              // Secondary lime refraction caustic arc
              float arcDist = abs(r - (baseRadius + 0.038));
              float arcMask = smoothstep(-0.35, 0.85, cos(angle * 2.0 + uTime * 0.52));
              float limeArc = exp(-arcDist * 54.0) * arcMask * uLens;

              // Inner halo orbiting the FINORA symbol
              float innerCaustic = exp(-abs(lensedR - 0.155) * 24.0) * 0.3 * uLens;
              float coreHorizon = smoothstep(0.06, 0.18, r);

              float fieldFade = 1.0 - smoothstep(0.35, 1.0, uDissolve);

              vec3 light = vec3(0.0);
              light += mix(titanium, lime, 0.38) * (ambientRadial * 0.16);
              light += silver * (primaryRing * 0.44 * coreHorizon);
              light += lime * ((limeArc * 0.42 + innerCaustic * 0.28) * coreHorizon);

              // Expansive handoff light wave
              float handoffWave = exp(-abs(r - (0.20 + uExpand * 0.92)) * 16.0) * uExpand * (1.0 - uDissolve);
              light += mix(silver, lime, 0.48) * (handoffWave * 0.34);

              // --- INTEGRATED FINORA SYMBOL INSIDE THE GRAVITATIONAL LENS ---
              float logoFocusScale = 1.0 + uExpand * 0.11;
              float symSize = 0.215 * logoFocusScale;
              vec2 symCenter = vec2(0.0, 0.055 + uExpand * 0.008);
              // Subtle optical pinch settles to 0 as symbol locks into focus
              float pinch = (1.0 - uSymbolReveal) * 0.035;
              vec2 symLocal = (sp - symCenter) / symSize;
              symLocal -= normalize(symLocal + 1e-4) * (pinch / (length(symLocal) + 0.35));
              vec2 symUv = symLocal + 0.5;

              float inSymBounds =
                step(0.0, symUv.x) * step(symUv.x, 1.0) *
                step(0.0, symUv.y) * step(symUv.y, 1.0);

              vec4 silverSample = texture2D(uSymbolSilverTex, clamp(symUv, 0.0, 1.0)) * inSymBounds;
              vec4 limeSample = texture2D(uSymbolLimeTex, clamp(symUv, 0.0, 1.0)) * inSymBounds;

              // Subtle obsidian housing aura behind symbol inside lens core
              float emblemBackplate = exp(-dot(symLocal, symLocal) * 6.5) * uSymbolReveal * 0.26;
              baseColor = mix(baseColor, vec3(0.035, 0.042, 0.038), emblemBackplate * fieldFade);

              // Animated metallic reflection sweep across the silver F-crest
              float diagCoord = (symUv.x - 0.5) * 0.85 + (symUv.y - 0.5) * 0.55;
              float sweepBand = exp(-pow((diagCoord - uMetallicSweep) * 6.2, 2.0));
              float crestRim = smoothstep(0.0, 1.0, silverSample.a) * (0.14 + 0.86 * sweepBand);
              vec3 crestColor = silverSample.rgb * (0.86 + 0.28 * uSymbolReveal) +
                                mix(silver, brightLime, 0.18) * (sweepBand * 0.42 * silverSample.a);

              // Progressive lime flow reveal along the curve & apex node
              float flowThreshold = smoothstep(
                limeSample.r - 0.16,
                limeSample.r + 0.02,
                uFlowReveal * 1.16
              );
              float limeAlpha = limeSample.a * flowThreshold * uSymbolReveal;
              float flowPulse = 0.82 + 0.18 * sin(uTime * 2.2 - limeSample.r * 5.0);
              vec3 limeGlowCol = mix(lime, brightLime, 0.32 + 0.25 * sweepBand) * (1.05 * flowPulse);

              // Soft luminous halo emitted directly by the lime growth stroke into the lens field
              float haloBlur = 0.0;
              vec2 texel = vec2(0.008);
              haloBlur += texture2D(uSymbolLimeTex, clamp(symUv + vec2(texel.x, 0.0), 0.0, 1.0)).a;
              haloBlur += texture2D(uSymbolLimeTex, clamp(symUv - vec2(texel.x, 0.0), 0.0, 1.0)).a;
              haloBlur += texture2D(uSymbolLimeTex, clamp(symUv + vec2(0.0, texel.y), 0.0, 1.0)).a;
              haloBlur += texture2D(uSymbolLimeTex, clamp(symUv - vec2(0.0, texel.y), 0.0, 1.0)).a;
              haloBlur *= 0.25 * inSymBounds * flowThreshold * uSymbolReveal;

              // --- INTEGRATED GEOMETRIC FINORA WORDMARK ---
              vec2 wmSize = vec2(0.37 * logoFocusScale, 0.0925 * logoFocusScale);
              vec2 wmCenter = vec2(0.0, -0.095 - (1.0 - uWordmarkReveal) * 0.014);
              vec2 wmUv = (sp - wmCenter) / wmSize + 0.5;
              float inWmBounds =
                step(0.0, wmUv.x) * step(wmUv.x, 1.0) *
                step(0.0, wmUv.y) * step(wmUv.y, 1.0);

              // Gentle optical tracking convergence during reveal
              vec2 wmSampleUv = vec2(
                (wmUv.x - 0.5) * mix(1.12, 1.0, uWordmarkReveal) + 0.5,
                wmUv.y
              );
              vec4 wmSample = texture2D(uWordmarkTex, clamp(wmSampleUv, 0.0, 1.0)) * inWmBounds;
              float wmSweep = exp(-pow(((wmUv.x - 0.5) - uMetallicSweep * 0.85) * 4.5, 2.0));
              vec3 wmColor = wmSample.rgb + silver * (wmSweep * 0.22 * wmSample.a);

              // Crisp horizontal lime accent hairline beneath the wordmark
              vec2 lineP = sp - vec2(0.0, -0.158);
              float lineHalfW = 0.095 * uWordmarkReveal;
              float hairline =
                smoothstep(lineHalfW, lineHalfW * 0.25, abs(lineP.x)) *
                exp(-abs(lineP.y) * 950.0) *
                uWordmarkReveal;

              // Composite scene -> lens light -> logo emission & geometry -> seamless handoff dissolve
              float logoOpacity = 1.0 - smoothstep(0.18, 0.92, uDissolve);
              vec3 color = baseColor + light * fieldFade;

              color += lime * (haloBlur * 0.32 * logoOpacity);
              color = mix(color, crestColor, silverSample.a * uSymbolReveal * logoOpacity);
              color += silver * (crestRim * 0.08 * uSymbolReveal * logoOpacity);
              color = mix(color, limeGlowCol, clamp(limeAlpha * 1.08, 0.0, 1.0) * logoOpacity);
              color = mix(color, wmColor, wmSample.a * uWordmarkReveal * logoOpacity);
              color += mix(titanium, lime, 0.8) * (hairline * 0.72 * logoOpacity);

              gl_FragColor = vec4(color, 1.0);
            }
          `,
        });

        quadGeo = new THREE.PlaneGeometry(2, 2);
        const quad = new THREE.Mesh(quadGeo, material);
        scene.add(quad);

        window.addEventListener('resize', handleResize);

        const startMs = performance.now();
        const renderLoop = (now: number) => {
          if (disposed || !renderer || !scene || !camera || !uniforms) return;
          uniforms.uTime.value = (now - startMs) / 1000;
          uniforms.uAmbient.value = shaderState.ambient;
          uniforms.uLens.value = shaderState.lens;
          uniforms.uSymbolReveal.value = shaderState.symbolReveal;
          uniforms.uFlowReveal.value = shaderState.flowReveal;
          uniforms.uMetallicSweep.value = shaderState.metallicSweep;
          uniforms.uWordmarkReveal.value = shaderState.wordmarkReveal;
          uniforms.uExpand.value = shaderState.expand;
          uniforms.uDissolve.value = shaderState.dissolve;
          renderer.render(scene, camera);
          rafId = requestAnimationFrame(renderLoop);
        };
        rafId = requestAnimationFrame(renderLoop);
      } catch {
        setUseFallback(true);
      }
    }

    // Master GSAP Timeline driving the unified WebGL composition & handoff
    const tl = gsap.timeline({
      defaults: { ease: 'power3.out' },
      onComplete: () => {
        onCompleteRef.current();
      },
    });

    if (useSoftwareFallback) {
      gsap.set(fallbackWrapRef.current, { opacity: 1, scale: 1, filter: 'blur(0px)' });
      gsap.set(fallbackCrestRef.current, { opacity: 0, scale: 0.9, y: 8, filter: 'blur(6px)' });
      gsap.set(fallbackWordmarkRef.current, { opacity: 0, y: 6, filter: 'blur(4px)' });
      gsap.set(fallbackHairlineRef.current, { opacity: 0, scaleX: 0 });
      if (fallbackRingOuterRef.current && fallbackRingInnerRef.current) {
        gsap.set(fallbackRingOuterRef.current, { opacity: 0, scale: 0.7 });
        gsap.set(fallbackRingInnerRef.current, { opacity: 0, scale: 0.6 });
      }

      tl.to(fallbackCrestRef.current, {
        opacity: 1,
        scale: 1,
        y: 0,
        filter: 'blur(0px)',
        duration: 1.0,
      }, 0.4)
        .to(fallbackWordmarkRef.current, {
          opacity: 1,
          y: 0,
          filter: 'blur(0px)',
          duration: 0.95,
        }, 0.75)
        .to(fallbackHairlineRef.current, {
          opacity: 1,
          scaleX: 1,
          duration: 0.8,
        }, 1.05);

      if (fallbackRingOuterRef.current && fallbackRingInnerRef.current) {
        tl.to(fallbackRingOuterRef.current, { opacity: 0.6, scale: 1, duration: 1.3 }, 0.35)
          .to(fallbackRingInnerRef.current, { opacity: 0.4, scale: 1, duration: 1.2 }, 0.5);
      }

      tl.call(() => onHandoffRef.current?.(), undefined, 2.35)
        .to(fallbackWrapRef.current, {
          opacity: 0,
          scale: 1.08,
          filter: 'blur(10px)',
          duration: 0.9,
          ease: 'power2.inOut',
        }, 2.35)
        .to(rootEl, { opacity: 0, duration: 0.85, ease: 'power2.inOut' }, 2.45);
    } else {
      // Stage 1: Deep black -> subtle ambient glow (0.05s -> 0.95s)
      tl.to(shaderState, { ambient: 1, duration: 0.9, ease: 'sine.inOut' }, 0.05)
        // Stage 2: Gravitational lens develops calmly (0.35s -> 1.90s)
        .to(shaderState, { lens: 1, duration: 1.55, ease: 'power2.inOut' }, 0.35)
        // Stage 3: Symbol crest, lime growth stroke, metallic sheen, and wordmark resolve inside shader
        .to(shaderState, { symbolReveal: 1, duration: 1.15, ease: 'power3.out' }, 0.55)
        .to(shaderState, { flowReveal: 1, duration: 1.15, ease: 'power2.inOut' }, 0.85)
        .to(shaderState, { metallicSweep: 0.95, duration: 1.55, ease: 'sine.inOut' }, 0.95)
        .to(shaderState, { wordmarkReveal: 1, duration: 1.05, ease: 'power3.out' }, 1.08)
        // Stage 4: Synchronized continuous expansion & dissolve into dashboard
        .call(() => onHandoffRef.current?.(), undefined, 2.52)
        .to(
          shaderState,
          { expand: 1, dissolve: 1, duration: 1.05, ease: 'power2.inOut' },
          2.52
        )
        .to(
          rootEl,
          { opacity: 0, duration: 0.88, ease: 'power2.inOut' },
          2.65
        );
    }

    return () => {
      disposed = true;
      tl.kill();
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      if (logoTextures) {
        logoTextures.silverTex.dispose();
        logoTextures.limeTex.dispose();
        logoTextures.wordmarkTex.dispose();
      }
      if (renderer) {
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        quadGeo?.dispose();
        material?.dispose();
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container?.removeChild(renderer.domElement);
        }
      }
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#050605] overflow-hidden"
      aria-label="FINORA Opening Sequence"
    >
      <h1 className="sr-only">FINORA — Personal Financial Ledger</h1>

      {/* Unified WebGL Gravitational Lens & Logo Composition */}
      <div ref={mountRef} className="absolute inset-0 pointer-events-none" />

      {/* Accessible Reduced-Motion / Software-WebGL Fallback */}
      {useFallback && (
        <>
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none flex items-center justify-center"
          >
            <div
              ref={fallbackRingOuterRef}
              className="w-72 h-72 sm:w-96 sm:h-96 rounded-full border border-[#B7E36B]/30 shadow-[0_0_90px_rgba(183,227,107,0.14)]"
            />
            <div
              ref={fallbackRingInnerRef}
              className="absolute w-52 h-52 sm:w-64 sm:h-64 rounded-full border border-[#F1F0E8]/22"
            />
          </div>

          <div
            ref={fallbackWrapRef}
            className="relative z-10 flex flex-col items-center text-center select-none px-6"
          >
            <div
              ref={fallbackCrestRef}
              className="relative p-3.5 rounded-2xl bg-[#101211]/90 border border-[#303631] shadow-[0_0_60px_rgba(183,227,107,0.12)]"
            >
              <FinoraBrandMark framed={false} className="w-14 h-14 sm:w-16 sm:h-16" />
            </div>

            <div
              ref={fallbackWordmarkRef}
              className="mt-5 font-sans text-2xl sm:text-3xl font-semibold tracking-[0.22em] text-[#F1F0E8] pl-[0.22em]"
            >
              FINORA
            </div>

            <div
              ref={fallbackHairlineRef}
              className="mt-3 h-px w-24 bg-gradient-to-r from-transparent via-[#B7E36B] to-transparent origin-center"
            />
          </div>
        </>
      )}
    </div>
  );
}
