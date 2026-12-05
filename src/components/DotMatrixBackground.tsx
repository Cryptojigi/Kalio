"use client";

import React, { useEffect, useRef } from "react";

const BUCKET_COLORS = [
  "rgba(120, 142, 132, 0.11)",
  "rgba(98, 148, 128, 0.17)",
  "rgba(64, 162, 126, 0.24)",
  "rgba(28, 178, 128, 0.32)",
  "rgba(16, 185, 129, 0.40)",
  "rgba(52, 211, 153, 0.48)",
  "rgba(110, 231, 183, 0.58)",
] as const;

export function DotMatrixBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let step = width < 768 ? 7 : 6;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      step = width < 768 ? 7 : 6;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    let pointerX = width * 0.5;
    let pointerY = height * 0.5;
    let pointerStrength = 0;
    let lastPointerTime = 0;

    const onPointerMove = (e: PointerEvent) => {
      pointerX = e.clientX;
      pointerY = e.clientY;
      pointerStrength = 1;
      lastPointerTime = performance.now();
    };

    const onPointerLeave = () => {
      lastPointerTime = 0;
    };

    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });

    // Pre-allocated flat [x0, y0, x1, y1, ...] buckets to avoid GC pressure per frame
    const buckets: number[][] = Array.from({ length: BUCKET_COLORS.length }, () => []);

    let rafId = 0;
    let paused = document.hidden;
    const startMs = performance.now();

    const drawFrame = (nowMs: number) => {
      if (paused) return;

      const t = (nowMs - startMs) * 0.001;

      if (lastPointerTime > 0 && nowMs - lastPointerTime > 1200) {
        pointerStrength = Math.max(0, pointerStrength - 0.025);
      } else if (lastPointerTime === 0 && pointerStrength > 0) {
        pointerStrength = Math.max(0, pointerStrength - 0.04);
      }

      const pointerActive = pointerStrength > 0.01;
      const maxDim = Math.max(width, height, 1);

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < buckets.length; i++) {
        buckets[i].length = 0;
      }

      for (let y = 2; y < height; y += step) {
        const ny = y / Math.max(height, 1);
        const phaseShiftY = 0.75 * Math.sin(ny * 2.4 - t * 0.27);
        const w1Base = ny * 2.1 - t * 0.42 + phaseShiftY;
        const w2Base = -ny * 2.9 + t * 0.31;
        const w3Base = ny * 5.6 - t * 0.62;
        const dyNorm = pointerActive ? (y - pointerY) / maxDim : 0;
        const dySq = dyNorm * dyNorm;

        for (let x = 2; x < width; x += step) {
          const nx = x / Math.max(width, 1);

          const w1 = Math.sin(nx * 2.8 + w1Base);
          const w2 = Math.cos(nx * 1.85 + w2Base + 0.65 * Math.cos(nx * 3.2 + t * 0.21));
          const w3 = Math.sin(nx * 5.6 + w3Base) * 0.18;

          let cursorBoost = 0;
          if (pointerActive) {
            const dx = (x - pointerX) / maxDim;
            const distSq = dx * dx + dySq;
            if (distSq < 0.14) {
              cursorBoost = Math.exp(-distSq / 0.028) * 0.26 * pointerStrength;
            }
          }

          const val = 0.5 + 0.31 * w1 + 0.24 * w2 + w3 + cursorBoost;

          if (val < 0.41) continue;

          const norm = Math.min(0.999, Math.max(0, (val - 0.41) / 0.59));
          const bucketIdx = Math.floor(norm * BUCKET_COLORS.length);
          buckets[bucketIdx].push(x, y);
        }
      }

      const dotBase = 1.2;
      const dotCrest = 1.55;

      for (let b = 0; b < buckets.length; b++) {
        const coords = buckets[b];
        if (coords.length === 0) continue;
        const size = b >= 4 ? dotCrest : dotBase;
        ctx.fillStyle = BUCKET_COLORS[b];
        ctx.beginPath();
        for (let i = 0; i < coords.length; i += 2) {
          ctx.rect(coords[i], coords[i + 1], size, size);
        }
        ctx.fill();
      }

      rafId = requestAnimationFrame(drawFrame);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        paused = true;
        cancelAnimationFrame(rafId);
      } else {
        paused = false;
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    if (!paused) {
      rafId = requestAnimationFrame(drawFrame);
    }

    return () => {
      paused = true;
      cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full pointer-events-none z-0"
    />
  );
}
