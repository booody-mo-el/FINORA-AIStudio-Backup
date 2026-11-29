import { useEffect, useState } from 'react';

export type PerformanceTier = 'high' | 'medium' | 'low';

export interface DevicePerformanceProfile {
  tier: PerformanceTier;
  prefersReducedMotion: boolean;
  webglSupported: boolean;
  webgl2Supported: boolean;
  hasColorBufferFloat: boolean;
  isSoftwareGl: boolean;
  isMobileViewport: boolean;
  isCoarsePointer: boolean;
  hardwareConcurrency: number;
  deviceMemory: number | undefined;
}

const HIGH_TIER_GPU_RE =
  /NVIDIA GeForce RTX|RTX\s?\d{4}|GeForce GTX 16|GeForce GTX 10[78]|Radeon RX [56789]\d{2,3}|Apple M[1-9]|Apple GPU|Intel Arc A[57]/i;
const INTEGRATED_OR_MOBILE_GPU_RE =
  /Intel\(R\) (HD|UHD)|Intel.*Graphics|Iris|Vega [368]|Radeon\(TM\) Graphics|Adreno [3456]|Mali-[GT][0-7]|PowerVR|Mesa/i;
const SOFTWARE_GPU_RE = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

let cachedStaticProfile: Omit<DevicePerformanceProfile, 'prefersReducedMotion' | 'isMobileViewport'> | null = null;

function probeStaticHardware() {
  if (cachedStaticProfile) return cachedStaticProfile;

  const cores =
    typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
      ? navigator.hardwareConcurrency
      : 4;
  const memory =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined;
  const isCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  let webglSupported = false;
  let webgl2Supported = false;
  let hasColorBufferFloat = false;
  let isSoftwareGl = false;
  let maxTexSize = 2048;
  let gpuRenderer = '';

  try {
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const gl2 = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
      const gl = gl2 || (canvas.getContext('webgl') as WebGLRenderingContext | null);

      if (gl) {
        webglSupported = true;
        webgl2Supported = Boolean(gl2);
        hasColorBufferFloat = Boolean(gl2 && gl2.getExtension('EXT_color_buffer_float'));
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        gpuRenderer = String(gl.getParameter(param) || '');
        maxTexSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);
        isSoftwareGl = SOFTWARE_GPU_RE.test(gpuRenderer);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      } else {
        isSoftwareGl = true;
      }
    }
  } catch {
    webglSupported = false;
    webgl2Supported = false;
    isSoftwareGl = true;
  }

  const isMobileUa =
    typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

  let tier: PerformanceTier = 'medium';
  if (
    !webglSupported ||
    isSoftwareGl ||
    !webgl2Supported ||
    maxTexSize < 4096 ||
    cores <= 2 ||
    (typeof memory === 'number' && memory <= 2)
  ) {
    tier = 'low';
  } else if (
    HIGH_TIER_GPU_RE.test(gpuRenderer) &&
    !INTEGRATED_OR_MOBILE_GPU_RE.test(gpuRenderer) &&
    cores >= 6 &&
    (memory === undefined || memory >= 8) &&
    !isMobileUa &&
    !isCoarsePointer
  ) {
    tier = 'high';
  }

  cachedStaticProfile = {
    tier,
    webglSupported,
    webgl2Supported,
    hasColorBufferFloat,
    isSoftwareGl,
    isCoarsePointer,
    hardwareConcurrency: cores,
    deviceMemory: memory,
  };

  return cachedStaticProfile;
}

export function getDevicePerformanceProfile(): DevicePerformanceProfile {
  const base = probeStaticHardware();
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isMobileViewport =
    typeof window !== 'undefined' &&
    (window.innerWidth < 768 ||
      /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent || ''));

  const effectiveTier: PerformanceTier =
    prefersReducedMotion ? 'low' : isMobileViewport && base.tier === 'high' ? 'medium' : base.tier;

  return {
    ...base,
    tier: effectiveTier,
    prefersReducedMotion,
    isMobileViewport,
  };
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return reduced;
}

export function useMotionDisabled(): boolean {
  const prefersReduced = usePrefersReducedMotion();
  const [isLowTier] = useState(() => getDevicePerformanceProfile().tier === 'low');
  return prefersReduced || isLowTier;
}
