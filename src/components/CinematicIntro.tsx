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

export function CinematicIntro({ onHandoffStart, onComplete }: CinematicIntroProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const ambientGlowRef = useRef<HTMLDivElement | null>(null);
  const logoFocusRef = useRef<HTMLDivElement | null>(null);
  const crestRef = useRef<HTMLDivElement | null>(null);
  const wordmarkRef = useRef<HTMLHeadingElement | null>(null);
  const hairlineRef = useRef<HTMLDivElement | null>(null);
  const subtitleRef = useRef<HTMLParagraphElement | null>(null);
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
        .set([logoFocusRef.current, crestRef.current, wordmarkRef.current, subtitleRef.current], {
          opacity: 1,
          scale: 1,
          y: 0,
          filter: 'blur(0px)',
        })
        .set(hairlineRef.current, { opacity: 1, scaleX: 1 })
        .to({}, { duration: 0.25 })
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

    // Shader state driven directly by the master GSAP timeline (no arbitrary timers)
    const shaderState = {
      ambient: 0,
      lens: 0,
      expand: 0,
      dissolve: 0,
    };

    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let camera: THREE.OrthographicCamera | null = null;
    let quadGeo: THREE.PlaneGeometry | null = null;
    let material: THREE.ShaderMaterial | null = null;
    let uniforms: {
      uTime: { value: number };
      uAmbient: { value: number };
      uLens: { value: number };
      uExpand: { value: number };
      uDissolve: { value: number };
      uResolution: { value: THREE.Vector2 };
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

        uniforms = {
          uTime: { value: 0 },
          uAmbient: { value: 0 },
          uLens: { value: 0 },
          uExpand: { value: 0 },
          uDissolve: { value: 0 },
          uResolution: { value: new THREE.Vector2(width, height) },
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
            uniform float uExpand;
            uniform float uDissolve;
            uniform vec2 uResolution;

            void main() {
              vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
              vec2 p = (vUv - 0.5) * aspect;
              float r = length(p);
              float angle = atan(p.y, p.x);

              // Deep obsidian black #050605 transitioning seamlessly into #101211
              vec3 deepBlack = vec3(0.0196, 0.0235, 0.0196);
              vec3 targetBg = vec3(0.0627, 0.0706, 0.0667);
              vec3 baseColor = mix(deepBlack, targetBg, uDissolve);

              // Subtle ambient horizon glow before lens crystallizes
              float ambientRadial = exp(-r * r * 5.2) * uAmbient * (1.0 - uDissolve * 0.65);

              // Calm gravitational lens light-bending geometry
              float baseRadius = mix(0.115, 0.195, uLens) + uExpand * 0.62;
              float warpStrength = 0.032 * uLens * (1.0 - uExpand * 0.85);
              vec2 lensedP = p - normalize(p + 1e-4) * (warpStrength / (r + 0.11));
              float lensedR = length(lensedP);

              // Primary silver Einstein ring + slow harmonic azimuthal shimmer
              float ringDist = abs(r - baseRadius);
              float angularMod = 0.78 + 0.22 * sin(angle * 2.0 - uTime * 0.85);
              float primaryRing = exp(-ringDist * 44.0) * angularMod * uLens;

              // Secondary metallic caustic arc with controlled lime refraction
              float arcDist = abs(r - (baseRadius + 0.036));
              float arcMask = smoothstep(-0.35, 0.85, cos(angle * 2.0 + uTime * 0.55));
              float limeArc = exp(-arcDist * 56.0) * arcMask * uLens;

              // Soft gravitational halo inside lensed field
              float innerCaustic = exp(-abs(lensedR - 0.145) * 26.0) * 0.28 * uLens;
              float coreHorizon = smoothstep(0.055, 0.16, r);

              vec3 silver = vec3(0.945, 0.941, 0.910);
              vec3 titanium = vec3(0.573, 0.596, 0.565);
              vec3 lime = vec3(0.718, 0.890, 0.420);

              float fadeOut = 1.0 - smoothstep(0.35, 1.0, uDissolve);

              vec3 light = vec3(0.0);
              light += mix(titanium, lime, 0.35) * (ambientRadial * 0.14);
              light += silver * (primaryRing * 0.44 * coreHorizon);
              light += lime * ((limeArc * 0.42 + innerCaustic * 0.26) * coreHorizon);

              // Expansive gentle wave during scene handoff
              float handoffWave = exp(-abs(r - (0.18 + uExpand * 0.85)) * 18.0) * uExpand * (1.0 - uDissolve);
              light += mix(silver, lime, 0.45) * (handoffWave * 0.28);

              vec3 color = baseColor + light * fadeOut;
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

    // Master GSAP Timeline: calm, unhurried opening -> focal logo -> seamless scene handoff
    const tl = gsap.timeline({
      defaults: { ease: 'power3.out' },
      onComplete: () => {
        onCompleteRef.current();
      },
    });

    // Initial deep black state
    gsap.set(ambientGlowRef.current, { opacity: 0, scale: 0.72 });
    gsap.set(logoFocusRef.current, { opacity: 1, scale: 1, filter: 'blur(0px)' });
    gsap.set(crestRef.current, { opacity: 0, scale: 0.88, y: 8, filter: 'blur(8px)' });
    gsap.set(wordmarkRef.current, {
      opacity: 0,
      y: 8,
      letterSpacing: '0.28em',
      filter: 'blur(6px)',
    });
    gsap.set(hairlineRef.current, { opacity: 0, scaleX: 0 });
    gsap.set(subtitleRef.current, { opacity: 0, y: 6, filter: 'blur(4px)' });

    if (fallbackRingOuterRef.current && fallbackRingInnerRef.current) {
      gsap.set(fallbackRingOuterRef.current, { opacity: 0, scale: 0.7 });
      gsap.set(fallbackRingInnerRef.current, { opacity: 0, scale: 0.6 });
    }

    // Stage 1: Deep black -> subtle ambient glow (0.0s -> 0.75s)
    tl.to(shaderState, { ambient: 1, duration: 0.9, ease: 'sine.inOut' }, 0.05)
      .to(
        ambientGlowRef.current,
        { opacity: 0.85, scale: 1, duration: 1.05, ease: 'sine.out' },
        0.1
      )
      // Stage 2: Gravitational lens develops gracefully (0.35s -> 1.85s)
      .to(shaderState, { lens: 1, duration: 1.55, ease: 'power2.inOut' }, 0.35)
      // Stage 3: Official FINORA logo crest & typography emerge calmly (0.55s -> 1.85s)
      .to(
        crestRef.current,
        { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)', duration: 1.05, ease: 'power3.out' },
        0.55
      )
      .to(
        wordmarkRef.current,
        {
          opacity: 1,
          y: 0,
          letterSpacing: '0.16em',
          filter: 'blur(0px)',
          duration: 1.15,
          ease: 'power3.out',
        },
        0.78
      )
      .to(
        hairlineRef.current,
        { opacity: 1, scaleX: 1, duration: 0.95, ease: 'power2.out' },
        1.05
      )
      .to(
        subtitleRef.current,
        { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.85, ease: 'power2.out' },
        1.22
      );

    if (fallbackRingOuterRef.current && fallbackRingInnerRef.current) {
      tl.to(
        fallbackRingOuterRef.current,
        { opacity: 0.65, scale: 1, duration: 1.4, ease: 'power2.out' },
        0.35
      ).to(
        fallbackRingInnerRef.current,
        { opacity: 0.45, scale: 1, duration: 1.25, ease: 'power2.out' },
        0.5
      );
    }

    // Stage 4: Calm focal pause & synchronized continuous handoff into the FINORA dashboard
    tl.call(() => onHandoffRef.current?.(), undefined, 2.38)
      .to(
        shaderState,
        { expand: 1, dissolve: 1, duration: 1.05, ease: 'power2.inOut' },
        2.38
      )
      .to(
        ambientGlowRef.current,
        { opacity: 0, scale: 1.45, duration: 1.0, ease: 'power2.inOut' },
        2.38
      )
      .to(
        logoFocusRef.current,
        {
          opacity: 0,
          scale: 1.075,
          filter: 'blur(10px)',
          duration: 0.95,
          ease: 'power2.inOut',
        },
        2.38
      )
      .to(
        rootEl,
        {
          opacity: 0,
          duration: 0.9,
          ease: 'power2.inOut',
        },
        2.5
      );

    if (fallbackRingOuterRef.current && fallbackRingInnerRef.current) {
      tl.to(
        [fallbackRingOuterRef.current, fallbackRingInnerRef.current],
        { opacity: 0, scale: 1.45, duration: 0.95, ease: 'power2.inOut' },
        2.38
      );
    }

    return () => {
      disposed = true;
      tl.kill();
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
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
      {/* WebGL Gravitational Lens Shader Layer */}
      <div ref={mountRef} className="absolute inset-0 pointer-events-none" />

      {/* Subtle Ambient Lime & Warm-Silver Glow */}
      <div
        ref={ambientGlowRef}
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none flex items-center justify-center"
      >
        <div
          className="w-[460px] h-[460px] sm:w-[620px] sm:h-[620px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(183,227,107,0.12) 0%, rgba(241,240,232,0.045) 36%, rgba(5,6,5,0) 72%)',
          }}
        />
      </div>

      {/* Synchronized Fallback Rings for Software WebGL or Reduced Motion */}
      {useFallback && (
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
      )}

      {/* Centerpiece Official Brand Reveal */}
      <div
        ref={logoFocusRef}
        className="relative z-10 flex flex-col items-center text-center select-none px-6"
      >
        <div
          ref={crestRef}
          className="relative p-3.5 rounded-2xl bg-[#101211]/90 border border-[#303631] shadow-[0_0_60px_rgba(183,227,107,0.10)]"
        >
          <FinoraBrandMark className="w-12 h-12 sm:w-14 sm:h-14" />
        </div>

        <h1
          ref={wordmarkRef}
          className="font-editorial text-3xl sm:text-4xl font-normal text-[#F1F0E8] mt-6 pl-[0.16em]"
        >
          FINORA
        </h1>

        <div
          ref={hairlineRef}
          className="mt-3 h-px w-24 bg-gradient-to-r from-transparent via-[#B7E36B] to-transparent origin-center"
        />

        <p
          ref={subtitleRef}
          className="mt-3 text-xs tracking-widest uppercase text-[#929890]"
        >
          Personal Financial Ledger
        </p>
      </div>
    </div>
  );
}
