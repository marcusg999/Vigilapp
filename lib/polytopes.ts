import type { PolytopeShape } from "@/lib/beings";

/**
 * Regular four-dimensional solids, as unit vertices and edges. Each being in
 * the portal appears as one of these, turning in 4D and projected down to the
 * screen: literally a higher-dimensional body, seen as its shadow.
 */

export type Vec4 = [number, number, number, number];
export type Polytope = { vertices: Vec4[]; edges: [number, number][] };

/** In each of these solids the edges are exactly the closest vertex pairs. */
function fromVertices(raw: Vec4[]): Polytope {
  const vertices = raw.map((v) => {
    const length = Math.hypot(...v);
    return v.map((n) => n / length) as Vec4;
  });
  const distance = (a: Vec4, b: Vec4) => Math.hypot(...a.map((n, i) => n - b[i]));

  const pairs: { pair: [number, number]; d: number }[] = [];
  for (let i = 0; i < vertices.length; i++)
    for (let j = i + 1; j < vertices.length; j++)
      pairs.push({ pair: [i, j], d: distance(vertices[i], vertices[j]) });

  const shortest = Math.min(...pairs.map((p) => p.d));
  return {
    vertices,
    edges: pairs.filter((p) => p.d < shortest + 1e-6).map((p) => p.pair),
  };
}

const SIGNS = [1, -1];
const AXES = [0, 1, 2, 3];

function axisVertices(): Vec4[] {
  return AXES.flatMap((axis) =>
    SIGNS.map((s) => AXES.map((i) => (i === axis ? s : 0)) as Vec4),
  );
}

function cubeVertices(): Vec4[] {
  return Array.from(
    { length: 16 },
    (_, n) => AXES.map((i) => ((n >> i) & 1 ? 1 : -1)) as Vec4,
  );
}

function simplexVertices(): Vec4[] {
  const k = 1 / Math.sqrt(5);
  return [
    [1, 1, 1, -k],
    [1, -1, -1, -k],
    [-1, 1, -1, -k],
    [-1, -1, 1, -k],
    [0, 0, 0, 4 * k],
  ];
}

export const POLYTOPES: Record<PolytopeShape, Polytope> = {
  cell5: fromVertices(simplexVertices()),
  cell8: fromVertices(cubeVertices()),
  cell16: fromVertices(axisVertices()),
  // The 24-cell is the tesseract and the 16-cell together.
  cell24: fromVertices([...cubeVertices(), ...axisVertices()]),
};
