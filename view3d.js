// Kitchen Studio — Zero-Dependency WebGL 3D Viewer & Theme Engine
// World space: X = room width (West→East), Y = elevation (floor = 0, Up = +Y), Z = room depth (North→South)
(() => {
  'use strict';

  const THEME_PRESETS = [
    {
      id: 'warm-oak',
      name: 'Warm Modern Oak',
      baseColor: '#d2b48c',
      upperColor: '#f3f0e8',
      islandColor: '#c39e72',
      counterColor: '#f5f3ee',
      backsplashColor: '#efebe3',
      floorColor: '#c8a982',
      wallColor: '#f4f1ea',
      hardware: '#262626',
    },
    {
      id: 'classic-white',
      name: 'Classic White & Brass',
      baseColor: '#f4f2ec',
      upperColor: '#f7f5f0',
      islandColor: '#3f5a68',
      counterColor: '#f7f7f5',
      backsplashColor: '#eceae4',
      floorColor: '#b9966f',
      wallColor: '#f5f3ee',
      hardware: '#b89445',
    },
    {
      id: 'sage-walnut',
      name: 'Moody Sage & Walnut',
      baseColor: '#8d9c87',
      upperColor: '#f1eee7',
      islandColor: '#7a593f',
      counterColor: '#edeae2',
      backsplashColor: '#e7e4dc',
      floorColor: '#a88460',
      wallColor: '#f3f0e9',
      hardware: '#b89445',
    },
    {
      id: 'coastal-slate',
      name: 'Coastal Slate Blue',
      baseColor: '#5f778c',
      upperColor: '#f6f5f2',
      islandColor: '#e8e4dc',
      counterColor: '#f4f3ef',
      backsplashColor: '#e6ecef',
      floorColor: '#d5c1a3',
      wallColor: '#f5f4f0',
      hardware: '#b5bbc2',
    },
    {
      id: 'matte-charcoal',
      name: 'Matte Charcoal Loft',
      baseColor: '#3c4047',
      upperColor: '#d7cab8',
      islandColor: '#2d3136',
      counterColor: '#dcdad4',
      backsplashColor: '#cfcbc2',
      floorColor: '#8f7255',
      wallColor: '#ebe8e1',
      hardware: '#1a1a1a',
    },
  ];

  const DEFAULT_HEIGHTS = {
    ceiling: 96,
    baseCab: 34.5,
    counterThick: 1.5,
    upperBottom: 54,
    upperHeight: 36,
    tallHeight: 90,
  };

  const BATHROOM_THEME_PRESETS = [
    {
      id: 'spa-marble',
      name: 'Spa Marble & Oak',
      baseColor: '#d0b38f',
      upperColor: '#f3f1ec',
      islandColor: '#c3a47f',
      counterColor: '#f6f5f2',
      backsplashColor: '#eceae4',
      floorColor: '#dcd8cf',
      wallColor: '#f6f4ef',
      hardware: '#b89445',
    },
    {
      id: 'terrazzo-brass',
      name: 'Modern Greige & Brass',
      baseColor: '#a69d92',
      upperColor: '#f2efe9',
      islandColor: '#8d8378',
      counterColor: '#f5f3ee',
      backsplashColor: '#e6e1d7',
      floorColor: '#cfc7bc',
      wallColor: '#f5f2ec',
      hardware: '#b89445',
    },
    {
      id: 'moody-green-bath',
      name: 'Moody Green Tile',
      baseColor: '#7b8c78',
      upperColor: '#eef0eb',
      islandColor: '#677764',
      counterColor: '#f2f1ec',
      backsplashColor: '#8fa08b',
      floorColor: '#d5d0c7',
      wallColor: '#f3f2ed',
      hardware: '#b5bbc2',
    },
    {
      id: 'matte-black-bath',
      name: 'Matte Black Minimal',
      baseColor: '#3a3f46',
      upperColor: '#e5e7eb',
      islandColor: '#2d3136',
      counterColor: '#f4f4f2',
      backsplashColor: '#eef0f2',
      floorColor: '#c7ccd1',
      wallColor: '#f4f5f6',
      hardware: '#1d1f23',
    },
    {
      id: 'warm-travertine',
      name: 'Warm Travertine',
      baseColor: '#8c6d52',
      upperColor: '#f1ebe2',
      islandColor: '#785c44',
      counterColor: '#efe7db',
      backsplashColor: '#e4d8c8',
      floorColor: '#d8c9b4',
      wallColor: '#f3ede4',
      hardware: '#8c6a3b',
    },
  ];

  const DEFAULT_BATH_HEIGHTS = {
    ceiling: 96,
    baseCab: 33,
    counterThick: 1.5,
    upperBottom: 42,
    upperHeight: 34,
    tallHeight: 84,
  };

  function getThemePresetsForType(roomType) {
    return roomType === 'bathroom' ? BATHROOM_THEME_PRESETS : THEME_PRESETS;
  }

  // ---- Color & Matrix Helpers ----
  function hexToRgb(hex) {
    const h = String(hex || '#cccccc').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
    const n = parseInt(full.slice(0, 6), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function shadeRgb(rgb, f) {
    return [
      Math.max(0, Math.min(1, rgb[0] * f)),
      Math.max(0, Math.min(1, rgb[1] * f)),
      Math.max(0, Math.min(1, rgb[2] * f)),
    ];
  }

  function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function vecCross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  }
  function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function vecNorm(a) {
    const len = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / len, a[1] / len, a[2] / len];
  }

  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1 / Math.tan(fovRad / 2);
    const nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0,
    ]);
  }

  function mat4LookAt(eye, center, up) {
    const z = vecNorm(vecSub(eye, center));
    const x = vecNorm(vecCross(up, z));
    const y = vecCross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -vecDot(x, eye), -vecDot(y, eye), -vecDot(z, eye), 1,
    ]);
  }

  function mat4Mul(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  // ---- Geometry Builder ----
  class MeshBuilder {
    constructor() {
      // Interleaved: px,py,pz, nx,ny,nz, u,v, r,g,b,a, texId, shininess
      this.data = [];
    }

    pushTri(p0, p1, p2, n, uv0, uv1, uv2, rgba, texId = 0, shine = 0.08) {
      const verts = [
        [p0, uv0],
        [p1, uv1],
        [p2, uv2],
      ];
      for (const [p, uv] of verts) {
        this.data.push(
          p[0], p[1], p[2],
          n[0], n[1], n[2],
          uv[0], uv[1],
          rgba[0], rgba[1], rgba[2], rgba[3],
          texId, shine
        );
      }
    }

    pushQuad(p0, p1, p2, p3, n, uScale, vScale, rgb, alpha = 1, texId = 0, shine = 0.08) {
      const rgba = [rgb[0], rgb[1], rgb[2], alpha];
      const uv0 = [0, 0];
      const uv1 = [uScale, 0];
      const uv2 = [uScale, vScale];
      const uv3 = [0, vScale];
      this.pushTri(p0, p1, p2, n, uv0, uv1, uv2, rgba, texId, shine);
      this.pushTri(p0, p2, p3, n, uv0, uv2, uv3, rgba, texId, shine);
    }

    // Push axis-aligned box transformed by local item frame (cx, cz, rotDeg)
    pushBox(cx, cz, rotDeg, lx0, y0, lz0, lx1, y1, lz1, rgb, opts = {}) {
      const rad = (rotDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const xf = (lx, y, lz) => [
        cx + lx * cos - lz * sin,
        y,
        cz + lx * sin + lz * cos,
      ];
      const xfn = (nx, ny, nz) => [
        nx * cos - nz * sin,
        ny,
        nx * sin + nz * cos,
      ];
      const tex = opts.tex ?? 0;
      const shine = opts.shine ?? 0.08;
      const alpha = opts.alpha ?? 1;
      const uvDiv = opts.uvDiv ?? 40;
      const w = Math.abs(lx1 - lx0);
      const h = Math.abs(y1 - y0);
      const d = Math.abs(lz1 - lz0);

      const p000 = xf(lx0, y0, lz0);
      const p100 = xf(lx1, y0, lz0);
      const p110 = xf(lx1, y1, lz0);
      const p010 = xf(lx0, y1, lz0);
      const p001 = xf(lx0, y0, lz1);
      const p101 = xf(lx1, y0, lz1);
      const p111 = xf(lx1, y1, lz1);
      const p011 = xf(lx0, y1, lz1);

      // Front (+Z), Back (-Z), Right (+X), Left (-X), Top (+Y), Bottom (-Y)
      if (!opts.skipFront) this.pushQuad(p001, p101, p111, p011, xfn(0, 0, 1), w / uvDiv, h / uvDiv, rgb, alpha, tex, shine);
      if (!opts.skipBack) this.pushQuad(p100, p000, p010, p110, xfn(0, 0, -1), w / uvDiv, h / uvDiv, rgb, alpha, tex, shine);
      if (!opts.skipRight) this.pushQuad(p101, p100, p110, p111, xfn(1, 0, 0), d / uvDiv, h / uvDiv, rgb, alpha, tex, shine);
      if (!opts.skipLeft) this.pushQuad(p000, p001, p011, p010, xfn(-1, 0, 0), d / uvDiv, h / uvDiv, rgb, alpha, tex, shine);
      if (!opts.skipTop) this.pushQuad(p011, p111, p110, p010, xfn(0, 1, 0), w / uvDiv, d / uvDiv, rgb, alpha, tex, shine);
      if (!opts.skipBottom) this.pushQuad(p000, p100, p101, p001, xfn(0, -1, 0), w / uvDiv, d / uvDiv, rgb, alpha, tex, shine);
    }

    pushWorldBox(x0, y0, z0, x1, y1, z1, rgb, opts = {}) {
      this.pushBox(0, 0, 0, x0, y0, z0, x1, y1, z1, rgb, opts);
    }

    pushCylinder(cx, cz, rotDeg, lx, y0, lz, r, h, rgb, segs = 14, shine = 0.25) {
      const rad = (rotDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const xf = (x, y, z) => [cx + x * cos - z * sin, y, cz + x * sin + z * cos];
      const y1 = y0 + h;
      const rgba = [rgb[0], rgb[1], rgb[2], 1];
      const topC = xf(lx, y1, lz);
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const x0 = lx + Math.cos(a0) * r;
        const z0 = lz + Math.sin(a0) * r;
        const x1 = lx + Math.cos(a1) * r;
        const z1 = lz + Math.sin(a1) * r;
        const p0b = xf(x0, y0, z0);
        const p1b = xf(x1, y0, z1);
        const p1t = xf(x1, y1, z1);
        const p0t = xf(x0, y1, z0);
        const midA = (a0 + a1) / 2;
        const n = [Math.cos(midA) * cos - Math.sin(midA) * sin, 0, Math.cos(midA) * sin + Math.sin(midA) * cos];
        this.pushQuad(p0b, p1b, p1t, p0t, n, 1, 1, rgb, 1, 0, shine);
        this.pushTri(topC, p1t, p0t, [0, 1, 0], [0.5, 0.5], [1, 0], [0, 0], rgba, 0, shine);
      }
    }
  }

  // ---- Procedural Textures ----
  function makeCanvasTexture(gl, size, drawFn) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    drawFn(ctx, size);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  function createTextures(gl) {
    // 0: Soft matte plaster/paint micro grain
    const tMatte = makeCanvasTexture(gl, 64, (ctx, s) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 600; i++) {
        const v = 247 + Math.floor(Math.random() * 8);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    });

    // 1: Hardwood floor planks
    const tWood = makeCanvasTexture(gl, 256, (ctx, s) => {
      ctx.fillStyle = '#f6f6f6';
      ctx.fillRect(0, 0, s, s);
      const rows = 6;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const tone = 232 + Math.floor(Math.sin(r * 2.1 + 0.5) * 14);
        ctx.fillStyle = `rgb(${tone},${tone - 2},${tone - 5})`;
        ctx.fillRect(0, r * rh, s, rh);
        // subtle grain streaks
        for (let g = 0; g < 18; g++) {
          const gy = r * rh + Math.random() * rh;
          ctx.fillStyle = `rgba(120,90,60,${0.03 + Math.random() * 0.05})`;
          ctx.fillRect(0, gy, s, 1 + Math.random() * 1.4);
        }
        // horizontal seam
        ctx.fillStyle = 'rgba(70,50,30,0.22)';
        ctx.fillRect(0, r * rh, s, 1.5);
        // staggered vertical joint
        const jx = ((r * 89 + 40) % s);
        ctx.fillRect(jx, r * rh, 1.4, rh);
      }
    });

    // 2: Subway tile backsplash
    const tTile = makeCanvasTexture(gl, 256, (ctx, s) => {
      ctx.fillStyle = '#d4d0c8'; // grout
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const cols = 4;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * (cw / 2);
        for (let c = -1; c <= cols; c++) {
          const tone = 247 + Math.floor(((r * 7 + c * 13) % 7) - 3);
          ctx.fillStyle = `rgb(${tone},${tone},${tone})`;
          ctx.fillRect(c * cw + off + 1.5, r * rh + 1.5, cw - 3, rh - 3);
        }
      }
    });

    // 3: Subtle quartz / marble veining
    const tStone = makeCanvasTexture(gl, 256, (ctx, s) => {
      ctx.fillStyle = '#fcfcfc';
      ctx.fillRect(0, 0, s, s);
      ctx.strokeStyle = 'rgba(130, 128, 124, 0.14)';
      ctx.lineWidth = 2.2;
      for (let v = 0; v < 5; v++) {
        ctx.beginPath();
        let x = (v * 58) % s;
        let y = 0;
        ctx.moveTo(x, y);
        for (let step = 0; step < 12; step++) {
          x += Math.sin(step * 0.9 + v * 1.7) * 18 + 6;
          y += s / 12;
          ctx.lineTo(x % s, y);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(160, 155, 148, 0.08)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.35);
      ctx.bezierCurveTo(s * 0.35, s * 0.25, s * 0.6, s * 0.65, s, s * 0.5);
      ctx.stroke();
    });

    // 4: Brushed stainless steel
    const tSteel = makeCanvasTexture(gl, 128, (ctx, s) => {
      ctx.fillStyle = '#e8ecf0';
      ctx.fillRect(0, 0, s, s);
      for (let y = 0; y < s; y++) {
        const a = 0.03 + Math.random() * 0.07;
        ctx.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(80,92,108,${a})`;
        ctx.fillRect(0, y, s, 1);
      }
    });

    return [tMatte, tWood, tTile, tStone, tSteel];
  }

  // ---- WebGL Shaders ----
  const VERT_SRC = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec2 aUv;
    attribute vec4 aColor;
    attribute float aTex;
    attribute float aShine;

    uniform mat4 uVP;

    varying vec3 vPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    varying vec4 vColor;
    varying float vTex;
    varying float vShine;

    void main() {
      gl_Position = uVP * vec4(aPos, 1.0);
      vPos = aPos;
      vNorm = aNorm;
      vUv = aUv;
      vColor = aColor;
      vTex = aTex;
      vShine = aShine;
    }
  `;

  const FRAG_SRC = `
    precision mediump float;

    uniform vec3 uCamPos;
    uniform sampler2D uTex0;
    uniform sampler2D uTex1;
    uniform sampler2D uTex2;
    uniform sampler2D uTex3;
    uniform sampler2D uTex4;

    varying vec3 vPos;
    varying vec3 vNorm;
    varying vec2 vUv;
    varying vec4 vColor;
    varying float vTex;
    varying float vShine;

    void main() {
      vec3 N = normalize(vNorm);
      vec3 V = normalize(uCamPos - vPos);

      // Select procedural texture
      vec3 texCol = vec3(1.0);
      if (vTex < 0.5) texCol = texture2D(uTex0, vUv).rgb;
      else if (vTex < 1.5) texCol = texture2D(uTex1, vUv).rgb;
      else if (vTex < 2.5) texCol = texture2D(uTex2, vUv).rgb;
      else if (vTex < 3.5) texCol = texture2D(uTex3, vUv).rgb;
      else texCol = texture2D(uTex4, vUv).rgb;

      vec3 base = vColor.rgb * texCol;

      // Hemisphere ambient (cool sky from top, warm wood bounce from floor)
      float hemi = N.y * 0.5 + 0.5;
      vec3 ambient = mix(vec3(0.46, 0.43, 0.39), vec3(0.68, 0.70, 0.73), hemi);

      // Key warm daylight + soft secondary fill
      vec3 L1 = normalize(vec3(0.55, 0.85, 0.45));
      vec3 L2 = normalize(vec3(-0.6, 0.4, -0.5));
      float d1 = max(dot(N, L1), 0.0) * 0.52;
      float d2 = max(dot(N, L2), 0.0) * 0.22;

      // Soft contact darkening right at floor level (y < 8")
      float ao = mix(0.84, 1.0, smoothstep(0.0, 9.0, vPos.y));

      // Specular highlight for stone / steel / glass
      vec3 H1 = normalize(L1 + V);
      float spec = pow(max(dot(N, H1), 0.0), 28.0) * vShine;

      vec3 lit = base * (ambient * 0.92 + vec3(1.0, 0.97, 0.92) * d1 + vec3(0.85, 0.9, 1.0) * d2) * ao + vec3(spec);
      gl_FragColor = vec4(lit, vColor.a);
    }
  `;

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s) || 'Shader compile error');
    }
    return s;
  }

  function createProgram(gl) {
    const prog = gl.createProgram();
    gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, VERT_SRC));
    gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'Program link error');
    }
    return prog;
  }

  // ---- Scene Builder ----
  function buildKitchenMesh(data, theme, heights, cutawayFlags) {
    const mb = new MeshBuilder();
    const { room, openings = [], items = [] } = data;
    const W = room.w;
    const D = room.d;
    const T = Math.max(3, room.wallT || 5);
    const H = heights.ceiling || 96;
    const baseH = heights.baseCab || 34.5;
    const ctrT = heights.counterThick || 1.5;
    const ctrTop = baseH + ctrT; // 36"
    const upBot = heights.upperBottom || 54;
    const upH = heights.upperHeight || 36;
    const tallH = Math.min(H - 2, heights.tallHeight || 90);

    const floorCol = hexToRgb(theme.floorColor);
    const wallCol = hexToRgb(theme.wallColor);
    const bsCol = hexToRgb(theme.backsplashColor);
    const baseCol = hexToRgb(theme.baseColor);
    const upperCol = hexToRgb(theme.upperColor);
    const islandCol = hexToRgb(theme.islandColor);
    const ctrCol = hexToRgb(theme.counterColor);
    const hwCol = hexToRgb(theme.hardware);
    const steelCol = [0.76, 0.79, 0.82];
    const darkCol = [0.16, 0.18, 0.21];
    const toeCol = shadeRgb(baseCol, 0.42);
    const glassCol = [0.68, 0.83, 0.93];
    const trimCol = [0.95, 0.94, 0.91];

    // Notch cutout helper
    const notch = (() => {
      if (!room.shape || room.shape === 'rect') return null;
      const nw = Math.max(12, Math.min(room.w - 24, room.notchW || 48));
      const nd = Math.max(12, Math.min(room.d - 24, room.notchD || 48));
      if (room.shape === 'l-tr') return { x: W - nw, y: 0, w: nw, d: nd };
      if (room.shape === 'l-tl') return { x: 0, y: 0, w: nw, d: nd };
      if (room.shape === 'l-br') return { x: W - nw, y: D - nd, w: nw, d: nd };
      if (room.shape === 'l-bl') return { x: 0, y: D - nd, w: nw, d: nd };
      return null;
    })();

    // Floor slab
    mb.pushWorldBox(0, -4, 0, W, 0, D, floorCol, { tex: 1, uvDiv: 52, shine: 0.12 });
    // Subtle outer apron plinth
    mb.pushWorldBox(-T, -4.4, -T, W + T, -4, D + T, [0.8, 0.78, 0.74], { tex: 0 });

    // Notch solid pillar if L-shape
    if (notch) {
      mb.pushWorldBox(notch.x, 0, notch.y, notch.x + notch.w, H, notch.y + notch.d, wallCol, { tex: 0, uvDiv: 60 });
    }

    // Walls with carved openings (doors, windows, sliders, archways)
    const drawWall = (wallId, len, toWorld) => {
      const hidden = cutawayFlags[wallId];
      const wallH = hidden ? 4 : H;
      const wallOps = openings
        .filter((o) => o.wall === wallId)
        .map((o) => ({
          ...o,
          start: Math.max(0, Math.min(len - 8, o.offset || 0)),
          end: Math.min(len, (o.offset || 0) + (o.w || 32)),
        }))
        .sort((a, b) => a.start - b.start);

      const seg = (s0, s1, y0, y1, col, tex = 0, shine = 0.04, alpha = 1, zOff0 = -T, zOff1 = 0) => {
        if (s1 - s0 < 0.2 || y1 - y0 < 0.2) return;
        const { x0, z0, x1, z1 } = toWorld(s0, s1, zOff0, zOff1);
        mb.pushWorldBox(Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), col, { tex, uvDiv: 48, shine, alpha });
      };

      if (hidden) {
        seg(-T * 0.5, len + T * 0.5, 0, wallH, shadeRgb(wallCol, 0.85), 0);
        return;
      }

      let cur = 0;
      for (const op of wallOps) {
        if (op.start > cur) {
          seg(cur, op.start, 0, wallH, wallCol);
        }
        const opBot = op.type === 'opening-window' ? 40 : 0;
        const opTop = op.type === 'opening-window' ? Math.min(H - 8, 84) : Math.min(H - 8, 80);

        if (opBot > 0) seg(op.start, op.end, 0, opBot, wallCol);
        if (opTop < wallH) seg(op.start, op.end, opTop, wallH, wallCol);

        // Trim + glazing/door details
        if (op.type === 'opening-window') {
          seg(op.start, op.end, opBot, opTop, glassCol, 0, 0.5, 0.45, -T * 0.6, -T * 0.35);
          seg(op.start - 1.5, op.end + 1.5, opBot - 1.5, opBot + 0.5, trimCol, 0, 0.1, 1, -T - 0.5, 1.5); // sill
          seg(op.start, op.start + 1.5, opBot, opTop, trimCol, 0, 0.1, 1, -T - 0.3, 0.6);
          seg(op.end - 1.5, op.end, opBot, opTop, trimCol, 0, 0.1, 1, -T - 0.3, 0.6);
          const mid = (op.start + op.end) / 2;
          seg(mid - 0.6, mid + 0.6, opBot, opTop, trimCol, 0, 0.1, 1, -T * 0.65, -T * 0.25);
        } else if (op.type === 'opening-slider') {
          seg(op.start, op.end, opBot, opTop, glassCol, 0, 0.55, 0.42, -T * 0.65, -T * 0.35);
          const mid = (op.start + op.end) / 2;
          seg(mid - 1, mid + 1, opBot, opTop, darkCol, 0, 0.2, 1, -T * 0.75, -T * 0.2);
          seg(op.start, op.start + 1.6, opBot, opTop, darkCol, 0, 0.2, 1, -T - 0.3, 0.6);
          seg(op.end - 1.6, op.end, opBot, opTop, darkCol, 0, 0.2, 1, -T - 0.3, 0.6);
          seg(op.start, op.end, opTop - 1.6, opTop, darkCol, 0, 0.2, 1, -T - 0.3, 0.6);
        } else if (op.type === 'opening-door') {
          // Slightly recessed closed door panel + frame
          seg(op.start, op.end, 0, opTop, [0.92, 0.9, 0.87], 0, 0.12, 1, -T * 0.75, -T * 0.25);
          seg(op.start - 1.2, op.start + 1, 0, opTop, trimCol, 0, 0.08, 1, -T - 0.4, 0.8);
          seg(op.end - 1, op.end + 1.2, 0, opTop, trimCol, 0, 0.08, 1, -T - 0.4, 0.8);
          seg(op.start - 1.2, op.end + 1.2, opTop - 1, opTop + 1.2, trimCol, 0, 0.08, 1, -T - 0.4, 0.8);
          // Knob
          const kx = (op.swing || '').includes('right') ? op.start + 4.5 : op.end - 4.5;
          seg(kx - 0.9, kx + 0.9, 35, 37, hwCol, 0, 0.45, 1, -T * 0.25, 1.4);
        } else {
          // Open archway casing
          seg(op.start - 1, op.start + 0.8, 0, opTop, trimCol, 0, 0.06, 1, -T - 0.3, 0.6);
          seg(op.end - 0.8, op.end + 1, 0, opTop, trimCol, 0, 0.06, 1, -T - 0.3, 0.6);
          seg(op.start - 1, op.end + 1, opTop - 0.8, opTop + 1, trimCol, 0, 0.06, 1, -T - 0.3, 0.6);
        }
        cur = op.end;
      }
      if (cur < len) seg(cur, len, 0, wallH, wallCol);

      // Subtle backsplash band on solid wall sections (between counter top & upper cabinets)
      if (!hidden) {
        let bCur = 0;
        for (const op of wallOps) {
          if (op.type === 'opening-window') {
            if (op.start > bCur) seg(bCur, op.start, ctrTop, upBot, bsCol, 2, 0.16, 1, 0, 0.45);
            bCur = Math.max(bCur, op.end);
          } else {
            if (op.start > bCur) seg(bCur, op.start, ctrTop, upBot, bsCol, 2, 0.16, 1, 0, 0.45);
            bCur = Math.max(bCur, op.end);
          }
        }
        if (bCur < len) seg(bCur, len, ctrTop, upBot, bsCol, 2, 0.16, 1, 0, 0.45);
      }

      // Baseboard
      seg(0, len, 0, 3.8, trimCol, 0, 0.08, 1, 0, 0.5);
    };

    drawWall('n', W, (s0, s1, z0, z1) => ({ x0: s0, z0, x1: s1, z1 }));
    drawWall('s', W, (s0, s1, z0, z1) => ({ x0: s0, z0: D - z0, x1: s1, z1: D - z1 }));
    drawWall('w', D, (s0, s1, z0, z1) => ({ x0: z0, z0: s0, x1: z1, z1: s1 }));
    drawWall('e', D, (s0, s1, z0, z1) => ({ x0: W - z0, z0: s0, x1: W - z1, z1: s1 }));

    // Helper: draw cabinet doors + pulls on local front face (+d/2)
    const drawCabinetFront = (item, x0, x1, y0, y1, zFront, col) => {
      const cw = x1 - x0;
      const ch = y1 - y0;
      const doorCol = shadeRgb(col, 1.03);
      const numDoors = cw >= 28 ? 2 : 1;
      const gap = 0.35;
      const dw = (cw - gap * (numDoors + 1)) / numDoors;
      for (let i = 0; i < numDoors; i++) {
        const dx0 = x0 + gap + i * (dw + gap);
        const dx1 = dx0 + dw;
        mb.pushBox(item.cx, item.cy, item.rot, dx0, y0 + 0.4, zFront, dx1, y1 - 0.4, zFront + 0.75, doorCol, { tex: 0, shine: 0.1 });
        // Recessed shaker inner panel shadow
        if (dw > 6 && ch > 8) {
          mb.pushBox(item.cx, item.cy, item.rot, dx0 + 2, y0 + 2.4, zFront + 0.72, dx1 - 2, y1 - 2.4, zFront + 0.85, shadeRgb(col, 0.94), { tex: 0, shine: 0.05 });
        }
        // Pull handle
        const hx = numDoors === 2 ? (i === 0 ? dx1 - 1.6 : dx0 + 1.6) : dx1 - 1.6;
        const hy0 = item.layer === 'wall' ? y0 + 2.2 : y1 - 6.2;
        const hy1 = hy0 + 4;
        mb.pushBox(item.cx, item.cy, item.rot, hx - 0.28, hy0, zFront + 0.8, hx + 0.28, hy1, zFront + 1.5, hwCol, { shine: 0.55 });
      }
    };

    // Helper: check if a user-placed countertop slab covers a given item
    const counters = items.filter((i) => i.layer === 'counter');
    const isCoveredByCounter = (it) => counters.some((c) => Math.abs(c.cx - it.cx) < (c.w + it.w) * 0.45 && Math.abs(c.cy - it.cy) < (c.d + it.d) * 0.45);
    // Helper: check if a wall microwave is stacked over a wall oven
    const wallOvens = items.filter((i) => i.type === 'wall-oven');
    const wallMws = items.filter((i) => i.type === 'wall-microwave');
    const fridges = items.filter((i) => i.type === 'fridge' || i.type === 'fridge-counter');
    const overlaps2D = (a, b) => {
      const aw = (a.rot === 90 || a.rot === 270) ? a.d : a.w;
      const ad = (a.rot === 90 || a.rot === 270) ? a.w : a.d;
      const bw = (b.rot === 90 || b.rot === 270) ? b.d : b.w;
      const bd = (b.rot === 90 || b.rot === 270) ? b.w : b.d;
      return Math.abs(a.cx - b.cx) < (aw + bw) * 0.45 && Math.abs(a.cy - b.cy) < (ad + bd) * 0.45;
    };

    // Build every kitchen item
    for (const item of items) {
      const { cx, cy, w, d, rot, type } = item;
      const hw = w / 2;
      const hd = d / 2;
      const t = item.type === 'island' ? islandCol : baseCol;

      if (type === 'base-cabinet' || type === 'corner-base' || type === 'trash-pullout') {
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 4, hd - 2.5, toeCol);
        mb.pushBox(cx, cy, rot, -hw, 4, -hd, hw, baseH, hd, t, { tex: 0, shine: 0.08 });
        drawCabinetFront(item, -hw, hw, 4, baseH, hd, t);
        if (!isCoveredByCounter(item)) {
          mb.pushBox(cx, cy, rot, -hw - 0.2, baseH, -hd, hw + 0.2, ctrTop, hd + 1.2, ctrCol, { tex: 3, uvDiv: 46, shine: 0.28 });
        }
      } else if (type === 'drawer-base') {
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 4, hd - 2.5, toeCol);
        mb.pushBox(cx, cy, rot, -hw, 4, -hd, hw, baseH, hd, t);
        // 3 stacked drawers
        const splits = [[4, 15], [15.4, 25], [25.4, baseH - 0.4]];
        for (const [y0, y1] of splits) {
          mb.pushBox(cx, cy, rot, -hw + 0.5, y0, hd, hw - 0.5, y1, hd + 0.75, shadeRgb(t, 1.03));
          const my = (y0 + y1) / 2;
          mb.pushBox(cx, cy, rot, -3, my - 0.3, hd + 0.8, 3, my + 0.3, hd + 1.5, hwCol, { shine: 0.55 });
        }
        if (!isCoveredByCounter(item)) {
          mb.pushBox(cx, cy, rot, -hw - 0.2, baseH, -hd, hw + 0.2, ctrTop, hd + 1.2, ctrCol, { tex: 3, uvDiv: 46, shine: 0.28 });
        }
      } else if (type === 'sink-base') {
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 4, hd - 2.5, toeCol);
        mb.pushBox(cx, cy, rot, -hw, 4, -hd, hw, baseH, hd, t);
        drawCabinetFront(item, -hw, hw, 4, baseH - 6.5, hd, t);
        // False top drawer panel
        mb.pushBox(cx, cy, rot, -hw + 0.5, baseH - 6, hd, hw - 0.5, baseH - 0.4, hd + 0.75, shadeRgb(t, 1.03));
        // Countertop with dark stainless sink basin
        mb.pushBox(cx, cy, rot, -hw - 0.2, baseH, -hd, hw + 0.2, ctrTop, hd + 1.2, ctrCol, { tex: 3, uvDiv: 46, shine: 0.28 });
        const bw = Math.min(w - 5, 30);
        mb.pushBox(cx, cy, rot, -bw / 2, ctrTop + 0.05, -hd + 3.2, bw / 2, ctrTop + 0.45, hd - 2.8, [0.45, 0.49, 0.53], { tex: 4, shine: 0.5 });
        // Faucet
        mb.pushCylinder(cx, cy, rot, 0, ctrTop, -hd + 2, 0.7, 11, hwCol, 10, 0.65);
        mb.pushBox(cx, cy, rot, -0.5, ctrTop + 10, -hd + 2, 0.5, ctrTop + 11.2, -hd + 8.5, hwCol, { shine: 0.65 });
        mb.pushCylinder(cx, cy, rot, 0, ctrTop + 8, -hd + 8.2, 0.45, 2.5, hwCol, 10, 0.65);
      } else if (type === 'countertop') {
        mb.pushBox(cx, cy, rot, -hw, baseH, -hd, hw, ctrTop, hd, ctrCol, { tex: 3, uvDiv: 46, shine: 0.3 });
      } else if (type === 'tall-pantry') {
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 4, hd - 2.5, toeCol);
        mb.pushBox(cx, cy, rot, -hw, 4, -hd, hw, tallH, hd, t);
        drawCabinetFront(item, -hw, hw, 4, tallH * 0.55, hd, t);
        drawCabinetFront(item, -hw, hw, tallH * 0.55 + 0.5, tallH, hd, t);
      } else if (type === 'wall-cabinet') {
        const overFridge = fridges.some((fr) => overlaps2D(item, fr));
        const yBot = overFridge ? 72.4 : upBot;
        const yTop = Math.max(yBot + 8, upBot + upH);
        mb.pushBox(cx, cy, rot, -hw, yBot, -hd, hw, yTop, hd, upperCol);
        drawCabinetFront(item, -hw, hw, yBot, yTop, hd, upperCol);
      } else if (type === 'wall-microwave') {
        if (wallOvens.some((ov) => overlaps2D(item, ov))) continue;
        mb.pushBox(cx, cy, rot, -hw, upBot, -hd, hw, upBot + 17, hd, steelCol, { tex: 4, shine: 0.45 });
        mb.pushBox(cx, cy, rot, -hw + 2.5, upBot + 3, hd, hw - 7, upBot + 14, hd + 0.6, darkCol, { shine: 0.65 });
        mb.pushBox(cx, cy, rot, hw - 5.5, upBot + 2.5, hd, hw - 2, upBot + 14.5, hd + 0.5, [0.24, 0.27, 0.31], { shine: 0.3 });
        // Cabinet above microwave
        mb.pushBox(cx, cy, rot, -hw, upBot + 17, -hd, hw, upBot + upH, hd, upperCol);
      } else if (type === 'floating-shelf') {
        mb.pushBox(cx, cy, rot, -hw, upBot + 8, -hd, hw, upBot + 10, hd, shadeRgb(baseCol, 0.92), { tex: 1, uvDiv: 24 });
        mb.pushBox(cx, cy, rot, -hw, upBot + 22, -hd, hw, upBot + 24, hd, shadeRgb(baseCol, 0.92), { tex: 1, uvDiv: 24 });
      } else if (type === 'range-hood') {
        mb.pushBox(cx, cy, rot, -hw, upBot + 4, -hd, hw, upBot + 12, hd, steelCol, { tex: 4, shine: 0.5 });
        mb.pushBox(cx, cy, rot, -hw * 0.4, upBot + 12, -hd, hw * 0.4, H, -hd + 10, steelCol, { tex: 4, shine: 0.5 });
      } else if (type === 'fridge' || type === 'fridge-counter') {
        const fh = 72;
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, fh, hd - 2.5, shadeRgb(steelCol, 0.78), { tex: 4, shine: 0.35 });
        // French doors + freezer drawer
        mb.pushBox(cx, cy, rot, -hw + 0.3, 24, hd - 2.5, -0.3, fh - 0.3, hd + 0.5, steelCol, { tex: 4, shine: 0.5 });
        mb.pushBox(cx, cy, rot, 0.3, 24, hd - 2.5, hw - 0.3, fh - 0.3, hd + 0.5, steelCol, { tex: 4, shine: 0.5 });
        mb.pushBox(cx, cy, rot, -hw + 0.3, 1.5, hd - 2.5, hw - 0.3, 23.4, hd + 0.5, steelCol, { tex: 4, shine: 0.5 });
        // Handles
        mb.pushBox(cx, cy, rot, -2.1, 30, hd + 0.6, -1.4, 54, hd + 1.8, shadeRgb(steelCol, 0.65), { shine: 0.7 });
        mb.pushBox(cx, cy, rot, 1.4, 30, hd + 0.6, 2.1, 54, hd + 1.8, shadeRgb(steelCol, 0.65), { shine: 0.7 });
        mb.pushBox(cx, cy, rot, -8, 19.8, hd + 0.6, 8, 20.6, hd + 1.8, shadeRgb(steelCol, 0.65), { shine: 0.7 });
      } else if (type === 'range') {
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, ctrTop, hd, steelCol, { tex: 4, shine: 0.45 });
        // Back control strip
        mb.pushBox(cx, cy, rot, -hw, ctrTop, -hd, hw, ctrTop + 7, -hd + 3.5, shadeRgb(steelCol, 0.9), { tex: 4, shine: 0.5 });
        // Cooktop grate dark deck
        mb.pushBox(cx, cy, rot, -hw + 1, ctrTop, -hd + 4, hw - 1, ctrTop + 0.8, hd - 1, darkCol, { shine: 0.22 });
        const bx = w >= 34 ? [-hw * 0.58, 0, hw * 0.58] : [-hw * 0.46, hw * 0.46];
        const bz = [-hd * 0.32, hd * 0.42];
        for (const x of bx) for (const z of bz) mb.pushCylinder(cx, cy, rot, x, ctrTop + 0.8, z, 3.1, 0.5, [0.24, 0.24, 0.26], 12, 0.2);
        // Oven window & handle
        mb.pushBox(cx, cy, rot, -hw + 3.5, 9, hd, hw - 3.5, 27, hd + 0.5, darkCol, { shine: 0.7 });
        mb.pushBox(cx, cy, rot, -hw + 3.5, 29, hd + 0.5, hw - 3.5, 30, hd + 1.6, shadeRgb(steelCol, 0.7), { shine: 0.7 });
      } else if (type === 'dishwasher') {
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 4, hd - 2, toeCol);
        mb.pushBox(cx, cy, rot, -hw + 0.2, 4, -hd, hw - 0.2, baseH, hd, steelCol, { tex: 4, shine: 0.48 });
        mb.pushBox(cx, cy, rot, -hw + 3, baseH - 4, hd + 0.4, hw - 3, baseH - 3.2, hd + 1.4, shadeRgb(steelCol, 0.65), { shine: 0.7 });
        if (!isCoveredByCounter(item)) {
          mb.pushBox(cx, cy, rot, -hw - 0.2, baseH, -hd, hw + 0.2, ctrTop, hd + 1.2, ctrCol, { tex: 3, uvDiv: 46, shine: 0.28 });
        }
      } else if (type === 'wall-oven' || type === 'oven-mw-stack') {
        const hasStackedMw = type === 'oven-mw-stack' || wallMws.some((mw) => overlaps2D(item, mw));
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 4, hd - 2.5, toeCol);
        mb.pushBox(cx, cy, rot, -hw, 4, -hd, hw, tallH, hd, t);
        // Lower oven
        mb.pushBox(cx, cy, rot, -hw + 1, 20, hd, hw - 1, 47, hd + 0.7, steelCol, { tex: 4, shine: 0.48 });
        mb.pushBox(cx, cy, rot, -hw + 3.5, 24, hd + 0.7, hw - 3.5, 42, hd + 1.0, darkCol, { shine: 0.7 });
        mb.pushBox(cx, cy, rot, -hw + 4, 43.8, hd + 0.9, hw - 4, 44.6, hd + 1.9, shadeRgb(steelCol, 0.7), { shine: 0.7 });
        if (hasStackedMw) {
          mb.pushBox(cx, cy, rot, -hw + 1, 48.5, hd, hw - 1, 66, hd + 0.7, steelCol, { tex: 4, shine: 0.48 });
          mb.pushBox(cx, cy, rot, -hw + 3.5, 52, hd + 0.7, hw - 6, 62.5, hd + 1.0, darkCol, { shine: 0.7 });
          mb.pushBox(cx, cy, rot, -hw + 4, 63.5, hd + 0.9, hw - 4, 64.2, hd + 1.8, shadeRgb(steelCol, 0.7), { shine: 0.7 });
        }
        drawCabinetFront(item, -hw, hw, hasStackedMw ? 67 : 48.5, tallH, hd, t);
      } else if (type === 'microwave' || type === 'wine-fridge') {
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 4, hd - 2, toeCol);
        mb.pushBox(cx, cy, rot, -hw, 4, -hd, hw, baseH, hd, t);
        mb.pushBox(cx, cy, rot, -hw + 1, 5.5, hd, hw - 1, baseH - 1.5, hd + 0.6, darkCol, { shine: 0.65 });
        mb.pushBox(cx, cy, rot, -hw + 3, baseH - 4, hd + 0.8, hw - 3, baseH - 3.2, hd + 1.6, hwCol, { shine: 0.6 });
        if (!isCoveredByCounter(item)) {
          mb.pushBox(cx, cy, rot, -hw - 0.2, baseH, -hd, hw + 0.2, ctrTop, hd + 1.2, ctrCol, { tex: 3, uvDiv: 46, shine: 0.28 });
        }
      } else if (type === 'island') {
        const ov = Math.min(item.overhang || 0, d * 0.45);
        const bodyBack = -hd;
        const bodyFront = hd - ov;
        mb.pushBox(cx, cy, rot, -hw + 1, 0, bodyBack + 1.5, hw - 1, 4, bodyFront - 1.5, shadeRgb(islandCol, 0.42));
        mb.pushBox(cx, cy, rot, -hw + 0.5, 4, bodyBack + 0.5, hw - 0.5, baseH, bodyFront, islandCol);
        // Paneling on seating front side
        if (ov > 0) {
          mb.pushBox(cx, cy, rot, -hw + 2, 6, bodyFront, hw - 2, baseH - 2, bodyFront + 0.6, shadeRgb(islandCol, 0.94));
        }
        // Drawer / door fronts on working back side (-Z)
        mb.pushBox(cx, cy, rot, -hw + 0.5, 4, bodyBack - 0.2, hw - 0.5, baseH, bodyBack + 0.5, shadeRgb(islandCol, 1.03));
        // Stone waterfall / overhang slab
        mb.pushBox(cx, cy, rot, -hw - 0.8, baseH, -hd - 0.8, hw + 0.8, ctrTop + 0.2, hd + 0.8, ctrCol, { tex: 3, uvDiv: 48, shine: 0.32 });
        // Counter stools
        const count = item.stools || 0;
        if (count > 0) {
          const spacing = w / (count + 1);
          for (let i = 1; i <= count; i++) {
            const sx = -hw + spacing * i;
            const sz = hd + 4.8;
            mb.pushCylinder(cx, cy, rot, sx, 23.5, sz, 6.2, 2.2, shadeRgb(baseCol, 0.85), 14, 0.14);
            mb.pushCylinder(cx, cy, rot, sx, 0, sz, 1.0, 23.5, darkCol, 10, 0.3);
            mb.pushCylinder(cx, cy, rot, sx, 0, sz, 5.2, 0.7, darkCol, 12, 0.3);
          }
        }
      } else if (type === 'sink-dropin') {
        mb.pushBox(cx, cy, rot, -hw, ctrTop + 0.1, -hd, hw, ctrTop + 0.6, hd, [0.46, 0.5, 0.54], { tex: 4, shine: 0.55 });
        mb.pushCylinder(cx, cy, rot, 0, ctrTop, -hd + 1.5, 0.7, 10.5, hwCol, 10, 0.65);
        mb.pushBox(cx, cy, rot, -0.45, ctrTop + 9.5, -hd + 1.5, 0.45, ctrTop + 10.6, -hd + 7.5, hwCol, { shine: 0.65 });
      } else if (type === 'cooktop-dropin') {
        mb.pushBox(cx, cy, rot, -hw, ctrTop + 0.1, -hd, hw, ctrTop + 0.65, hd, darkCol, { shine: 0.55 });
        const bx = [-hw * 0.48, hw * 0.48];
        const bz = [-hd * 0.38, hd * 0.38];
        for (const x of bx) for (const z of bz) mb.pushCylinder(cx, cy, rot, x, ctrTop + 0.65, z, 2.8, 0.35, [0.25, 0.25, 0.28], 12, 0.25);
      } else if (type === 'stool') {
        mb.pushCylinder(cx, cy, rot, 0, 23.5, 0, 6.2, 2.2, shadeRgb(baseCol, 0.85), 14, 0.14);
        mb.pushCylinder(cx, cy, rot, 0, 0, 0, 1.0, 23.5, darkCol, 10, 0.3);
      } else if (type === 'dining-table') {
        mb.pushBox(cx, cy, rot, -hw, 28, -hd, hw, 30, hd, shadeRgb(islandCol, 0.95), { tex: 1, uvDiv: 36, shine: 0.16 });
        const lx = hw - 3;
        const lz = hd - 3;
        mb.pushBox(cx, cy, rot, -lx - 1.5, 0, -lz - 1.5, -lx + 1.5, 28, -lz + 1.5, shadeRgb(islandCol, 0.72));
        mb.pushBox(cx, cy, rot, lx - 1.5, 0, -lz - 1.5, lx + 1.5, 28, -lz + 1.5, shadeRgb(islandCol, 0.72));
        mb.pushBox(cx, cy, rot, -lx - 1.5, 0, lz - 1.5, -lx + 1.5, 28, lz + 1.5, shadeRgb(islandCol, 0.72));
        mb.pushBox(cx, cy, rot, lx - 1.5, 0, lz - 1.5, lx + 1.5, 28, lz + 1.5, shadeRgb(islandCol, 0.72));

        // Dining chairs (18"×18" seat at 18"H, backrest to 33.5"H), clamped to table dimensions
        const maxPerSide = Math.max(0, Math.floor(w / 24));
        const maxEnds = d >= 30 ? 2 : 0;
        const sideCount = Math.max(0, Math.min(maxPerSide, item.sideChairs ?? 0));
        const endCount = Math.max(0, Math.min(maxEnds, item.endChairs ?? 0));
        const seatCol = shadeRgb(baseCol, 0.92);
        const legCol = darkCol;
        const drawChair3D = (clx, clz, cRotDeg) => {
          const radT = (rot * Math.PI) / 180;
          const worldX = cx + clx * Math.cos(radT) - clz * Math.sin(radT);
          const worldZ = cy + clx * Math.sin(radT) + clz * Math.cos(radT);
          const totalRot = rot + cRotDeg;
          const chw = 9;
          const chd = 9;
          // Seat cushion
          mb.pushBox(worldX, worldZ, totalRot, -chw, 17, -chd, chw, 19, chd, seatCol, { shine: 0.12 });
          // Backrest on +Z edge (outer side facing inward toward table)
          mb.pushBox(worldX, worldZ, totalRot, -chw, 19, chd - 2, chw, 33.5, chd, seatCol, { shine: 0.12 });
          // 4 slender legs
          mb.pushBox(worldX, worldZ, totalRot, -chw + 0.8, 0, -chd + 0.8, -chw + 2.2, 17, -chd + 2.2, legCol);
          mb.pushBox(worldX, worldZ, totalRot, chw - 2.2, 0, -chd + 0.8, chw - 0.8, 17, -chd + 2.2, legCol);
          mb.pushBox(worldX, worldZ, totalRot, -chw + 0.8, 0, chd - 2.2, -chw + 2.2, 17, chd - 0.8, legCol);
          mb.pushBox(worldX, worldZ, totalRot, chw - 2.2, 0, chd - 2.2, chw - 0.8, 17, chd - 0.8, legCol);
        };
        const tuck = 4;
        if (sideCount > 0) {
          const spacing = w / (sideCount + 1);
          for (let i = 1; i <= sideCount; i++) {
            const sx = -hw + spacing * i;
            drawChair3D(sx, hd + 9 - tuck, 0);
            drawChair3D(sx, -hd - 9 + tuck, 180);
          }
        }
        if (endCount >= 1) drawChair3D(-hw - 9 + tuck, 0, 90);
        if (endCount >= 2) drawChair3D(hw + 9 - tuck, 0, 270);
      } else if (type === 'vanity-single' || type === 'vanity-double') {
        const vanTop = baseH + ctrT;
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 4, hd - 2.2, toeCol);
        mb.pushBox(cx, cy, rot, -hw, 4, -hd, hw, baseH, hd, baseCol);
        drawCabinetFront(item, -hw, hw, 4, baseH, hd, baseCol);
        // Stone countertop
        mb.pushBox(cx, cy, rot, -hw - 0.3, baseH, -hd, hw + 0.3, vanTop, hd + 1, ctrCol, { tex: 3, uvDiv: 40, shine: 0.3 });
        // 1 or 2 recessed porcelain basins + faucets
        const basinXs = type === 'vanity-double' ? [-hw * 0.48, hw * 0.48] : [0];
        const bW = type === 'vanity-double' ? Math.min(19, w * 0.34) : Math.min(20, w * 0.56);
        for (const bx of basinXs) {
          mb.pushBox(cx, cy, rot, bx - bW / 2, vanTop + 0.05, -hd + 4, bx + bW / 2, vanTop + 0.45, hd - 3.5, [0.95, 0.96, 0.97], { shine: 0.55 });
          mb.pushBox(cx, cy, rot, bx - bW / 2 + 1.4, vanTop + 0.12, -hd + 5.2, bx + bW / 2 - 1.4, vanTop + 0.5, hd - 4.8, [0.82, 0.85, 0.88], { shine: 0.4 });
          mb.pushCylinder(cx, cy, rot, bx, vanTop, -hd + 2.2, 0.65, 7.5, hwCol, 10, 0.68);
          mb.pushBox(cx, cy, rot, bx - 0.45, vanTop + 6.8, -hd + 2.2, bx + 0.45, vanTop + 7.8, -hd + 7.2, hwCol, { shine: 0.68 });
        }
      } else if (type === 'basin-dropin') {
        const vanTop = baseH + ctrT;
        mb.pushBox(cx, cy, rot, -hw, vanTop + 0.1, -hd, hw, vanTop + 0.6, hd, [0.96, 0.97, 0.98], { shine: 0.55 });
        mb.pushCylinder(cx, cy, rot, 0, vanTop, -hd + 1.4, 0.6, 7.2, hwCol, 10, 0.68);
      } else if (type === 'toilet' || type === 'toilet-wall') {
        const porc = [0.96, 0.96, 0.95];
        const bowlZ = type === 'toilet-wall' ? 2 : 5;
        if (type === 'toilet') {
          // Pedestal base
          mb.pushBox(cx, cy, rot, -5.2, 0, -hd + 4, 5.2, 14.5, bowlZ + 4, shadeRgb(porc, 0.94), { shine: 0.4 });
          // Rear cistern tank
          mb.pushBox(cx, cy, rot, -7.8, 14.5, -hd + 0.5, 7.8, 30, -hd + 8.8, porc, { shine: 0.55 });
          mb.pushBox(cx, cy, rot, -8.1, 30, -hd + 0.3, 8.1, 31.4, -hd + 9.1, shadeRgb(porc, 1.02), { shine: 0.6 });
          // Flush handle
          mb.pushBox(cx, cy, rot, -8.4, 27.5, -hd + 7.2, -7.7, 28.5, -hd + 8.4, hwCol, { shine: 0.7 });
        } else {
          // In-wall flush plate
          mb.pushBox(cx, cy, rot, -4.5, 34, -hd, 4.5, 40, -hd + 0.6, hwCol, { shine: 0.55 });
        }
        // Elongated bowl + seat lid
        const seatY = type === 'toilet-wall' ? 15.5 : 15;
        mb.pushCylinder(cx, cy, rot, 0, seatY - 7, bowlZ, 7.2, 7.5, porc, 14, 0.55);
        mb.pushBox(cx, cy, rot, -7.2, seatY - 6, -hd + (type === 'toilet-wall' ? 0.4 : 8.5), 7.2, seatY + 0.8, bowlZ + 0.5, porc, { shine: 0.5 });
        mb.pushCylinder(cx, cy, rot, 0, seatY + 0.6, bowlZ, 7.4, 1.2, shadeRgb(porc, 0.98), 14, 0.62);
      } else if (type === 'bidet') {
        const porc = [0.96, 0.96, 0.95];
        mb.pushBox(cx, cy, rot, -4.8, 0, -hd + 3.5, 4.8, 13.5, 7, shadeRgb(porc, 0.94), { shine: 0.4 });
        mb.pushCylinder(cx, cy, rot, 0, 7, 4, 6.8, 8, porc, 14, 0.55);
        mb.pushCylinder(cx, cy, rot, 0, 14.5, -hd + 4.5, 0.6, 5.2, hwCol, 10, 0.68);
      } else if (type === 'shower-walkin') {
        // Low-curb tiled pan + interior tile accent walls behind it
        const panCol = shadeRgb(ctrCol, 0.93);
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 2.2, hd, panCol, { tex: 2, uvDiv: 24, shine: 0.16 });
        mb.pushCylinder(cx, cy, rot, 0, 2.2, 0, 1.8, 0.2, darkCol, 12, 0.4);
        // Back & side wet tile accent panels
        const shH = Math.min(H - 6, 84);
        mb.pushBox(cx, cy, rot, -hw, 2.2, -hd, hw, shH, -hd + 0.6, bsCol, { tex: 2, uvDiv: 28, shine: 0.18 });
        // Rainfall showerhead column on back wall
        mb.pushCylinder(cx, cy, rot, 0, 26, -hd + 1.4, 0.55, 50, hwCol, 10, 0.68);
        mb.pushBox(cx, cy, rot, -0.5, 75, -hd + 1.2, 0.5, 76, -hd + 11, hwCol, { shine: 0.68 });
        mb.pushCylinder(cx, cy, rot, 0, 74, -hd + 11, 4.2, 0.7, hwCol, 14, 0.7);
        // Curb + frameless glass enclosure panel on front (+Z) and left/right edge
        mb.pushBox(cx, cy, rot, -hw, 2.2, hd - 1.2, hw, 4.0, hd, ctrCol, { tex: 3, uvDiv: 30, shine: 0.26 });
        mb.pushBox(cx, cy, rot, -hw + 0.4, 4, hd - 0.8, hw * 0.55, 78, hd - 0.2, glassCol, { alpha: 0.28, shine: 0.75 });
        mb.pushBox(cx, cy, rot, hw * 0.55 - 0.5, 36, hd - 1.4, hw * 0.55 + 0.2, 48, hd + 0.5, hwCol, { shine: 0.7 });
      } else if (type === 'tub-alcove') {
        const porc = [0.96, 0.97, 0.98];
        // Skirted outer shell
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 18.5, hd, porc, { shine: 0.42 });
        // Inner water basin visual recess
        mb.pushBox(cx, cy, rot, -hw + 3.5, 18.2, -hd + 3.5, hw - 3.5, 18.8, hd - 3.5, [0.80, 0.88, 0.92], { shine: 0.6 });
        // Wall filler spout on side
        mb.pushBox(cx, cy, rot, -hw, 20, -1, -hw + 6, 21.2, 1, hwCol, { shine: 0.68 });
        mb.pushCylinder(cx, cy, rot, -hw + 0.5, 22, 0, 0.6, 52, hwCol, 10, 0.68);
        mb.pushBox(cx, cy, rot, -hw + 0.5, 73, -0.5, -hw + 10, 74, 0.5, hwCol, { shine: 0.68 });
        mb.pushCylinder(cx, cy, rot, -hw + 10, 72, 0, 3.2, 0.8, hwCol, 12, 0.7);
      } else if (type === 'tub-freestanding') {
        const porc = [0.97, 0.97, 0.96];
        mb.pushBox(cx, cy, rot, -hw + 2, 0, -hd + 2, hw - 2, 19.5, hd - 2, porc, { shine: 0.52 });
        mb.pushCylinder(cx, cy, rot, -hw + 10, 0, 0, hd - 2, 19.5, porc, 16, 0.52);
        mb.pushCylinder(cx, cy, rot, hw - 10, 0, 0, hd - 2, 19.5, porc, 16, 0.52);
        mb.pushBox(cx, cy, rot, -hw + 6, 19.2, -hd + 5.5, hw - 6, 19.8, hd - 5.5, [0.82, 0.89, 0.93], { shine: 0.65 });
        // Floor-mounted tub filler
        mb.pushCylinder(cx, cy, rot, 0, 0, -hd - 2, 0.8, 34, hwCol, 10, 0.7);
        mb.pushBox(cx, cy, rot, -0.5, 32.5, -hd - 2, 0.5, 33.8, -hd + 6, hwCol, { shine: 0.7 });
      } else if (type === 'shower-bench') {
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 18, hd, shadeRgb(baseCol, 0.9), { tex: 1, uvDiv: 24, shine: 0.14 });
      } else if (type === 'glass-partition') {
        mb.pushBox(cx, cy, rot, -hw, 2, -0.4, hw, 78, 0.4, glassCol, { alpha: 0.28, shine: 0.75 });
      } else if (type === 'linen-tower') {
        mb.pushBox(cx, cy, rot, -hw, 0, -hd, hw, 4, hd - 2.2, toeCol);
        mb.pushBox(cx, cy, rot, -hw, 4, -hd, hw, tallH, hd, baseCol);
        drawCabinetFront(item, -hw, hw, 4, tallH * 0.45, hd, baseCol);
        drawCabinetFront(item, -hw, hw, tallH * 0.45 + 0.5, tallH, hd, baseCol);
      } else if (type === 'mirror') {
        const mBot = upBot;
        const mTop = Math.min(H - 6, upBot + upH);
        mb.pushBox(cx, cy, rot, -hw, mBot, -hd, hw, mTop, -hd + 1.2, hwCol, { shine: 0.55 });
        mb.pushBox(cx, cy, rot, -hw + 1.2, mBot + 1.2, -hd + 1.1, hw - 1.2, mTop - 1.2, -hd + 1.6, [0.76, 0.85, 0.92], { shine: 0.9 });
      } else if (type === 'medicine-cab') {
        const mBot = upBot;
        const mTop = Math.min(H - 6, upBot + upH);
        mb.pushBox(cx, cy, rot, -hw, mBot, -hd, hw, mTop, hd, upperCol);
        mb.pushBox(cx, cy, rot, -hw + 0.6, mBot + 0.6, hd, hw - 0.6, mTop - 0.6, hd + 0.6, [0.76, 0.85, 0.92], { shine: 0.9 });
      } else if (type === 'towel-bar') {
        mb.pushCylinder(cx, cy, rot, -hw + 1.5, 42, -hd + 1, 0.6, 1.2, hwCol, 8, 0.65);
        mb.pushCylinder(cx, cy, rot, hw - 1.5, 42, -hd + 1, 0.6, 1.2, hwCol, 8, 0.65);
        mb.pushBox(cx, cy, rot, -hw + 1.5, 42, -hd + 2.5, hw - 1.5, 43, -hd + 3.5, hwCol, { shine: 0.68 });
        mb.pushBox(cx, cy, rot, -hw + 1.5, 36, -hd + 2.5, hw - 1.5, 37, -hd + 3.5, hwCol, { shine: 0.68 });
      }
    }

    return new Float32Array(mb.data);
  }

  // ---- Controller Class ----
  class Kitchen3DController {
    constructor(canvas, errorEl) {
      this.canvas = canvas;
      this.errorEl = errorEl;
      this.gl = null;
      this.program = null;
      this.textures = [];
      this.vbo = null;
      this.vertCount = 0;
      this.data = null;
      this.theme = { ...THEME_PRESETS[0] };
      this.heights = { ...DEFAULT_HEIGHTS };
      this.cutaway = true;
      this.activeCam = 'corner-sw';

      this.cam = {
        yaw: -0.68,
        pitch: 0.48,
        dist: 260,
        target: [84, 34, 72],
      };

      this.dragging = null;
      this.lastCutawayKey = '';
      this.initGL();
      this.bindEvents();
    }

    initGL() {
      const gl = this.canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
      if (!gl) {
        if (this.errorEl) {
          this.errorEl.textContent = 'WebGL is unavailable in this browser. Try opening in Chrome, Safari, or Firefox.';
          this.errorEl.hidden = false;
        }
        return;
      }
      this.gl = gl;
      this.program = createProgram(gl);
      this.textures = createTextures(gl);
      this.vbo = gl.createBuffer();
      gl.useProgram(this.program);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0.89, 0.91, 0.94, 1);

      this.attribs = {
        pos: gl.getAttribLocation(this.program, 'aPos'),
        norm: gl.getAttribLocation(this.program, 'aNorm'),
        uv: gl.getAttribLocation(this.program, 'aUv'),
        color: gl.getAttribLocation(this.program, 'aColor'),
        tex: gl.getAttribLocation(this.program, 'aTex'),
        shine: gl.getAttribLocation(this.program, 'aShine'),
      };
      this.uniforms = {
        vp: gl.getUniformLocation(this.program, 'uVP'),
        camPos: gl.getUniformLocation(this.program, 'uCamPos'),
        tex: [
          gl.getUniformLocation(this.program, 'uTex0'),
          gl.getUniformLocation(this.program, 'uTex1'),
          gl.getUniformLocation(this.program, 'uTex2'),
          gl.getUniformLocation(this.program, 'uTex3'),
          gl.getUniformLocation(this.program, 'uTex4'),
        ],
      };

      this.textures.forEach((tex, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.uniform1i(this.uniforms.tex[i], i);
      });
    }

    getEye() {
      const { yaw, pitch, dist, target } = this.cam;
      const cp = Math.cos(pitch);
      return [
        target[0] + Math.sin(yaw) * cp * dist,
        target[1] + Math.sin(pitch) * dist,
        target[2] + Math.cos(yaw) * cp * dist,
      ];
    }

    computeCutaway(eye) {
      if (!this.cutaway || !this.data) return { n: false, s: false, w: false, e: false };
      const { w, d } = this.data.room;
      return {
        n: eye[2] < 2,
        s: eye[2] > d - 2,
        w: eye[0] < 2,
        e: eye[0] > w - 2,
      };
    }

    setData(data, theme, heights) {
      this.data = data;
      if (theme) this.theme = { ...this.theme, ...theme };
      if (heights) this.heights = { ...this.heights, ...heights };
      this.lastCutawayKey = '';
      this.render();
    }

    setCutaway(flag) {
      this.cutaway = !!flag;
      this.lastCutawayKey = '';
      this.render();
    }

    // Automatically find the room's open viewing side (average front vector of perimeter cabinetry)
    getOpenDirection() {
      const data = this.data;
      if (!data || !data.items || !data.items.length) return { x: -0.45, z: 0.89 };
      let ox = 0;
      let oz = 0;
      const wallTypes = new Set([
        'base-cabinet', 'drawer-base', 'sink-base', 'corner-base', 'trash-pullout',
        'tall-pantry', 'fridge', 'fridge-counter', 'range', 'dishwasher',
        'wall-oven', 'oven-mw-stack', 'microwave', 'wine-fridge',
        'vanity-single', 'vanity-double', 'shower-walkin', 'tub-alcove', 'tub-freestanding',
        'toilet', 'toilet-wall', 'bidet', 'linen-tower',
      ]);
      for (const it of data.items) {
        if (!wallTypes.has(it.type)) continue;
        const rad = ((it.rot || 0) * Math.PI) / 180;
        ox += -Math.sin(rad);
        oz += Math.cos(rad);
      }
      const len = Math.hypot(ox, oz);
      if (len < 0.01) return { x: -0.45, z: 0.89 };
      return { x: ox / len, z: oz / len };
    }

    setCameraPreset(preset) {
      if (!this.data) return;
      const { w, d } = this.data.room;
      const span = Math.max(w, d);
      const open = this.getOpenDirection();
      const openYaw = Math.atan2(open.x, open.z);
      this.activeCam = preset;
      if (preset === 'corner-sw') {
        // Primary open corner looking diagonally into the main cabinet walls
        this.cam = {
          yaw: openYaw - 0.18,
          pitch: 0.34,
          dist: span * 1.18,
          target: [w * 0.5 - open.x * w * 0.14, 38, d * 0.5 - open.z * d * 0.14],
        };
      } else if (preset === 'corner-se') {
        // Secondary open angle swept around the open side
        this.cam = {
          yaw: openYaw + 0.58,
          pitch: 0.34,
          dist: span * 1.18,
          target: [w * 0.5 - open.x * w * 0.1, 38, d * 0.5 - open.z * d * 0.1],
        };
      } else if (preset === 'sink') {
        const sink = this.data.items.find((i) => i.role === 'sink' || i.role === 'vanity');
        if (sink) {
          const rad = ((sink.rot || 0) * Math.PI) / 180;
          const fx = -Math.sin(rad);
          const fz = Math.cos(rad);
          this.cam = {
            yaw: Math.atan2(fx, fz),
            pitch: 0.22,
            dist: span * 0.92,
            target: [sink.cx, 40, sink.cy],
          };
        } else {
          this.cam = { yaw: openYaw, pitch: 0.24, dist: span * 1.05, target: [w * 0.5, 38, d * 0.5] };
        }
      } else if (preset === 'island') {
        const isl = this.data.items.find((i) => i.type === 'island' || i.role === 'wet');
        if (isl) {
          const rad = ((isl.rot || 0) * Math.PI) / 180;
          const fx = -Math.sin(rad);
          const fz = Math.cos(rad);
          const iyaw = Math.atan2(fx + open.x * 0.45, fz + open.z * 0.45);
          this.cam = {
            yaw: iyaw,
            pitch: 0.28,
            dist: span * 0.96,
            target: [isl.cx, 36, isl.cy],
          };
        } else {
          this.cam = { yaw: openYaw, pitch: 0.28, dist: span * 1.05, target: [w * 0.5, 34, d * 0.5] };
        }
      } else if (preset === 'overview') {
        this.cam = {
          yaw: openYaw,
          pitch: 1.0,
          dist: span * 1.62,
          target: [w * 0.5, 22, d * 0.5],
        };
      }
      this.lastCutawayKey = '';
      this.render();
    }

    uploadGeometry(cutawayFlags) {
      const gl = this.gl;
      if (!gl || !this.data) return;
      const verts = buildKitchenMesh(this.data, this.theme, this.heights, cutawayFlags);
      this.vertCount = verts.length / 14;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

      const stride = 14 * 4;
      gl.enableVertexAttribArray(this.attribs.pos);
      gl.vertexAttribPointer(this.attribs.pos, 3, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(this.attribs.norm);
      gl.vertexAttribPointer(this.attribs.norm, 3, gl.FLOAT, false, stride, 3 * 4);
      gl.enableVertexAttribArray(this.attribs.uv);
      gl.vertexAttribPointer(this.attribs.uv, 2, gl.FLOAT, false, stride, 6 * 4);
      gl.enableVertexAttribArray(this.attribs.color);
      gl.vertexAttribPointer(this.attribs.color, 4, gl.FLOAT, false, stride, 8 * 4);
      gl.enableVertexAttribArray(this.attribs.tex);
      gl.vertexAttribPointer(this.attribs.tex, 1, gl.FLOAT, false, stride, 12 * 4);
      gl.enableVertexAttribArray(this.attribs.shine);
      gl.vertexAttribPointer(this.attribs.shine, 1, gl.FLOAT, false, stride, 13 * 4);
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(rect.width * dpr);
      const ph = Math.round(rect.height * dpr);
      if (this.canvas.width !== pw || this.canvas.height !== ph) {
        this.canvas.width = pw;
        this.canvas.height = ph;
      }
    }

    render(skipResize = false) {
      const gl = this.gl;
      if (!gl || !this.data) return;
      if (!skipResize) this.resize();
      if (this.canvas.width === 0 || this.canvas.height === 0) return;

      const eye = this.getEye();
      const cutawayFlags = this.computeCutaway(eye);
      const key = `${cutawayFlags.n}${cutawayFlags.s}${cutawayFlags.w}${cutawayFlags.e}`;
      if (key !== this.lastCutawayKey) {
        this.uploadGeometry(cutawayFlags);
        this.lastCutawayKey = key;
      }

      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const aspect = this.canvas.width / this.canvas.height;
      const proj = mat4Perspective((46 * Math.PI) / 180, aspect, 2, 1600);
      const view = mat4LookAt(eye, this.cam.target, [0, 1, 0]);
      const vp = mat4Mul(proj, view);

      gl.uniformMatrix4fv(this.uniforms.vp, false, vp);
      gl.uniform3f(this.uniforms.camPos, eye[0], eye[1], eye[2]);
      gl.drawArrays(gl.TRIANGLES, 0, this.vertCount);
    }

    downloadSnapshot(filename, fixedSize = false) {
      const prevW = this.canvas.width;
      const prevH = this.canvas.height;
      if (fixedSize || prevW === 0 || prevH === 0) {
        this.canvas.width = 1280;
        this.canvas.height = 720;
        this.render(true);
      } else {
        this.render(false);
      }
      const url = this.canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      if (fixedSize && prevW > 0 && prevH > 0) {
        this.canvas.width = prevW;
        this.canvas.height = prevH;
      }
    }

    captureFourAngles(prefix = 'kitchen') {
      const slug = String(prefix || 'kitchen').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'kitchen';
      const angles = [
        { id: 'corner-sw', file: `${slug}-3d-angle-1-corner-a.png` },
        { id: 'corner-se', file: `${slug}-3d-angle-2-corner-b.png` },
        { id: 'sink', file: `${slug}-3d-angle-3-sink.png` },
        { id: 'overview', file: `${slug}-3d-angle-4-overview.png` },
      ];
      const prev = { ...this.cam, target: [...this.cam.target] };
      angles.forEach((a, idx) => {
        setTimeout(() => {
          this.setCameraPreset(a.id);
          this.downloadSnapshot(a.file, true);
          if (idx === angles.length - 1) {
            setTimeout(() => {
              this.cam = prev;
              this.lastCutawayKey = '';
              this.render();
            }, 180);
          }
        }, idx * 450);
      });
    }

    bindEvents() {
      const pointers = new Map();
      let pinch = null;
      const getPinch = () => {
        const pts = Array.from(pointers.values());
        return {
          dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1,
          midX: (pts[0].x + pts[1].x) / 2,
          midY: (pts[0].y + pts[1].y) / 2,
        };
      };

      this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
      this.canvas.addEventListener('pointerdown', (e) => {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 2) {
          this.dragging = null;
          const p = getPinch();
          pinch = {
            dist: p.dist,
            midX: p.midX,
            midY: p.midY,
            camDist: this.cam.dist,
            target: [...this.cam.target],
          };
          try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
          return;
        }
        this.dragging = {
          pan: e.button === 2 || e.shiftKey,
          x: e.clientX,
          y: e.clientY,
          yaw: this.cam.yaw,
          pitch: this.cam.pitch,
          target: [...this.cam.target],
        };
        try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      });
      this.canvas.addEventListener('pointermove', (e) => {
        if (pointers.has(e.pointerId)) {
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }
        if (pinch && pointers.size >= 2) {
          const p = getPinch();
          const scale = pinch.dist / p.dist;
          this.cam.dist = Math.max(60, Math.min(680, pinch.camDist * scale));
          const dx = p.midX - pinch.midX;
          const dy = p.midY - pinch.midY;
          const speed = this.cam.dist * 0.002;
          const sy = Math.sin(this.cam.yaw);
          const cy = Math.cos(this.cam.yaw);
          this.cam.target[0] = pinch.target[0] - cy * dx * speed;
          this.cam.target[2] = pinch.target[2] + sy * dx * speed;
          this.cam.target[1] = Math.max(0, Math.min(100, pinch.target[1] + dy * speed));
          this.render();
          return;
        }
        if (!this.dragging) return;
        const dx = e.clientX - this.dragging.x;
        const dy = e.clientY - this.dragging.y;
        if (this.dragging.pan) {
          const speed = this.cam.dist * 0.002;
          const sy = Math.sin(this.cam.yaw);
          const cy = Math.cos(this.cam.yaw);
          this.cam.target[0] = this.dragging.target[0] - cy * dx * speed;
          this.cam.target[2] = this.dragging.target[2] + sy * dx * speed;
          this.cam.target[1] = Math.max(0, Math.min(100, this.dragging.target[1] + dy * speed));
        } else {
          this.cam.yaw = this.dragging.yaw - dx * 0.0075;
          this.cam.pitch = Math.max(0.08, Math.min(1.42, this.dragging.pitch + dy * 0.0065));
        }
        this.render();
      });
      const endPtr = (e) => {
        pointers.delete(e.pointerId);
        if (pointers.size < 2) pinch = null;
        this.dragging = null;
        try { this.canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      };
      this.canvas.addEventListener('pointerup', endPtr);
      this.canvas.addEventListener('pointercancel', endPtr);
      this.canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 1.09 : 0.91;
        this.cam.dist = Math.max(60, Math.min(680, this.cam.dist * factor));
        this.render();
      }, { passive: false });
      window.addEventListener('resize', () => {
        if (!this.canvas.closest('[hidden]')) this.render();
      });
    }
  }

  window.Kitchen3D = {
    THEME_PRESETS,
    BATHROOM_THEME_PRESETS,
    DEFAULT_HEIGHTS,
    DEFAULT_BATH_HEIGHTS,
    getThemePresetsForType,
    create(canvas, errorEl) {
      return new Kitchen3DController(canvas, errorEl);
    },
  };
})();
