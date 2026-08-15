"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

export type NeuralCoreMode = "IDLE" | "SCANNING" | "EVALUATING" | "RESEARCHING" | "PUBLISHING";

interface ThreeNeuralCoreProps {
  status?: string;
  isProcessing?: boolean;
  className?: string;
  interactiveModeControl?: boolean;
}

export default function ThreeNeuralCore({
  status = "idle",
  isProcessing = false,
  className = "w-full h-full min-h-[220px]",
  interactiveModeControl = false,
}: ThreeNeuralCoreProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mouseRef = useRef({ x: 0, y: 0, targetX: 0, targetY: 0 });
  const [activeMode, setActiveMode] = useState<NeuralCoreMode>(
    isProcessing ? "SCANNING" : "IDLE"
  );

  // Sync mode with props if not manually overridden
  useEffect(() => {
    if (isProcessing) {
      setActiveMode("SCANNING");
    } else {
      const lower = (status || "").toLowerCase();
      if (lower.includes("research")) setActiveMode("RESEARCHING");
      else if (lower.includes("evaluat") || lower.includes("think")) setActiveMode("EVALUATING");
      else if (lower.includes("publish")) setActiveMode("PUBLISHING");
      else if (lower.includes("scan") || lower.includes("discover")) setActiveMode("SCANNING");
      else setActiveMode("IDLE");
    }
  }, [isProcessing, status]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || 300;
    const height = container.clientHeight || 240;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    camera.position.z = 5.2;

    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.replaceChildren(renderer.domElement);

    // Group for mouse rotation
    const neuralGroup = new THREE.Group();
    scene.add(neuralGroup);

    // 1. Core Particle Sphere (Neural Nodes)
    const particleCount = 360;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    const colors = new Float32Array(particleCount * 3);
    const originalPositions = new Float32Array(particleCount * 3);
    const velocities = new Float32Array(particleCount * 3);

    const cyanColor = new THREE.Color("#00f2fe");
    const cobaltColor = new THREE.Color("#0080ff");
    const amberColor = new THREE.Color("#ffb703");
    const emeraldColor = new THREE.Color("#10b981");
    const crimsonColor = new THREE.Color("#f43f5e");
    const violetColor = new THREE.Color("#c084fc");

    for (let i = 0; i < particleCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * 2.0 * Math.PI;
      const phi = Math.acos(2.0 * v - 1.0);
      const r = 1.6 + (Math.random() - 0.5) * 0.45;

      const x = r * Math.sin(phi) * Math.cos(theta);
      const y = r * Math.sin(phi) * Math.sin(theta);
      const z = r * Math.cos(phi);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      originalPositions[i * 3] = x;
      originalPositions[i * 3 + 1] = y;
      originalPositions[i * 3 + 2] = z;

      velocities[i * 3] = (Math.random() - 0.5) * 0.02;
      velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.02;
      velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.02;

      // Initial color assignment based on mode
      let c = cyanColor;
      if (activeMode === "RESEARCHING") c = amberColor;
      else if (activeMode === "EVALUATING") c = violetColor;
      else if (activeMode === "PUBLISHING") c = emeraldColor;
      else if (activeMode === "SCANNING") c = cobaltColor;

      const mixFactor = Math.random();
      const finalColor = c.clone().lerp(cyanColor, mixFactor * 0.5);

      colors[i * 3] = finalColor.r;
      colors[i * 3 + 1] = finalColor.g;
      colors[i * 3 + 2] = finalColor.b;
    }

    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const particleMaterial = new THREE.PointsMaterial({
      size: 0.048,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
    });

    const particleSystem = new THREE.Points(geometry, particleMaterial);
    neuralGroup.add(particleSystem);

    // 2. Synaptic Wireframe Shell
    const icosaGeometry = new THREE.IcosahedronGeometry(1.6, 2);
    const wireColor =
      activeMode === "PUBLISHING"
        ? 0x10b981
        : activeMode === "RESEARCHING"
        ? 0xffb703
        : activeMode === "EVALUATING"
        ? 0xc084fc
        : 0x00f2fe;

    const wireMaterial = new THREE.MeshBasicMaterial({
      color: wireColor,
      wireframe: true,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
    });
    const icosaMesh = new THREE.Mesh(icosaGeometry, wireMaterial);
    neuralGroup.add(icosaMesh);

    // 3. Orbital Radar Rings
    const ringGroup = new THREE.Group();
    neuralGroup.add(ringGroup);

    const ringGeometry1 = new THREE.TorusGeometry(2.35, 0.014, 16, 120);
    const ringMaterial1 = new THREE.MeshBasicMaterial({
      color: wireColor,
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
    });
    const ring1 = new THREE.Mesh(ringGeometry1, ringMaterial1);
    ring1.rotation.x = Math.PI / 3;
    ringGroup.add(ring1);

    const ringGeometry2 = new THREE.TorusGeometry(2.1, 0.012, 16, 120);
    const ringMaterial2 = new THREE.MeshBasicMaterial({
      color: 0x0080ff,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
    });
    const ring2 = new THREE.Mesh(ringGeometry2, ringMaterial2);
    ring2.rotation.y = Math.PI / 4;
    ring2.rotation.x = -Math.PI / 6;
    ringGroup.add(ring2);

    // 4. Central Bioluminescent Core Glow
    const coreGeometry = new THREE.SphereGeometry(0.55, 32, 32);
    const coreMaterial = new THREE.MeshBasicMaterial({
      color: wireColor,
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
    });
    const coreMesh = new THREE.Mesh(coreGeometry, coreMaterial);
    neuralGroup.add(coreMesh);

    // Mouse Parallax
    const handleMouseMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      mouseRef.current.targetX = x * 0.5;
      mouseRef.current.targetY = y * 0.5;
    };

    window.addEventListener("mousemove", handleMouseMove);

    // Resize Observer
    const handleResize = () => {
      if (!container) return;
      const newWidth = container.clientWidth;
      const newHeight = container.clientHeight;
      camera.aspect = newWidth / newHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(newWidth, newHeight);
    };

    window.addEventListener("resize", handleResize);

    // Animation Loop
    let animationFrameId: number;
    const clock = new THREE.Clock();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const elapsedTime = clock.getElapsedTime();

      // Dynamics calculated based on activeMode
      let speedMultiplier = 0.8;
      let pulseMultiplier = 0.08;
      let particleEffectType = "breathe";

      if (activeMode === "SCANNING") {
        speedMultiplier = 2.8;
        pulseMultiplier = 0.2;
        particleEffectType = "radar";
      } else if (activeMode === "EVALUATING") {
        speedMultiplier = 1.8;
        pulseMultiplier = 0.25;
        particleEffectType = "synaptic_pulse";
      } else if (activeMode === "RESEARCHING") {
        speedMultiplier = 2.2;
        pulseMultiplier = 0.15;
        particleEffectType = "vortex";
      } else if (activeMode === "PUBLISHING") {
        speedMultiplier = 3.2;
        pulseMultiplier = 0.4;
        particleEffectType = "shockwave";
      }

      // Mouse damping
      mouseRef.current.x += (mouseRef.current.targetX - mouseRef.current.x) * 0.05;
      mouseRef.current.y += (mouseRef.current.targetY - mouseRef.current.y) * 0.05;

      neuralGroup.rotation.y = elapsedTime * 0.25 * speedMultiplier + mouseRef.current.x;
      neuralGroup.rotation.x = Math.sin(elapsedTime * 0.15) * 0.15 + mouseRef.current.y;

      const pulseIntensity = 1.0 + Math.sin(elapsedTime * 2 * speedMultiplier) * pulseMultiplier;
      icosaMesh.rotation.y = -elapsedTime * 0.2 * speedMultiplier;
      icosaMesh.scale.set(pulseIntensity, pulseIntensity, pulseIntensity);

      ring1.rotation.z = elapsedTime * 0.35 * speedMultiplier;
      ring2.rotation.z = -elapsedTime * 0.45 * speedMultiplier;

      coreMesh.scale.set(
        0.85 + Math.sin(elapsedTime * 3 * speedMultiplier) * 0.2,
        0.85 + Math.sin(elapsedTime * 3 * speedMultiplier) * 0.2,
        0.85 + Math.sin(elapsedTime * 3 * speedMultiplier) * 0.2
      );

      // Dynamic Particle Deformation based on Mode
      const posAttr = geometry.attributes.position as THREE.BufferAttribute;
      const posArray = posAttr.array as Float32Array;

      for (let i = 0; i < particleCount; i++) {
        const ox = originalPositions[i * 3];
        const oy = originalPositions[i * 3 + 1];
        const oz = originalPositions[i * 3 + 2];

        if (particleEffectType === "radar") {
          // Accelerated expanding waves
          const wave = Math.sin(elapsedTime * 6 - i * 0.05) * 0.15;
          posArray[i * 3] = ox * (1 + wave);
          posArray[i * 3 + 1] = oy * (1 + wave);
          posArray[i * 3 + 2] = oz * (1 + wave);
        } else if (particleEffectType === "vortex") {
          // Inward data vortex
          const vortexFactor = Math.sin(elapsedTime * 4 + i) * 0.25;
          posArray[i * 3] = ox * (0.8 + vortexFactor * 0.3);
          posArray[i * 3 + 1] = oy * (0.8 + vortexFactor * 0.3);
          posArray[i * 3 + 2] = oz * (0.8 + vortexFactor * 0.3);
        } else if (particleEffectType === "shockwave") {
          // Radiant burst
          const burst = Math.abs(Math.sin(elapsedTime * 5)) * 0.35;
          posArray[i * 3] = ox * (1.1 + burst);
          posArray[i * 3 + 1] = oy * (1.1 + burst);
          posArray[i * 3 + 2] = oz * (1.1 + burst);
        } else if (particleEffectType === "synaptic_pulse") {
          // Electric trails
          const electricNoise = Math.sin(elapsedTime * 10 + i * 2) * 0.09;
          posArray[i * 3] = ox * (1 + electricNoise);
          posArray[i * 3 + 1] = oy * (1 + electricNoise);
          posArray[i * 3 + 2] = oz * (1 + electricNoise);
        } else {
          // Idle breathing
          posArray[i * 3] = ox * pulseIntensity;
          posArray[i * 3 + 1] = oy * pulseIntensity;
          posArray[i * 3 + 2] = oz * pulseIntensity;
        }
      }
      posAttr.needsUpdate = true;

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("resize", handleResize);
      renderer.dispose();
      geometry.dispose();
      particleMaterial.dispose();
      icosaGeometry.dispose();
      wireMaterial.dispose();
      ringGeometry1.dispose();
      ringMaterial1.dispose();
      ringGeometry2.dispose();
      ringMaterial2.dispose();
      coreGeometry.dispose();
      coreMaterial.dispose();
    };
  }, [activeMode]);

  return (
    <div className={`relative flex items-center justify-center overflow-hidden ${className}`}>
      <div ref={containerRef} className="w-full h-full" />
      {/* State Glow Aura */}
      <div
        className={`absolute inset-0 pointer-events-none transition-opacity duration-700 ${
          activeMode !== "IDLE" ? "opacity-100" : "opacity-40"
        }`}
        style={{
          background:
            activeMode === "PUBLISHING"
              ? "radial-gradient(circle at center, rgba(16, 185, 129, 0.25) 0%, transparent 65%)"
              : activeMode === "RESEARCHING"
              ? "radial-gradient(circle at center, rgba(255, 183, 3, 0.22) 0%, transparent 65%)"
              : activeMode === "EVALUATING"
              ? "radial-gradient(circle at center, rgba(192, 132, 252, 0.22) 0%, transparent 65%)"
              : activeMode === "SCANNING"
              ? "radial-gradient(circle at center, rgba(0, 128, 255, 0.22) 0%, transparent 65%)"
              : "radial-gradient(circle at center, rgba(0, 242, 254, 0.08) 0%, transparent 55%)",
        }}
      />

      {/* Interactive Mode Badges (if enabled) */}
      {interactiveModeControl && (
        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-center gap-1.5 z-10">
          {(["IDLE", "SCANNING", "EVALUATING", "RESEARCHING", "PUBLISHING"] as NeuralCoreMode[]).map(
            (m) => (
              <button
                key={m}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveMode(m);
                }}
                className={`px-2 py-0.5 rounded text-[0.62rem] font-mono transition-all ${
                  activeMode === m
                    ? "bg-cyan-500 text-black font-bold shadow-[0_0_10px_rgba(0,242,254,0.5)]"
                    : "bg-black/60 text-zinc-400 hover:text-white border border-white/10"
                }`}
              >
                {m}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}
