import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from "react";
import { useReducedMotion } from "motion/react";

const ThaliScene = lazy(() => import("./ThaliScene"));

const SCENE_LABEL =
  "Illustration of a levitating Indian thali with rice, paneer curry, dal, rotis and fresh salad, surrounded by orbiting ingredients.";

/** Lightweight CSS plate shown before the 3D bundle loads or when WebGL is unavailable. */
function StaticThali() {
  return (
    <div
      role="img"
      aria-label={SCENE_LABEL}
      className="relative flex h-full w-full items-center justify-center"
    >
      <div aria-hidden="true" className="relative aspect-square w-[76%] max-w-[340px]">
        <div
          className="absolute inset-0 rounded-full border border-border shadow-soft"
          style={{
            background:
              "radial-gradient(circle at 36% 28%, rgb(var(--cb-surface-rgb)), rgb(var(--cb-surface-2-rgb)) 70%, rgb(var(--cb-border-rgb)))",
          }}
        />
        <div className="absolute inset-[8%] rounded-full border border-primary/15 bg-surface/80" />

        {/* Rice mound */}
        <div
          className="absolute left-[16%] top-[38%] h-[30%] w-[34%] rounded-full"
          style={{
            background:
              "radial-gradient(circle at 35% 30%, rgb(var(--cb-surface-rgb)), rgb(var(--cb-surface-2-rgb)))",
          }}
        />
        {/* Paneer curry bowl */}
        <div
          className="absolute right-[17%] top-[30%] h-[33%] w-[33%] rounded-full ring-[5px] ring-surface"
          style={{
            background:
              "radial-gradient(circle at 35% 30%, rgb(var(--cb-primary-rgb)), rgb(var(--cb-warning-rgb)) 78%)",
          }}
        />
        <div className="absolute right-[27%] top-[38%] h-[7%] w-[7%] rotate-12 rounded-[3px] bg-surface" />
        <div className="absolute right-[20%] top-[44%] h-[6%] w-[6%] -rotate-12 rounded-[3px] bg-surface" />
        <div className="absolute right-[29%] top-[48%] h-[5%] w-[5%] rotate-45 rounded-[3px] bg-surface" />
        {/* Dal bowl */}
        <div
          className="absolute bottom-[18%] left-[23%] h-[22%] w-[22%] rounded-full ring-[5px] ring-surface"
          style={{
            background:
              "radial-gradient(circle at 35% 30%, rgb(var(--cb-warning-rgb)), rgb(var(--cb-primary-rgb)) 85%)",
          }}
        />
        {/* Roti stack */}
        <div className="absolute right-[24%] bottom-[16%] h-[24%] w-[24%] rounded-full border border-warning/40 bg-surface-2 shadow-soft" />
        <div className="absolute right-[26%] bottom-[19%] h-[18%] w-[18%] rounded-full bg-warning/25" />
        {/* Salad bowl */}
        <div className="absolute left-[12%] top-[20%] h-[18%] w-[18%] rounded-full border border-veg/40 bg-veg/15" />
        <div className="absolute left-[16%] top-[23%] h-[5%] w-[5%] rounded-full bg-veg" />

        {/* Orbiting ingredients */}
        <div className="absolute -right-2 top-[12%] h-4 w-4 rotate-12 rounded-full bg-primary shadow-soft" />
        <div className="absolute -left-1 top-[30%] h-3.5 w-3.5 rounded-full bg-veg shadow-soft" />
        <div className="absolute left-[42%] -top-2 h-3.5 w-3.5 rounded-full bg-warning shadow-soft" />
        <div className="absolute -bottom-1 right-[30%] h-3 w-6 -rotate-12 rounded-full bg-primary/80 shadow-soft" />
      </div>
    </div>
  );
}

class SceneErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      canvas.getContext("webgl2") ||
        canvas.getContext("webgl") ||
        canvas.getContext("experimental-webgl"),
    );
  } catch {
    return false;
  }
}

/**
 * Progressively enhanced 3D hero. The CSS plate paints first, the lazy scene
 * mounts only in browsers with WebGL, and any context failure falls back to
 * the static illustration. Motion is frozen when the visitor prefers reduced
 * motion.
 */
export function Hero3D() {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!supportsWebGL()) return;
    const timer = window.setTimeout(() => setReady(true), 120);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="relative h-full w-full">
      <SceneErrorBoundary fallback={<StaticThali />}>
        {ready ? (
          <Suspense fallback={<StaticThali />}>
            <ThaliScene reducedMotion={prefersReducedMotion} />
          </Suspense>
        ) : (
          <StaticThali />
        )}
      </SceneErrorBoundary>
    </div>
  );
}
