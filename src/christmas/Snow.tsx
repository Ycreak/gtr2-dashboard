import { useEffect, useRef } from "react";

const AREA_PER_FLAKE = 9000; // One flake per this many square pixels...
const MAX_FLAKES = 220; // ...up to this many on large screens.

interface Flake {
  x: number;
  y: number;
  radius: number;
  speed: number; // Pixels per second
  sway: number; // Sideways reach in pixels
  phase: number;
  opacity: number;
}

const createFlake = (width: number, height: number): Flake => {
  // Larger flakes read as closer, so they also fall faster and look brighter.
  const depth = Math.random();
  return {
    x: Math.random() * width,
    y: Math.random() * height,
    radius: 1 + depth * 2.2,
    speed: 22 + depth * 45,
    sway: 8 + Math.random() * 18,
    phase: Math.random() * Math.PI * 2,
    opacity: 0.3 + depth * 0.45,
  };
};

export const Snow = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let frameId = 0;
    let lastTime = 0;

    const draw = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = "#f5f9fc";
      flakes.forEach((flake) => {
        ctx.globalAlpha = flake.opacity;
        ctx.beginPath();
        ctx.arc(
          flake.x + Math.sin(time / 1600 + flake.phase) * flake.sway,
          flake.y,
          flake.radius,
          0,
          Math.PI * 2
        );
        ctx.fill();
      });
    };

    const step = (time: number) => {
      // A tab that was in the background resumes with a huge gap; cap it so the
      // flakes carry on instead of jumping.
      const seconds = Math.min((time - lastTime) / 1000, 0.05);
      lastTime = time;
      flakes.forEach((flake) => {
        flake.y += flake.speed * seconds;
        if (flake.y - flake.radius > height) {
          flake.y = -flake.radius;
          flake.x = Math.random() * width;
        }
      });
      draw(time);
      frameId = requestAnimationFrame(step);
    };

    const start = () => {
      cancelAnimationFrame(frameId);
      if (reducedMotion.matches) {
        draw(0); // A still snowfall
        return;
      }
      lastTime = performance.now();
      frameId = requestAnimationFrame(step);
    };

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const previousWidth = width;
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width * scale;
      canvas.height = height * scale;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);

      // Phones resize the window each time the address bar slides away, so keep
      // the flakes that are already falling unless the width changed.
      if (width !== previousWidth) {
        const count = Math.min(MAX_FLAKES, Math.round((width * height) / AREA_PER_FLAKE));
        flakes = Array.from({ length: count }, () => createFlake(width, height));
      }
      start();
    };

    resize();
    window.addEventListener("resize", resize);
    reducedMotion.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", resize);
      reducedMotion.removeEventListener("change", start);
    };
  }, []);

  return <canvas ref={canvasRef} className="xmas-snow" aria-hidden="true" />;
};
