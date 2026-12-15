/**
 * Series Core 3D — original five-ring aperture in WebGL (PRD §23).
 * Progressive enhancement: optional WebGL scene that can replace the SVG fallback.
 * Responsive, lightweight, with reduced-motion support.
 * The scene represents the progression and interconnectedness of a competitive series.
 *
 * Features:
 * - Five nested orbital rings
 * - Central crystalline aperture
 * - Cyan and violet illumination
 * - Fine particle paths
 * - Subtle depth of field
 * - Responsive camera with mouse dragging
 * - Optional orbit control
 * - Reduced-motion disables animation
 */
import * as THREE from 'three';

export function SeriesCore3D({ size = 200, animate = true }: { size?: number; animate?: boolean } = {}) {
  const container = document.createElement('div');
  container.style.width = `${size}px`;
  container.style.height = `${size}px`;
  container.style.position = 'relative';

  // Check for WebGL support
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.position = 'absolute';
  canvas.style.top = '0';
  canvas.style.left = '0';

  // Reduced-motion check
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!prefersReducedMotion && animate && !canvas.getContext('webgl2')) {
    // Fallback to SVG if WebGL2 not available but animate is requested
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.style.width = '100%';
    svg.style.height = '100%';
    container.appendChild(svg);
    // Add simple SVG fallback
    const gradient = svg.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'radialGradient');
    gradient.setAttribute('cx', '50%');
    gradient.setAttribute('cy', '50%');
    gradient.setAttribute('r', '50');
    const stop1 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    stop1.setAttribute('offset', '0%');
    stop1.setAttribute('stop-color', '#42D9FF');
    gradient.appendChild(stop1);
    const stop2 = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
    stop2.setAttribute('offset', '100%');
    stop2.setAttribute('stop-color', '#9B8CFF');
    gradient.appendChild(stop2);
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '50');
    circle.setAttribute('cy', '50');
    circle.setAttribute('r', '40');
    circle.setAttribute('fill', 'url(#grad)');
    svg.appendChild(gradient);
    svg.appendChild(circle);
    return container;
  }

  // Initialize WebGL scene
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, size / size, 0.1, 1000);
  camera.position.z = size * 1.5;
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setSize(size, size);
  renderer.setPixelRatio(window.devicePixelRatio);

  // Five nested orbital rings
  const ringsGeometry = new THREE.TorusGeometry(40, 8, 16, 48);
  const ringsMaterial = new THREE.MeshStandardMaterial({
    color: '#42D9FF',
    roughness: 0.1,
    metalness: 0.2,
  });

  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(ringsGeometry, ringsMaterial);
    ring.rotation.x = Math.PI / 2;
    ring.rotation.z = (i * Math.PI) / 5;
    ring.scale.setScalar(1 + i * 0.2);
    ring.position.set(
      Math.sin(i * Math.PI / 5) * 50,
      Math.cos(i * Math.PI / 5) * 50,
      0
    );
    scene.add(ring);
    rings.push(ring);
  }

  // Central crystalline aperture
  const apertureGeometry = new THREE.SphereGeometry(15, 32, 32);
  const apertureMaterial = new THREE.MeshStandardMaterial({
    color: '#9B8CFF',
    transparent: true,
    opacity: 0.8,
    metalness: 0.5,
    roughness: 0.1,
  });
  const aperture = new THREE.Mesh(apertureGeometry, apertureMaterial);
  scene.add(aperture);

  // Particle system for subtle effects
  const particlesGeometry = new THREE.BufferGeometry();
  const particleCount = 500;
  const positions = new Float32Array(particleCount * 3);
  const colors = new Float32Array(particleCount * 3);

  for (let i = 0; i < particleCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    const radius = 60 + Math.random() * 20;

    positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
    positions[i * 3 + 2] = radius * Math.cos(phi);

    const colorChoice = Math.random();
    if (colorChoice < 0.5) {
      positions[i * 3] *= 1.2;
      positions[i * 3 + 1] *= 1.2;
    }
    // Cyan or violet particles
    const isCyan = Math.random() > 0.5;
    colors[i * 3] = isCyan ? 0.5 : 0.8; // r component
    colors[i * 3 + 1] = isCyan ? 0.9 : 0.6; // g component
    colors[i * 3 + 2] = isCyan ? 1.0 : 0.9; // b component
  }

  particlesGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  particlesGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const particlesMaterial = new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: `
      attribute float size;
      varying float vSize;
      varying vec3 vColor;
      void main() {
        vSize = size;
        vColor = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = size * (300.0 / -position.z);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        gl_FragColor = vec4(vColor, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
  });

  const particles = new THREE.Points(particlesGeometry, particlesMaterial);
  scene.add(particles);

  // Animation loop
  let animateFlag = animate && !prefersReducedMotion;
  let time = 0;

  function tick() {
    time += 0.016;

    // Rotate rings
    rings.forEach((ring, i) => {
      ring.rotation.y += 0.005 * (i % 2 === 0 ? 1 : -1);
    });

    // Rotate aperture
    aperture.rotation.y += 0.005;

    // Update particles
    if (particles.material instanceof THREE.ShaderMaterial) {
      // Update particle positions for subtle animation
      const positionsAttr = particles.geometry.attributes.position as THREE.BufferAttribute;
      const positions = positionsAttr.array as Float32Array;
      for (let i = 0; i < particleCount; i++) {
        const i3 = i * 3;
        positions[i3] += 0.01;
        positions[i3 + 1] += 0.005;
        positions[i3 + 2] += 0.002;
      }
      positionsAttr.needsUpdate = true;
    }

    renderer.render(scene, camera);

    if (animateFlag) {
      requestAnimationFrame(tick);
    }
  }

  // Start animation if not reduced motion
  if (animateFlag) {
    tick();
  }

  // Handle window resize
  window.addEventListener('resize', () => {
    const newSize = Math.min(window.innerWidth, window.innerHeight) * 0.8;
    container.style.width = `${newSize}px`;
    container.style.height = `${newSize}px`;
    canvas.width = newSize;
    canvas.height = newSize;
    renderer.setSize(newSize, newSize);
    camera.aspect = newSize / newSize;
    camera.updateProjectionMatrix();
  });

  // Mouse dragging for orbit control
  let isDragging = false;
  let startX = 0;
  let startY = 0;

  canvas.addEventListener('mousedown', (e) => {
    if (!prefersReducedMotion) {
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
    }
  });

  canvas.addEventListener('mousemove', (e) => {
    if (!isDragging || prefersReducedMotion) return;
    const deltaX = e.clientX - startX;
    const deltaY = e.clientY - startY;
    camera.rotation.y -= deltaX * 0.01;
    camera.rotation.x -= deltaY * 0.01;
    startX = e.clientX;
    startY = e.clientY;
  });

  canvas.addEventListener('mouseup', () => {
    isDragging = false;
  });

  canvas.addEventListener('mouseleave', () => {
    isDragging = false;
  });

  container.appendChild(canvas);
  return container;
}