import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import * as THREE from 'three';
import { FinoraBrandMark, FinoraWordmark } from './FinoraIcons';
import { getDevicePerformanceProfile } from '../utils/devicePerformance';
import {
  INTRO_QUALITY_PRESETS,
  createBackdropShaderMaterial,
  createFinora3DMonogram,
  createIntroRibbonGeometry,
  createLogoTextures,
  createMetallicParticleField,
  createStudioEnvironmentTarget,
  createWordmarkShaderMaterial,
  type Finora3DMonogramBundle,
  type IntroQualityPreset,
  type LogoTextures,
  type ParticleFieldBundle,
} from './intro/introSceneHelpers';

interface CinematicIntroProps {
  onHandoffStart?: () => void;
  onComplete: () => void;
}

interface IntroRuntimeProfile {
  prefersReduced: boolean;
  webglSupported: boolean;
  isSoftwareGl: boolean;
  preset: IntroQualityPreset;
}

function probeIntroRuntime(): IntroRuntimeProfile {
  const profile = getDevicePerformanceProfile();
  if (profile.prefersReducedMotion) {
    return {
      prefersReduced: true,
      webglSupported: false,
      isSoftwareGl: false,
      preset: INTRO_QUALITY_PRESETS.low,
    };
  }
  return {
    prefersReduced: false,
    webglSupported: profile.webglSupported,
    isSoftwareGl: profile.isSoftwareGl,
    preset: INTRO_QUALITY_PRESETS[profile.tier],
  };
}

const _lookTarget = new THREE.Vector3(0, 0, 0);
const _camTargetPos = new THREE.Vector3();

