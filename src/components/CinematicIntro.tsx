import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import * as THREE from 'three';
import { FinoraBrandMark } from './FinoraIcons';

interface CinematicIntroProps {
  onComplete: () => void;
}

function detectSoftwareOrReduced(): boolean {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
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

export function CinematicIntro({ onComplete }: CinematicIntroProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const completedRef = useRef(false);
  const [exiting, setExiting] = useState(false);
  const [useCssFallback, setUseCssFallback] = useState(false);

  const finishIntro = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setExiting(true);
    window.setTimeout(() => {
      onComplete();
    }, 520);
  };

  useEffect(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      const quick = window.setTimeout(finishIntro, 350);
      return () => clearTimeout(quick);
    }

    // Hard safety timeout so intro never blocks the app
    const safetyTimer = window.setTimeout(finishIntro, 3000);
    const introEndTimer = window.setTimeout(finishIntro, 2150);

    const container = mountRef.current;
    if (!container || detectSoftwareOrReduced()) {
      setUseCssFallback(true);
      return () => {
        clearTimeout(safetyTimer);
        clearTimeout(introEndTimer);
      };
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setUseCssFallback(true);
      return () => {
        clearTimeout(safetyTimer);
        clearTimeout(introEndTimer);
      };
    }

    const width = Math.max(container.clientWidth, window.innerWidth);
    const height = Math.max(container.clientHeight, window.innerHeight);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 1;

    const uniforms = {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uResolution: { value: new THREE.Vector2(width, height) },
    };

    const material = new THREE.ShaderMaterial({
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
        uniform float uProgress;
        uniform vec2 uResolution;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        void main() {
          vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
          vec2 p = (vUv - 0.5) * aspect;
          float r = length(p);
          float angle = atan(p.y, p.x);

          // Gravitational lensing radius expands smoothly toward handoff
          float lensRadius = mix(0.16, 0.24, smoothstep(0.0, 0.7, uProgress)) + smoothstep(0.72, 1.0, uProgress) * 0.48;
          float warpStrength = 0.048 * (1.0 - smoothstep(0.75, 1.0, uProgress));
          vec2 lensedP = p - normalize(p + 1e-4) * (warpStrength / (r + 0.09));
          float lensedR = length(lensedP);

          // Einstein ring highlight + subtle chromatic silver/lime dispersion
          float ringDist = abs(r - lensRadius);
          float einsteinRing = exp(-ringDist * 38.0) * (0.85 + 0.2 * sin(angle * 3.0 - uTime * 2.2));
          float secondaryArc = exp(-abs(r - (lensRadius + 0.045)) * 52.0) * smoothstep(-0.2, 0.9, cos(angle * 2.0 + uTime * 1.4));

          // Subtle warped architectural grid behind the lens
          vec2 gridUv = lensedP * 9.0;
          vec2 grid = abs(fract(gridUv - 0.5) - 0.5) / fwidth(gridUv);
          float gridLine = 1.0 - min(min(grid.x, grid.y), 1.0);
          float gridMask = smoothstep(0.55, 0.12, r) * 0.08 * (1.0 - smoothstep(0.78, 1.0, uProgress));

          // Deep charcoal #101211 base + dark event horizon core
          vec3 bg = vec3(0.042, 0.047, 0.044);
          vec3 targetBg = vec3(0.0627, 0.0706, 0.0667); // #101211
          vec3 baseColor = mix(bg, targetBg, smoothstep(0.65, 1.0, uProgress));

          // Metallic silver (#F1F0E8) & luminous lime (#B7E36B)
          vec3 silver = vec3(0.945, 0.941, 0.910);
          vec3 lime = vec3(0.718, 0.890, 0.420);

          float caustic = exp(-abs(lensedR - 0.17) * 26.0) * 0.35;
          vec3 color = baseColor;
          color += silver * (einsteinRing * 0.48 + gridLine * gridMask);
          color += lime * (secondaryArc * 0.65 + einsteinRing * 0.28 + caustic * 0.45);

          // Soft specular vignette
          float vignette = smoothstep(0.95, 0.2, r);
          color = mix(targetBg, color, 0.35 + 0.65 * vignette);

          gl_FragColor = vec4(color, 1.0);
        }
      `,
    });

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const quad = new THREE.Mesh(quadGeo, material);
    scene.add(quad);

    const onResize = () => {
      const w = Math.max(container.clientWidth, window.innerWidth);
      const h = Math.max(container.clientHeight, window.innerHeight);
      renderer.setSize(w, h);
      uniforms.uResolution.value.set(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const startMs = performance.now();

    const animate = (now: number) => {
      const elapsedSec = (now - startMs) / 1000;
      uniforms.uTime.value = elapsedSec;
      uniforms.uProgress.value = Math.min(elapsedSec / 2.35, 1);
      renderer.render(scene, camera);
      if (elapsedSec < 2.65) {
        rafId = requestAnimationFrame(animate);
      }
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      clearTimeout(safetyTimer);
      clearTimeout(introEndTimer);
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      quadGeo.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      animate={{ opacity: exiting ? 0 : 1, scale: exiting ? 1.03 : 1 }}
      transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D0C] overflow-hidden"
      aria-label="FINORA Opening Sequence"
    >
      {/* WebGL Gravitational Lens Shader Layer */}
      <div ref={mountRef} className="absolute inset-0 pointer-events-none" />

      {/* Graceful CSS Gravitational Ring Fallback for Software WebGL */}
      {useCssFallback && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          <motion.div
            initial={{ scale: 0.65, opacity: 0 }}
            animate={{ scale: exiting ? 1.45 : 1.05, opacity: exiting ? 0 : 0.7 }}
            transition={{ duration: 1.8, ease: [0.16, 1, 0.3, 1] }}
            className="w-72 h-72 sm:w-96 sm:h-96 rounded-full border border-[#B7E36B]/35 shadow-[0_0_90px_rgba(183,227,107,0.16)]"
          />
          <motion.div
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: exiting ? 1.3 : 0.9, opacity: exiting ? 0 : 0.45 }}
            transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }}
            className="absolute w-52 h-52 sm:w-64 sm:h-64 rounded-full border border-[#F1F0E8]/25"
          />
        </div>
      )}

      {/* Centerpiece Brand Reveal */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 10 }}
        animate={{
          opacity: exiting ? 0 : 1,
          scale: exiting ? 1.06 : 1,
          y: exiting ? -8 : 0,
        }}
        transition={{ duration: 0.85, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex flex-col items-center text-center select-none px-6"
      >
        <div className="relative flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.9, delay: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="p-3.5 rounded-2xl bg-[#101211]/85 border border-[#303631] shadow-[0_0_50px_rgba(183,227,107,0.12)]"
          >
            <FinoraBrandMark className="w-12 h-12 sm:w-14 sm:h-14" />
          </motion.div>
        </div>

        <motion.h1
          initial={{ opacity: 0, letterSpacing: '0.28em' }}
          animate={{ opacity: 1, letterSpacing: '0.16em' }}
          transition={{ duration: 1.0, delay: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="font-editorial text-3xl sm:text-4xl font-normal text-[#F1F0E8] mt-6 pl-[0.16em]"
        >
          FINORA
        </motion.h1>

        <motion.div
          initial={{ scaleX: 0, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={{ duration: 0.85, delay: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="mt-3 h-px w-24 bg-gradient-to-r from-transparent via-[#B7E36B] to-transparent"
        />

        <motion.p
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="mt-3 text-xs tracking-widest uppercase text-[#929890]"
        >
          Personal Financial Ledger
        </motion.p>
      </motion.div>
    </motion.div>
  );
}
