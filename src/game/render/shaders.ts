import { Geometry, Mesh, Shader } from 'pixi.js';

const QUAD_VERT = `
  attribute vec2 aPosition;
  attribute vec2 aUV;
  varying vec2 vUV;
  uniform mat3 uProjectionMatrix;
  uniform mat3 uWorldTransformMatrix;
  uniform mat3 uTransformMatrix;

  void main() {
    vUV = aUV;
    mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
    gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
  }
`;

/**
 * Shader 1: RoadGridShader — 1-quad scrolling perspective highway deck with
 * lane dividers, speed chevrons, horizon glow, and per-biome accent shimmer.
 */
const ROAD_GRID_FRAG = `
  precision mediump float;
  varying vec2 vUV;
  uniform float uTime;
  uniform float uScroll;
  uniform float uBiome; // 0 = neon_skyway, 1 = orbital_causeway, 2 = solar_vault
  uniform vec3 uDeckTop;
  uniform vec3 uDeckBot;
  uniform vec3 uAccent;

  void main() {
    // Perspective depth factor from top (horizon) to bottom (player)
    float y = vUV.y;
    vec3 col = mix(uDeckTop, uDeckBot, pow(y, 0.85));

    // Lane dividers at x = 1/3 and 2/3
    float d1 = abs(vUV.x - 0.3333);
    float d2 = abs(vUV.x - 0.6667);
    float laneLine = smoothstep(0.008, 0.002, min(d1, d2));
    float dash = step(0.35, fract(y * 9.0 - uScroll * 0.025));
    col += uAccent * laneLine * (0.07 + 0.06 * dash);

    // Subtle horizontal perspective grid ribs (strictly <= 0.14 alpha contribution)
    float gridPhase = fract(y * 10.0 - uScroll * 0.022);
    float hLine = smoothstep(0.05, 0.0, gridPhase) + smoothstep(0.95, 1.0, gridPhase);
    col += uAccent * hLine * (0.045 + 0.045 * y);

    // Subtle center-lane speed chevrons
    float laneLocalX = abs(fract(vUV.x * 3.0) - 0.5);
    float chevPhase = fract(y * 6.0 - uScroll * 0.032 + laneLocalX * 0.9);
    float chev = smoothstep(0.08, 0.02, abs(chevPhase - 0.5)) * step(laneLocalX, 0.32);
    col += uAccent * chev * 0.045 * y;

    // Biome-specific atmospheric shimmer
    if (uBiome < 0.5) {
      // Neon Skyway: faint scanline pulse
      float scan = 0.5 + 0.5 * sin(vUV.y * 120.0 + uTime * 3.0);
      col += uAccent * scan * 0.015;
    } else if (uBiome < 1.5) {
      // Orbital Causeway: cool aurora streak near top
      float aurora = exp(-y * 3.2) * (0.5 + 0.5 * sin(vUV.x * 7.0 + uTime * 1.4));
      col += vec3(0.15, 0.75, 0.95) * aurora * 0.09;
    } else {
      // Solar Vault: golden horizon rays
      float rays = exp(-y * 2.8) * (0.5 + 0.5 * sin((vUV.x - 0.5) * 18.0 + uTime * 0.9));
      col += vec3(1.0, 0.78, 0.25) * rays * 0.08;
    }

    // Edge rail vignette glow
    float edgeDist = min(vUV.x, 1.0 - vUV.x);
    float edgeGlow = smoothstep(0.06, 0.0, edgeDist);
    col += uAccent * edgeGlow * 0.14;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Shader 2: ShieldHexShader — ~12-op procedural scrolling hex energy lattice
 * with Fresnel rim & impact ripple pulse.
 */
const SHIELD_HEX_FRAG = `
  precision mediump float;
  varying vec2 vUV;
  uniform float uTime;
  uniform float uHitPulse;
  uniform vec3 uColor;
  uniform float uAlpha;

  void main() {
    float dist = length((vUV - 0.5) * 2.0);
    float mask = smoothstep(1.0, 0.84, dist);
    if (mask <= 0.001) {
      discard;
    }

    vec2 p = vUV * vec2(7.0, 5.0);
    p.y -= uTime * 1.4;
    vec2 g = abs(fract(p) - 0.5);
    float hex = max(g.x * 1.15 + g.y * 0.5, g.y);
    float lattice = smoothstep(0.41, 0.49, hex);

    // Circular Fresnel edge rim
    float rim = smoothstep(0.58, 0.92, dist) * mask;
    float pulse = 0.78 + 0.22 * sin(uTime * 5.0 + vUV.x * 9.0);
    float hitBoost = uHitPulse * 0.65;

    vec3 col = uColor * (0.45 + lattice * 0.65 + rim * 1.05) + vec3(1.0) * (rim * 0.48 + hitBoost);
    float a = clamp((0.16 + lattice * 0.28 + rim * 0.65 + hitBoost) * pulse * uAlpha * mask, 0.0, 0.92);
    gl_FragColor = vec4(col * a, a);
  }
