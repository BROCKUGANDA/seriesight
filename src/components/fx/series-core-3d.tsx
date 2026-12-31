"use client";

/**
 * Series Core 3D — original five-ring aperture rendered with the installed
 * Three.js dependency. The component owns its WebGL lifecycle and reports
 * failures so the caller can render the SVG fallback.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";

export interface SeriesCore3DProps {
  size?: number;
  className?: string;
  animate?: boolean;
  onFallback?: () => void;
}

export function SeriesCore3D({ size = 200, className, animate = true, onFallback }: SeriesCore3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const fallbackRef = useRef(onFallback);
  const dimension = Math.max(1, size);

  useEffect(() => {
    fallbackRef.current = onFallback;
  }, [onFallback]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    let renderer: THREE.WebGLRenderer | null = null;
    let frame = 0;
    let observer: IntersectionObserver | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let visibleByObserver = true;
    let cancelled = false;
    let cleanup = () => {};

    try {
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
      camera.position.set(0, 0, 7.5);

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(dimension, dimension, false);
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.setAttribute("aria-hidden", "true");
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";
      mount.appendChild(renderer.domElement);

      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const shouldAnimate = animate && !reducedMotion;

      const ringGroup = new THREE.Group();
      const ringGeometry = new THREE.TorusGeometry(1.55, 0.045, 16, 64);
      const ringMaterials = [0x45e6ff, 0x2f6bff, 0xa77bff, 0x45e6ff, 0xa77bff].map(
        (color, index) =>
          new THREE.MeshStandardMaterial({
            color,
            roughness: 0.28,
            metalness: 0.45,
            transparent: true,
            opacity: 0.52 + index * 0.09,
          }),
      );
      for (let index = 0; index < 5; index += 1) {
        const ring = new THREE.Mesh(ringGeometry, ringMaterials[index]);
        ring.rotation.x = Math.PI / 2.35;
        ring.rotation.z = (index * Math.PI) / 5;
        ring.scale.setScalar(0.58 + index * 0.17);
        ring.position.y = (index - 2) * 0.08;
        ringGroup.add(ring);
      }
      scene.add(ringGroup);

      const apertureGeometry = new THREE.OctahedronGeometry(0.62, 0);
      const apertureMaterial = new THREE.MeshStandardMaterial({
        color: 0xa77bff,
        roughness: 0.16,
        metalness: 0.62,
        transparent: true,
        opacity: 0.88,
      });
      const aperture = new THREE.Mesh(apertureGeometry, apertureMaterial);
      scene.add(aperture);

      const particleGeometry = new THREE.BufferGeometry();
      const particleCount = 180;
      const positions = new Float32Array(particleCount * 3);
      for (let index = 0; index < particleCount; index += 1) {
        const theta = index * 2.399963229728653;
        const radius = 1.9 + (index % 9) * 0.08;
        positions[index * 3] = Math.cos(theta) * radius;
        positions[index * 3 + 1] = Math.sin(theta * 1.7) * radius * 0.45;
        positions[index * 3 + 2] = Math.sin(theta) * radius * 0.55;
      }
      particleGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const particleMaterial = new THREE.PointsMaterial({
        color: 0x45e6ff,
        size: 0.026,
        transparent: true,
        opacity: 0.68,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const particles = new THREE.Points(particleGeometry, particleMaterial);
      scene.add(particles);

      scene.add(new THREE.AmbientLight(0xffffff, 0.6));
      const cyanLight = new THREE.PointLight(0x45e6ff, 2.4, 20);
      cyanLight.position.set(4, 3, 5);
      scene.add(cyanLight);
      const violetLight = new THREE.PointLight(0xa77bff, 2.2, 20);
      violetLight.position.set(-4, -2, 4);
      scene.add(violetLight);

      const clock = new THREE.Clock();
      let pointerX = 0;
      let pointerY = 0;
      let targetX = 0;
      let targetY = 0;
      const onPointerMove = (event: PointerEvent) => {
        if (!shouldAnimate) return;
        const rect = mount.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
        targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
      };
      const onPointerLeave = () => {
        targetX = 0;
        targetY = 0;
      };
      mount.addEventListener("pointermove", onPointerMove);
      mount.addEventListener("pointerleave", onPointerLeave);
      const render = () => {
        if (cancelled || !renderer) return;
        const elapsed = clock.getElapsedTime();
        if (shouldAnimate) {
          ringGroup.rotation.y = elapsed * 0.18;
          ringGroup.rotation.x = Math.sin(elapsed * 0.22) * 0.08;
          aperture.rotation.y = elapsed * 0.42;
          aperture.rotation.x = elapsed * 0.18;
          particles.rotation.y = elapsed * 0.05;
          pointerX += (targetX - pointerX) * 0.08;
          pointerY += (targetY - pointerY) * 0.08;
          camera.position.x = pointerX * 0.55;
          camera.position.y = -pointerY * 0.35;
          camera.lookAt(0, 0, 0);
        }
        renderer.render(scene, camera);
      };

      const isVisible = () => !document.hidden && visibleByObserver;
      const stop = () => {
        if (frame) {
          cancelAnimationFrame(frame);
          frame = 0;
        }
      };
      const tick = () => {
        if (cancelled) return;
        if (!isVisible()) {
          stop();
          return;
        }
        render();
        if (shouldAnimate) frame = requestAnimationFrame(tick);
      };

      if (shouldAnimate) {
        frame = requestAnimationFrame(tick);
      } else {
        render();
      }

      const onVisibilityChange = () => {
        if (!shouldAnimate) return;
        if (isVisible()) {
          if (!frame) frame = requestAnimationFrame(tick);
        } else {
          stop();
        }
      };
      document.addEventListener("visibilitychange", onVisibilityChange);

      if (typeof IntersectionObserver !== "undefined") {
        observer = new IntersectionObserver(
          (entries) => {
            visibleByObserver = entries[0]?.isIntersecting ?? true;
            onVisibilityChange();
          },
          { threshold: 0.05 },
        );
        observer.observe(mount);
      }

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => {
          if (!renderer) return;
          const width = Math.max(1, Math.round(mount.clientWidth || dimension));
          renderer.setSize(width, width, false);
          camera.aspect = 1;
          camera.updateProjectionMatrix();
          render();
        });
        resizeObserver.observe(mount);
      }

      cleanup = () => {
        cancelled = true;
        stop();
        document.removeEventListener("visibilitychange", onVisibilityChange);
        mount.removeEventListener("pointermove", onPointerMove);
        mount.removeEventListener("pointerleave", onPointerLeave);
        observer?.disconnect();
        resizeObserver?.disconnect();
        ringGeometry.dispose();
        ringMaterials.forEach((material) => material.dispose());
        apertureGeometry.dispose();
        apertureMaterial.dispose();
        particleGeometry.dispose();
        particleMaterial.dispose();
        if (renderer) {
          renderer.dispose();
          if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
        }
      };
      return cleanup;
    } catch {
      renderer?.dispose();
      if (renderer && renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
      fallbackRef.current?.();
      return;
    }
  }, [dimension, animate]);

  return (
    <div
      ref={mountRef}
      className={className}
      style={{ width: dimension, height: dimension }}
      aria-hidden="true"
    />
  );
}