export function CinematicIntro({ onHandoffStart, onComplete }: CinematicIntroProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const skipBtnRef = useRef<HTMLButtonElement | null>(null);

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

  const skipActionRef = useRef<(() => void) | null>(null);
  const [useFallback, setUseFallback] = useState(false);

  useEffect(() => {
    const runtime = probeIntroRuntime();
    const rootEl = rootRef.current;
    if (!rootEl) return;

    if (runtime.prefersReduced) {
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
        .to({}, { duration: 0.25 })
        .call(() => onHandoffRef.current?.())
        .to(rootEl, { opacity: 0, duration: 0.4, ease: 'power2.out' });

      return () => {
        reducedTl.kill();
      };
    }

    const { preset, isSoftwareGl } = runtime;
    const container = mountRef.current;
    let webglActive = Boolean(container && runtime.webglSupported);
    if (!webglActive) {
      setUseFallback(true);
    }

    // Master choreographed state animated by GSAP across the 4 stages
    const introState = {
      ambient: 0,
      rays: 0,
      lens: 0,
      spineForm: 0,
      crestForm: 0,
      wingForm: 0,
      ridgeReveal: 0,
      silverSweep: -0.4,
      limeSweep: -0.5,
      metallicSweep: -0.8,
      wordmarkReveal: 0,
      pulse: 0,
      ribbonOpacity: 0,
      ribbonExpand: 0,
      particlesOpacity: 0,
      expand: 0,
      dissolve: 0,
      camX: -0.44,
      camY: -0.18,
      camZ: 4.95,
      camFov: 38,
    };

    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let camera: THREE.PerspectiveCamera | null = null;
    let envRenderTarget: THREE.WebGLRenderTarget | null = null;
    let logoTextures: LogoTextures | null = null;
    let monogramBundle: Finora3DMonogramBundle | null = null;

    let backdropGeo: THREE.PlaneGeometry | null = null;
    let backdropMat: THREE.ShaderMaterial | null = null;
    let wordmarkGeo: THREE.PlaneGeometry | null = null;
    let wordmarkMat: THREE.ShaderMaterial | null = null;
    let wordmarkMesh: THREE.Mesh | null = null;

    let chromeGeo: THREE.BufferGeometry | null = null;
    let obsidianGeo: THREE.BufferGeometry | null = null;
    let filamentGeo: THREE.BufferGeometry | null = null;
    let chromeMat: THREE.MeshStandardMaterial | null = null;
    let obsidianMat: THREE.MeshStandardMaterial | null = null;
    let filamentMat: THREE.MeshStandardMaterial | null = null;
    let particleBundle: ParticleFieldBundle | null = null;

    let ribbonsGroup: THREE.Group | null = null;
    let chromeRibbonMesh: THREE.Mesh | null = null;
    let obsidianRibbonMesh: THREE.Mesh | null = null;
    let filamentRibbonMesh: THREE.Mesh | null = null;
    let rimLight: THREE.SpotLight | null = null;
    let specularSweepLight: THREE.PointLight | null = null;

    let rafId = 0;
    let syncTimerId = 0;
    let failsafeTimerId = 0;
    let disposed = false;

    // Cached layout & camera state to avoid redundant per-frame trig & matrix updates
    let cachedResponsive = 1;
    let lastAspect = Number.NaN;
    let lastLayoutFov = Number.NaN;
    let lastLayoutCamZ = Number.NaN;
    let lastExpand = Number.NaN;
    let lastWordmarkReveal = Number.NaN;
    let lastCamX = Number.NaN;
    let lastCamY = Number.NaN;
    let lastCamZ = Number.NaN;
    let activePixelRatio = 1;

    const updateResponsiveScale = (force = false) => {
      if (!camera || !monogramBundle || !wordmarkMesh) return;

      const aspectChanged = Math.abs(camera.aspect - lastAspect) > 1e-4;
      const fovChanged = Math.abs(camera.fov - lastLayoutFov) > 1e-4;
      const camZChanged = Math.abs(camera.position.z - lastLayoutCamZ) > 1e-4;

      let responsiveChanged = force;
      if (force || aspectChanged || fovChanged || camZChanged) {
        const dist = Math.max(camera.position.z - 0.35, 1.5);
        const visibleH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
        const visibleW = visibleH * camera.aspect;
        const nextResponsive = THREE.MathUtils.clamp((visibleW * 0.72) / 1.95, 0.52, 1.08);

        if (Math.abs(nextResponsive - cachedResponsive) > 1e-5 || force) {
          responsiveChanged = true;
        }
        cachedResponsive = nextResponsive;
        lastAspect = camera.aspect;
        lastLayoutFov = camera.fov;
        lastLayoutCamZ = camera.position.z;
      }

      const expandChanged = Math.abs(introState.expand - lastExpand) > 1e-4;
      const wordmarkChanged = Math.abs(introState.wordmarkReveal - lastWordmarkReveal) > 1e-4;

      if (responsiveChanged || expandChanged) {
        const expandScale = 1 + introState.expand * 0.08;
        const totalScale = cachedResponsive * expandScale;
        monogramBundle.group.scale.setScalar(totalScale);
        wordmarkMesh.scale.setScalar(totalScale);
        if (responsiveChanged) {
          monogramBundle.group.position.set(0, 0.27 * cachedResponsive, 0.35);
        }
        lastExpand = introState.expand;
      }

      if (responsiveChanged || wordmarkChanged) {
        wordmarkMesh.position.set(
          0,
          (-0.42 - (1 - introState.wordmarkReveal) * 0.04) * cachedResponsive,
          0.38
        );
        lastWordmarkReveal = introState.wordmarkReveal;
      }
    };

    const handleResize = () => {
      if (!renderer || !container || !camera || !backdropMat) return;
      const w = Math.max(container.clientWidth, window.innerWidth);
      const h = Math.max(container.clientHeight, window.innerHeight);
      const nextPixelRatio = isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio);

      if (Math.abs(nextPixelRatio - activePixelRatio) > 1e-3) {
        activePixelRatio = nextPixelRatio;
        renderer.setPixelRatio(activePixelRatio);
        if (particleBundle) {
          particleBundle.material.uniforms.uPixelRatio.value = activePixelRatio;
          particleBundle.material.uniforms.uMaxPointSize.value =
            preset.maxParticleSize * activePixelRatio;
        }
      }

      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      backdropMat.uniforms.uResolution.value.set(w, h);
      updateResponsiveScale(true);
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(rafId);
      clearTimeout(syncTimerId);
      setUseFallback(true);
    };

    let renderFrameFn: ((now: number) => void) | null = null;
    let startMs = 0;
    let pausedAccumMs = 0;
    let hiddenAtMs = 0;
    let isTabHidden = document.visibilityState === 'hidden';
    let lastRenderTime = 0;

    if (webglActive && container) {
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: preset.antialias && !isSoftwareGl,
          alpha: false,
          powerPreference: preset.tier === 'low' ? 'default' : 'high-performance',
          stencil: false,
          depth: true,
        });

        const width = Math.max(container.clientWidth, window.innerWidth);
        const height = Math.max(container.clientHeight, window.innerHeight);
        activePixelRatio = isSoftwareGl
          ? 1
          : Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio);

        renderer.setPixelRatio(activePixelRatio);
        renderer.setSize(width, height);
        renderer.debug.checkShaderErrors = false;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.12;
        renderer.domElement.style.display = 'block';
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
        container.appendChild(renderer.domElement);

        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(
          introState.camFov,
          width / Math.max(height, 1),
          0.1,
          40
        );
        camera.position.set(introState.camX, introState.camY, introState.camZ);
        camera.lookAt(_lookTarget);

        // Lightweight procedural softbox environment for authentic metallic chrome reflections
        envRenderTarget = createStudioEnvironmentTarget(renderer);
        scene.environment = envRenderTarget.texture;

        // Tier-calibrated studio lighting rig
        const hemiLight = new THREE.HemisphereLight('#F1F0E8', '#090B0A', 0.48);
        scene.add(hemiLight);

        const keyLight = new THREE.DirectionalLight('#F7F6F0', preset.lightCount === 3 ? 2.05 : 1.85);
        keyLight.position.set(4.5, 5.2, 4.4);
        scene.add(keyLight);

        if (preset.lightCount >= 4) {
          const fillLight = new THREE.DirectionalLight('#929890', 0.72);
          fillLight.position.set(-4.6, 1.4, 3.2);
          scene.add(fillLight);
        }

        if (preset.lightCount === 5) {
          rimLight = new THREE.SpotLight('#B7E36B', 5.2, 16, 0.72, 0.85, 2);
          rimLight.position.set(-2.6, -1.5, -3.2);
          scene.add(rimLight);
        }

        specularSweepLight = new THREE.PointLight('#F1F0E8', preset.lightCount < 5 ? 3.8 : 3.4, 9, 2);
        specularSweepLight.position.set(-2.2, 1.2, 2.5);
        scene.add(specularSweepLight);

        // 1. Fullscreen Gravitational Lens + Volumetric Rays Backdrop
        backdropGeo = new THREE.PlaneGeometry(2, 2);
        backdropMat = createBackdropShaderMaterial(
          width,
          height,
          preset.shaderPrecision,
          preset.backdropRayDetail
        );
        const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
        backdropMesh.renderOrder = -10;
        backdropMesh.frustumCulled = false;
        scene.add(backdropMesh);

        // 2. Sculpted 3D Liquid Chrome Ribbons framing the central emblem
        ribbonsGroup = new THREE.Group();
        ribbonsGroup.position.set(0, 0.05, -0.35);
        scene.add(ribbonsGroup);

        const chromePts: THREE.Vector3[] = [];
        const chromeSteps = preset.tier === 'low' ? 32 : 42;
        for (let i = 0; i < chromeSteps; i++) {
          const t = (i / chromeSteps) * Math.PI * 2;
          const r = 1.68 + 0.24 * Math.cos(3 * t);
          chromePts.push(
            new THREE.Vector3(
              r * Math.cos(t) * 1.15,
              r * Math.sin(t) * 0.72 + 0.26 * Math.sin(2 * t),
              0.42 * Math.sin(3 * t + 0.4) - 0.18 * Math.cos(t)
            )
          );
        }
        chromeGeo = createIntroRibbonGeometry({
          points: chromePts,
          closed: true,
          tubularSegments: preset.chromeTubularSegments,
          radialSegments: preset.ribbonRadialSegments,
          width: 0.145,
          thickness: 0.032,
          widthVariation: 0.34,
          lobeFreq: 3,
          twistTurns: 1,
          twistOffset: 0.25,
        });
        chromeMat = preset.usePhysicalMaterials
          ? new THREE.MeshPhysicalMaterial({
              color: '#ECEDE8',
              metalness: 0.98,
              roughness: 0.075,
              anisotropy: 0.82,
              anisotropyRotation: 0.35,
              clearcoat: 0.95,
              clearcoatRoughness: 0.04,
              envMapIntensity: 1.65,
              transparent: true,
              opacity: 0,
            })
          : new THREE.MeshStandardMaterial({
              color: '#ECEDE8',
              metalness: 0.98,
              roughness: 0.08,
              envMapIntensity: 1.9,
              transparent: true,
              opacity: 0,
            });
        chromeRibbonMesh = new THREE.Mesh(chromeGeo, chromeMat);
        chromeRibbonMesh.renderOrder = 1;
        ribbonsGroup.add(chromeRibbonMesh);

        const obsPts: THREE.Vector3[] = [];
        const obsSteps = preset.tier === 'low' ? 28 : 38;
        for (let i = 0; i < obsSteps; i++) {
          const t = (i / obsSteps) * Math.PI * 2;
          const r = 1.52 + 0.2 * Math.sin(2 * t + 0.6);
          obsPts.push(
            new THREE.Vector3(
              r * Math.cos(-t + 0.8) * 1.08,
              r * Math.sin(-t + 0.8) * 0.78 + 0.22 * Math.cos(2 * t),
              0.38 * Math.cos(2 * t - 0.3)
            )
          );
        }
        obsidianGeo = createIntroRibbonGeometry({
          points: obsPts,
          closed: true,
          tubularSegments: preset.obsidianTubularSegments,
          radialSegments: preset.ribbonRadialSegments,
          width: 0.11,
          thickness: 0.026,
          widthVariation: 0.28,
          lobeFreq: 2,
          twistTurns: 1,
          twistOffset: 1.05,
        });
        obsidianMat = preset.useSecondaryPhysicalMaterials
          ? new THREE.MeshPhysicalMaterial({
              color: '#292F2A',
              metalness: 0.92,
              roughness: 0.24,
              clearcoat: 0.5,
              clearcoatRoughness: 0.14,
              envMapIntensity: 1.4,
              transparent: true,
              opacity: 0,
            })
          : new THREE.MeshStandardMaterial({
              color: '#292F2A',
              metalness: 0.92,
              roughness: 0.21,
              envMapIntensity: 1.65,
              transparent: true,
              opacity: 0,
            });
        obsidianRibbonMesh = new THREE.Mesh(obsidianGeo, obsidianMat);
        obsidianRibbonMesh.renderOrder = 1;
        ribbonsGroup.add(obsidianRibbonMesh);

        const filPts: THREE.Vector3[] = [];
        const filSteps = preset.tier === 'low' ? 26 : 36;
        for (let i = 0; i < filSteps; i++) {
          const t = (i / filSteps) * Math.PI * 2;
          const r = 1.42 + 0.16 * Math.cos(2 * t - 0.5);
          filPts.push(
            new THREE.Vector3(
              r * Math.cos(t + 0.45) * 1.12,
              r * Math.sin(t + 0.45) * 0.68 - 0.16 * Math.sin(3 * t),
              0.32 * Math.sin(2 * t + 0.3)
            )
          );
        }
        filamentGeo = createIntroRibbonGeometry({
          points: filPts,
          closed: true,
          tubularSegments: preset.filamentTubularSegments,
          radialSegments: preset.filamentRadialSegments,
          width: 0.032,
          thickness: 0.011,
          widthVariation: 0.22,
          lobeFreq: 3,
          twistTurns: 2,
          twistOffset: 0,
        });
        filamentMat = new THREE.MeshStandardMaterial({
          color: '#B7E36B',
          metalness: 0.82,
          roughness: 0.18,
          emissive: '#B7E36B',
          emissiveIntensity: 0.22,
          envMapIntensity: 1.25,
          transparent: true,
          opacity: 0,
        });
        filamentRibbonMesh = new THREE.Mesh(filamentGeo, filamentMat);
        filamentRibbonMesh.renderOrder = 1;
        ribbonsGroup.add(filamentRibbonMesh);

        // 3. Depth-Layered Floating Metallic Bokeh Particles
        particleBundle = createMetallicParticleField(
          preset.particleCount,
          activePixelRatio,
          preset.maxParticleSize,
          preset.shaderPrecision
        );
        particleBundle.points.renderOrder = 2;
        scene.add(particleBundle.points);

        // 4. Sculpted 3D Metallic FINORA Monogram (True 3D ribbons forming the brand mark)
        monogramBundle = createFinora3DMonogram(preset);
        scene.add(monogramBundle.group);

        // 5. Custom Geometric FINORA Wordmark beneath the 3D Symbol
        const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), preset.maxAnisotropy);
        logoTextures = createLogoTextures(maxAniso, preset.wordmarkWidth, preset.wordmarkHeight);
        wordmarkGeo = new THREE.PlaneGeometry(1.78, 0.356);
        wordmarkMat = createWordmarkShaderMaterial(logoTextures, preset.shaderPrecision);
        wordmarkMesh = new THREE.Mesh(wordmarkGeo, wordmarkMat);
        wordmarkMesh.renderOrder = 8;
        scene.add(wordmarkMesh);

        updateResponsiveScale(true);
        if (!isSoftwareGl && preset.tier !== 'low') {
          renderer.compile(scene, camera);
        }

        window.addEventListener('resize', handleResize);

        startMs = performance.now();
        let activeTargetFps = preset.targetFps;
        let minFrameIntervalMs = activeTargetFps >= 60 ? 14.5 : 1000 / activeTargetFps - 2;
        let slowFrameStreak = 0;

        const scheduleNextTick = () => {
          if (disposed || isTabHidden || !renderFrameFn) return;
          const useFenceBackpressure =
            isSoftwareGl || (preset.tier === 'medium' && activeTargetFps <= 30);
          if (useFenceBackpressure && renderer) {
            const gl = renderer.getContext() as WebGL2RenderingContext;
            const sync =
              typeof gl.fenceSync === 'function'
                ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
                : null;
            gl.flush();
            if (sync) {
              const poll = () => {
                if (disposed || isTabHidden) {
                  gl.deleteSync(sync);
                  return;
                }
                const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
                if (status === gl.UNSIGNALED) {
                  syncTimerId = window.setTimeout(poll, 5);
                } else {
                  gl.deleteSync(sync);
                  if (isSoftwareGl) {
                    syncTimerId = window.setTimeout(() => {
                      if (!disposed && !isTabHidden && renderFrameFn) {
                        renderFrameFn(performance.now());
                      }
                    }, 60);
                  } else {
                    rafId = requestAnimationFrame(renderFrameFn!);
                  }
                }
              };
              syncTimerId = window.setTimeout(poll, 5);
            } else {
              syncTimerId = window.setTimeout(() => {
                if (!disposed && !isTabHidden && renderFrameFn) {
                  renderFrameFn(performance.now());
                }
              }, isSoftwareGl ? 80 : 28);
            }
          } else {
            rafId = requestAnimationFrame(renderFrameFn);
          }
        };

        const renderFrame = (now: number) => {
          if (disposed || isTabHidden || !renderer || !scene || !camera) return;

          if (parseFloat(rootEl.style.opacity || '1') <= 0.015) {
            return;
          }

          if (!isSoftwareGl && lastRenderTime !== 0) {
            const elapsedSinceRender = now - lastRenderTime;
            if (elapsedSinceRender < minFrameIntervalMs) {
              rafId = requestAnimationFrame(renderFrame);
              return;
            }
            // Adaptive frame governor: if mid-range GPU drops frames consistently, step down to clean 30fps
            if (preset.tier === 'medium' && activeTargetFps > 30) {
              if (elapsedSinceRender > 26) {
                slowFrameStreak += 1;
                if (slowFrameStreak >= 3) {
                  activeTargetFps = 30;
                  minFrameIntervalMs = 31;
                }
              } else {
                slowFrameStreak = Math.max(0, slowFrameStreak - 1);
              }
            }
          }
          lastRenderTime = now;

          const t = (now - startMs - pausedAccumMs) / 1000;

          const camChanged =
            Math.abs(introState.camX - lastCamX) > 1e-4 ||
            Math.abs(introState.camY - lastCamY) > 1e-4 ||
            Math.abs(introState.camZ - lastCamZ) > 1e-4;

          if (camChanged) {
            camera.position.set(introState.camX, introState.camY, introState.camZ);
            camera.lookAt(_lookTarget);
            lastCamX = introState.camX;
            lastCamY = introState.camY;
            lastCamZ = introState.camZ;
          }

          if (Math.abs(camera.fov - introState.camFov) > 0.005) {
            camera.fov = introState.camFov;
            camera.updateProjectionMatrix();
          }

          if (backdropMat) {
            backdropMat.uniforms.uTime.value = t;
            backdropMat.uniforms.uAmbient.value = introState.ambient;
            backdropMat.uniforms.uRays.value = introState.rays;
            backdropMat.uniforms.uLens.value = introState.lens;
            backdropMat.uniforms.uPulse.value = introState.pulse;
            backdropMat.uniforms.uExpand.value = introState.expand;
            backdropMat.uniforms.uDissolve.value = introState.dissolve;
            backdropMat.uniforms.uCamOffset.value.set(introState.camX, introState.camY);
          }

          const ribbonsVisible = introState.ribbonOpacity > 0.002;
          if (ribbonsGroup && chromeMat && obsidianMat && filamentMat) {
            ribbonsGroup.visible = ribbonsVisible;
            if (ribbonsVisible) {
              ribbonsGroup.rotation.y = t * 0.14 - 0.18;
              ribbonsGroup.rotation.x = 0.24 + Math.sin(t * 0.45) * 0.05;
              ribbonsGroup.rotation.z = -0.1 + Math.cos(t * 0.38) * 0.04;
              ribbonsGroup.scale.setScalar(1.0 + introState.ribbonExpand * 0.48);

              if (chromeRibbonMesh) {
                chromeRibbonMesh.rotation.z = t * 0.08;
              }
              if (obsidianRibbonMesh) {
                obsidianRibbonMesh.rotation.y = -t * 0.1;
              }
              if (filamentRibbonMesh) {
                filamentRibbonMesh.rotation.x = t * 0.12;
              }

              const pulseGlow = Math.sin(introState.pulse * Math.PI);
              chromeMat.opacity = introState.ribbonOpacity * 0.96;
              obsidianMat.opacity = introState.ribbonOpacity * 0.92;
              filamentMat.opacity = introState.ribbonOpacity * 0.88;
              filamentMat.emissiveIntensity = 0.22 + pulseGlow * 0.85;
            }
          }

          if (specularSweepLight) {
            specularSweepLight.position.x = introState.silverSweep * 3.2;
            specularSweepLight.position.y = 0.9 + Math.sin(t * 0.9) * 0.3;
          }

          if (rimLight) {
            rimLight.intensity = 4.6 + Math.sin(introState.pulse * Math.PI) * 5.8;
          }

          if (particleBundle) {
            const particlesVisible = introState.particlesOpacity > 0.002;
            particleBundle.points.visible = particlesVisible;
            if (particlesVisible) {
              particleBundle.material.uniforms.uTime.value = t;
              particleBundle.material.uniforms.uOpacity.value = introState.particlesOpacity;
              particleBundle.material.uniforms.uPulse.value = introState.pulse;
            }
          }

          if (monogramBundle && wordmarkMesh && wordmarkMat) {
            updateResponsiveScale(false);

            monogramBundle.update({
              spineForm: introState.spineForm,
              crestForm: introState.crestForm,
              wingForm: introState.wingForm,
              ridgeReveal: introState.ridgeReveal,
              silverSweep: introState.silverSweep,
              limeSweep: introState.limeSweep,
              pulse: introState.pulse,
              dissolve: introState.dissolve,
              time: t,
            });

            if (camChanged) {
              _camTargetPos.set(
                camera.position.x * 0.35,
                camera.position.y * 0.35,
                camera.position.z
              );
              wordmarkMesh.lookAt(_camTargetPos);
            }

            wordmarkMesh.visible = introState.wordmarkReveal > 0.002;
            if (wordmarkMesh.visible) {
              wordmarkMat.uniforms.uWordmarkReveal.value = introState.wordmarkReveal;
              wordmarkMat.uniforms.uMetallicSweep.value = introState.metallicSweep;
              wordmarkMat.uniforms.uLimeSweep.value = introState.limeSweep;
              wordmarkMat.uniforms.uPulse.value = introState.pulse;
              wordmarkMat.uniforms.uDissolve.value = introState.dissolve;
            }
          }

          const renderStart = performance.now();
          renderer.render(scene, camera);
          const renderMs = performance.now() - renderStart;
          if (!isSoftwareGl && preset.tier === 'medium' && renderMs > 12 && activeTargetFps > 30) {
            activeTargetFps = 30;
            minFrameIntervalMs = 31;
          }
          scheduleNextTick();
        };

        renderFrameFn = renderFrame;

        if (!isTabHidden) {
          rafId = requestAnimationFrame(renderFrame);
        }
      } catch {
        webglActive = false;
        setUseFallback(true);
      }
    }

    let completed = false;
    const finishIntro = () => {
      if (completed || disposed) return;
      completed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(syncTimerId);
      clearTimeout(failsafeTimerId);
      onHandoffRef.current?.();
      onCompleteRef.current();
    };

    // Master GSAP Timeline: Choreographed multi-stage cinematic reveal -> focal pulse -> continuous handoff
    const tl = gsap.timeline({
      defaults: { ease: 'power3.out' },
      onComplete: finishIntro,
    });

    let remainingFailsafeMs = 5600;
    let failsafeStartedAt = performance.now();
    const armFailsafe = () => {
      clearTimeout(failsafeTimerId);
      failsafeStartedAt = performance.now();
      failsafeTimerId = window.setTimeout(() => {
        finishIntro();
      }, remainingFailsafeMs);
    };

    if (!isTabHidden) {
      armFailsafe();
    } else {
      hiddenAtMs = performance.now();
      tl.pause();
    }

    const handleVisibilityChange = () => {
      if (disposed || completed) return;
      const hidden = document.visibilityState === 'hidden';
      if (hidden === isTabHidden) return;
      isTabHidden = hidden;

      if (hidden) {
        hiddenAtMs = performance.now();
        cancelAnimationFrame(rafId);
        clearTimeout(syncTimerId);
        clearTimeout(failsafeTimerId);
        remainingFailsafeMs = Math.max(250, remainingFailsafeMs - (hiddenAtMs - failsafeStartedAt));
        tl.pause();
      } else {
        const now = performance.now();
        if (hiddenAtMs > 0) {
          pausedAccumMs += now - hiddenAtMs;
          hiddenAtMs = 0;
        }
        lastRenderTime = 0;
        tl.resume();
        armFailsafe();
        if (webglActive && renderFrameFn) {
          rafId = requestAnimationFrame(renderFrameFn);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (!webglActive) {
      if (
        fallbackWrapRef.current &&
        fallbackCrestRef.current &&
        fallbackWordmarkRef.current &&
        fallbackHairlineRef.current
      ) {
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
        tl.to({}, { duration: 1.8 })
          .call(() => onHandoffRef.current?.())
          .to(rootEl, { opacity: 0, duration: 0.65, ease: 'power2.inOut' });
      }
    } else {
      // STAGE 1 — Atmospheric Opening: nearly black screen, silver light reflection & metallic particles
      tl.to(introState, { ambient: 1, rays: 0.85, duration: 0.95, ease: 'sine.inOut' }, 0.05)
        .to(introState, { particlesOpacity: 0.95, duration: 1.2, ease: 'power2.out' }, 0.14)
        // STAGE 2 — Symbol Formation: metallic ribbons emerge, curve and assemble the 3D monogram
        .to(
          introState,
          {
            camX: 0,
            camY: 0.02,
            camZ: 4.35,
            camFov: 35.5,
            duration: 1.65,
            ease: 'power2.inOut',
          },
          0.32
        )
        .to(introState, { lens: 0.95, duration: 1.35, ease: 'power2.inOut' }, 0.35)
        .to(introState, { spineForm: 1, duration: 0.88, ease: 'power2.out' }, 0.42)
        .to(introState, { crestForm: 1, duration: 1.15, ease: 'power2.inOut' }, 0.56)
        .to(introState, { wingForm: 1, duration: 1.02, ease: 'power3.out' }, 0.95)
        .to(introState, { silverSweep: 1.35, duration: 1.4, ease: 'sine.inOut' }, 0.85)
        .to(introState, { ribbonOpacity: 0.92, duration: 1.35, ease: 'power2.out' }, 0.72)
        // STAGE 3 — Wordmark Reveal: FINORA appears beneath symbol + silver light sweep across letters
        .to(introState, { wordmarkReveal: 1, duration: 0.9, ease: 'power3.out' }, 1.68)
        .to(introState, { metallicSweep: 1.05, duration: 1.25, ease: 'sine.inOut' }, 1.72)
        // STAGE 4 — Cinematic Finish: restrained #B7E36B highlight passes across symbol & camera pulls back
        .to(introState, { ridgeReveal: 1, duration: 0.75, ease: 'power2.out' }, 2.35)
        .to(introState, { limeSweep: 1.35, duration: 0.95, ease: 'sine.inOut' }, 2.42)
        .to(introState, { pulse: 1, duration: 0.58, ease: 'sine.inOut' }, 2.52)
        .to(introState, { pulse: 0, duration: 0.55, ease: 'sine.out' }, 3.1)
        .to(
          introState,
          {
            camZ: 5.55,
            camFov: 38.5,
            duration: 1.45,
            ease: 'power2.inOut',
          },
          2.65
        )
        // Seamless Handoff into FINORA Dashboard
        .call(() => onHandoffRef.current?.(), undefined, 3.3)
        .to(
          introState,
          {
            expand: 1,
            dissolve: 1,
            ribbonExpand: 1,
            ribbonOpacity: 0,
            particlesOpacity: 0,
            duration: 1.0,
            ease: 'power2.inOut',
          },
          3.3
        )
        .to(rootEl, { opacity: 0, duration: 0.85, ease: 'power2.inOut' }, 3.45);
    }

    if (skipBtnRef.current) {
      gsap.fromTo(
        skipBtnRef.current,
        { opacity: 0, y: 6 },
        { opacity: 0.75, y: 0, duration: 0.55, delay: 0.35, ease: 'power2.out' }
      );
    }

    let skipped = false;
    skipActionRef.current = () => {
      if (skipped || disposed) return;
      skipped = true;
      tl.kill();
      onHandoffRef.current?.();
      gsap.to(introState, {
        expand: 1,
        dissolve: 1,
        ribbonOpacity: 0,
        particlesOpacity: 0,
        duration: 0.45,
        ease: 'power2.inOut',
      });
      gsap.to(rootEl, {
        opacity: 0,
        duration: 0.48,
        ease: 'power2.inOut',
        onComplete: finishIntro,
      });
    };

    return () => {
      disposed = true;
      tl.kill();
      gsap.killTweensOf(introState);
      gsap.killTweensOf(rootEl);
      if (skipBtnRef.current) {
        gsap.killTweensOf(skipBtnRef.current);
      }
      cancelAnimationFrame(rafId);
      clearTimeout(syncTimerId);
      clearTimeout(failsafeTimerId);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibilityChange);

      if (logoTextures) {
        logoTextures.wordmarkTex.dispose();
      }
      if (monogramBundle) {
        for (const g of monogramBundle.geometries) g.dispose();
        for (const m of monogramBundle.materials) m.dispose();
      }
      backdropGeo?.dispose();
      backdropMat?.dispose();
      wordmarkGeo?.dispose();
      wordmarkMat?.dispose();
      chromeGeo?.dispose();
      obsidianGeo?.dispose();
      filamentGeo?.dispose();
      chromeMat?.dispose();
      obsidianMat?.dispose();
      filamentMat?.dispose();
      particleBundle?.geometry.dispose();
      particleBundle?.material.dispose();
      envRenderTarget?.dispose();

      if (scene) {
        scene.environment = null;
        scene.clear();
      }

      if (renderer) {
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.renderLists?.dispose?.();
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

      {/* 3D WebGL Scene: Volumetric Rays, Gravitational Lens, Liquid Chrome Ribbons, Bokeh Particles & Integrated Logo */}
      <div ref={mountRef} className="absolute inset-0 pointer-events-none" />

      {/* Accessible Reduced-Motion / Zero-WebGL Fallback */}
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

            <div ref={fallbackWordmarkRef} className="mt-5">
              <FinoraWordmark className="h-6 sm:h-7 w-auto" />
            </div>

            <div
              ref={fallbackHairlineRef}
              className="mt-3 h-px w-24 bg-gradient-to-r from-transparent via-[#B7E36B] to-transparent origin-center"
            />
          </div>
        </>
      )}

      {/* Subtle Skip Control (non-obtrusive, fades in softly) */}
      <button
        ref={skipBtnRef}
        type="button"
        onClick={() => skipActionRef.current?.()}
        className="fixed bottom-6 right-6 z-20 min-h-[40px] px-3 py-2 text-xs font-medium text-[#929890] hover:text-[#F1F0E8] transition-colors cursor-pointer opacity-0"
      >
        Skip Intro
      </button>
    </div>
  );
}
