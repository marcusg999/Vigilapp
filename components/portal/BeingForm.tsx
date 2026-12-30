"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import type { PolytopeShape } from "@/lib/beings";
import { POLYTOPES, type Vec4 } from "@/lib/polytopes";

export type Presence = "resting" | "listening" | "gathering" | "speaking";

/** How fast the form turns, and how brightly it burns, in each state. */
const STATES: Record<Presence, { turn: number; heat: number }> = {
  resting: { turn: 0.22, heat: 0.25 },
  listening: { turn: 0.1, heat: 0.5 },
  gathering: { turn: 0.9, heat: 0.4 },
  speaking: { turn: 0.45, heat: 0.8 },
};

const CONCRETE = [138, 134, 129];
const EMBER = [255, 90, 31];
const EYE = 2.1; // distance of the 4D viewpoint; smaller exaggerates depth

function rotate(v: Vec4, a: number, b: number, angle: number) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const x = v[a];
  const y = v[b];
  v[a] = x * c - y * s;
  v[b] = x * s + y * c;
}

/**
 * A being's body: a four-dimensional solid turning through the fourth axis,
 * seen as its shadow. The parts nearest us in the fourth dimension glow ember;
 * those far away fade to concrete. Under reduced motion it holds still.
 */
export function BeingForm({
  shape,
  size,
  presence = "resting",
  pulseRef,
}: {
  shape: PolytopeShape;
  size: number;
  presence?: Presence;
  pulseRef?: MutableRefObject<number>;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const presenceRef = useRef(presence);
  presenceRef.current = presence;

  useEffect(() => {
    const canvas = canvasRef.current;
    const g = canvas?.getContext("2d");
    if (!canvas || !g) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.height = size * dpr;
    g.scale(dpr, dpr);

    const { vertices, edges } = POLYTOPES[shape];
    let angle = 0.6;
    let turn = STATES.resting.turn;
    let heat = STATES.resting.heat;

    const draw = () => {
      const pulse = pulseRef?.current ?? 0;
      const scale = size * 0.36 * (1 + pulse * 0.07);
      const points = vertices.map((vertex) => {
        const v = [...vertex] as Vec4;
        rotate(v, 0, 3, angle); // through the fourth dimension
        rotate(v, 1, 2, angle * 0.7);
        rotate(v, 0, 1, 0.5);
        rotate(v, 1, 3, 0.35 + angle * 0.3);
        const near = EYE / (EYE - v[3]); // 4D → 3D
        const depth = 3.4 / (3.4 - v[2] * near); // 3D → 2D
        return {
          x: size / 2 + v[0] * near * depth * scale,
          y: size / 2 + v[1] * near * depth * scale,
          w: (v[3] + 1) / 2, // 0 far … 1 near in the fourth dimension
        };
      });

      g.clearRect(0, 0, size, size);
      g.globalCompositeOperation = "lighter";
      for (const [i, j] of edges) {
        const a = points[i];
        const b = points[j];
        const w = (a.w + b.w) / 2;
        const ember = Math.min(1, w * w * (heat + pulse * 0.5) * 1.6);
        const [r, gr, bl] = CONCRETE.map((c, n) => Math.round(c + (EMBER[n] - c) * ember));
        g.strokeStyle = `rgba(${r},${gr},${bl},${0.14 + w * 0.62})`;
        g.lineWidth = 0.5 + w * (size / 260);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(b.x, b.y);
        g.stroke();
      }
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      heat = 0.5;
      draw();
      return;
    }

    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      // Ease toward the current state so changes read as breath, not switches.
      const target = STATES[presenceRef.current];
      const ease = 1 - Math.exp(-dt * 2.5);
      turn += (target.turn - turn) * ease;
      heat += (target.heat - heat) * ease;
      angle += turn * dt;
      if (pulseRef) pulseRef.current *= Math.exp(-dt * 5);
      draw();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [shape, size, pulseRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="shrink-0"
      style={{ width: size, height: size }}
    />
  );
}
