"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { SeriesCore } from "@/components/fx/series-core";

const SeriesCore3D = dynamic(
  () => import("@/components/fx/series-core-3d").then((module) => module.SeriesCore3D),
  { ssr: false },
);

export function SeriesCoreStage({ size = 200, className }: { size?: number; className?: string }) {
  const [mode, setMode] = useState<"checking" | "webgl" | "fallback">("checking");

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const canvas = document.createElement("canvas");
        const webgl = Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
        setMode(reducedMotion || !webgl ? "fallback" : "webgl");
      } catch {
        setMode("fallback");
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The WebGL canvas is decorative (aria-hidden inside SeriesCore3D); the SVG
  // fallback carries its own img role so reduced-motion users keep the mark.
  if (mode !== "webgl") {
    return (
      <div className={className} style={{ width: size, height: size }}>
        <SeriesCore size={size} />
      </div>
    );
  }

  return (
    <div className={className} style={{ width: size, height: size }}>
      <SeriesCore3D size={size} onFallback={() => setMode("fallback")} />
    </div>
  );
}