`;

/**
 * Shader 3: DysonSweepShader — 1-quad golden-solar plasma wave curtain
 * active only during HELIOS-ZERO's 0.72s Dyson Solar Sweep.
 */
const DYSON_SWEEP_FRAG = `
  precision mediump float;
  varying vec2 vUV;
  uniform float uTime;
  uniform float uProgress;
  uniform float uAlpha;

  void main() {
    float wave = sin(vUV.x * 16.0 + uTime * 14.0) * 0.08 + sin(vUV.x * 29.0 - uTime * 9.0) * 0.04;
    float y = vUV.y + wave;
    // White-hot leading rail near bottom (y ~ 0.85) + golden trailing plasma curtain
    float lead = smoothstep(0.18, 0.0, abs(y - 0.82));
    float body = smoothstep(0.0, 0.82, y) * smoothstep(1.0, 0.84, y);
    float fil = 0.5 + 0.5 * sin(vUV.x * 38.0 + y * 14.0 - uTime * 18.0);

    vec3 gold = vec3(1.0, 0.72, 0.16);
    vec3 orange = vec3(1.0, 0.34, 0.08);
    vec3 white = vec3(1.0, 0.98, 0.88);
    vec3 col = mix(orange, gold, body) * (0.65 + 0.45 * fil) + white * lead * 1.25;
    float a = clamp((body * 0.55 + lead * 0.95) * uAlpha, 0.0, 1.0);
    gl_FragColor = vec4(col * a, a);
  }
`;

function createUnitQuadGeometry(width: number, height: number): Geometry {
  return new Geometry({
    attributes: {
      aPosition: [0, 0, width, 0, width, height, 0, height],
      aUV: [0, 0, 1, 0, 1, 1, 0, 1],
    },
    indexBuffer: [0, 1, 2, 0, 2, 3],
  });
}

export interface RoadGridMeshBundle {
  mesh: Mesh<Geometry, Shader>;
  uniforms: {
    uTime: number;
    uScroll: number;
    uBiome: number;
    uDeckTop: Float32Array;
    uDeckBot: Float32Array;
    uAccent: Float32Array;
  };
}

export function createRoadGridMesh(width: number, height: number): RoadGridMeshBundle | null {
  try {
    const uniforms = {
      uTime: 0,
      uScroll: 0,
      uBiome: 0,
      uDeckTop: new Float32Array([0.05, 0.04, 0.13]),
      uDeckBot: new Float32Array([0.07, 0.05, 0.17]),
      uAccent: new Float32Array([0.2, 0.78, 1.0]),
    };
    const shader = Shader.from({
      gl: { vertex: QUAD_VERT, fragment: ROAD_GRID_FRAG },
      resources: {
        roadUniforms: {
          uTime: { value: uniforms.uTime, type: 'f32' },
          uScroll: { value: uniforms.uScroll, type: 'f32' },
          uBiome: { value: uniforms.uBiome, type: 'f32' },
          uDeckTop: { value: uniforms.uDeckTop, type: 'vec3<f32>' },
          uDeckBot: { value: uniforms.uDeckBot, type: 'vec3<f32>' },
          uAccent: { value: uniforms.uAccent, type: 'vec3<f32>' },
        },
      },
    });
    const mesh = new Mesh({
      geometry: createUnitQuadGeometry(width, height),
      shader,
    });
    return { mesh, uniforms };
  } catch {
    return null;
  }
}

export interface ShieldHexMeshBundle {
  mesh: Mesh<Geometry, Shader>;
  uniforms: {
    uTime: number;
    uHitPulse: number;
    uColor: Float32Array;
    uAlpha: number;
  };
}

export function createShieldHexMesh(width: number, height: number): ShieldHexMeshBundle | null {
  try {
    const uniforms = {
      uTime: 0,
      uHitPulse: 0,
      uColor: new Float32Array([0.22, 0.85, 1.0]),
      uAlpha: 0.9,
    };
    const shader = Shader.from({
      gl: { vertex: QUAD_VERT, fragment: SHIELD_HEX_FRAG },
      resources: {
        shieldUniforms: {
          uTime: { value: uniforms.uTime, type: 'f32' },
          uHitPulse: { value: uniforms.uHitPulse, type: 'f32' },
          uColor: { value: uniforms.uColor, type: 'vec3<f32>' },
          uAlpha: { value: uniforms.uAlpha, type: 'f32' },
        },
      },
    });
    const mesh = new Mesh({
      geometry: createUnitQuadGeometry(width, height),
      shader,
    });
    mesh.blendMode = 'add';
    return { mesh, uniforms };
  } catch {
    return null;
  }
}

export interface DysonSweepMeshBundle {
  mesh: Mesh<Geometry, Shader>;
  uniforms: {
    uTime: number;
    uProgress: number;
    uAlpha: number;
  };
}

export function createDysonSweepMesh(width: number, height: number): DysonSweepMeshBundle | null {
  try {
    const uniforms = {
      uTime: 0,
      uProgress: 0,
      uAlpha: 1,
    };
    const shader = Shader.from({
      gl: { vertex: QUAD_VERT, fragment: DYSON_SWEEP_FRAG },
      resources: {
        dysonUniforms: {
          uTime: { value: uniforms.uTime, type: 'f32' },
          uProgress: { value: uniforms.uProgress, type: 'f32' },
          uAlpha: { value: uniforms.uAlpha, type: 'f32' },
        },
      },
    });
    const mesh = new Mesh({
      geometry: createUnitQuadGeometry(width, height),
      shader,
    });
    mesh.blendMode = 'add';
    return { mesh, uniforms };
  } catch {
    return null;
  }
}

/** Helper to sync updated uniform values into a PixiJS v8 Shader's UniformGroup. */
export function syncUniformGroup(
  shader: Shader | null,
  groupName: string,
  values: Record<string, number | Float32Array>
): void {
  if (!shader) return;
  const group = shader.resources[groupName] as { uniforms?: Record<string, unknown> } | undefined;
  if (!group?.uniforms) return;
  for (const key of Object.keys(values)) {
    group.uniforms[key] = values[key];
  }
}
