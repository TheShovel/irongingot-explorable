(function () {
  "use strict";
  var IG = window.IG;
  var canvas = IG.$("#voxelCanvas");
  if (!canvas) {
    return;
  }

  var stage = IG.$("#voxelStage");
  var seedInput = IG.$("#voxelSeed");
  var diceBtn = IG.$("#voxelDice");
  var replayBtn = IG.$("#replayBuild");
  var orbitBtn = IG.$("#toggleOrbit");
  var bordersBox = IG.$("#toggleBorders");
  var radiusBox = IG.$("#viewRadius");
  var zoomInBtn = IG.$("#zoomIn");
  var zoomOutBtn = IG.$("#zoomOut");
  var resetBtn = IG.$("#resetView");
  var fallback = IG.$("#webglFallback");
  var cacheGrid = IG.$("#cacheGrid");

  var CACHE_CAP = 24;
  var MARGIN = 6;
  var H = IG.WORLD_H;
  var SECTION_COUNT = 20;
  var BLOCK = {
    AIR: 0,
    STONE: 1,
    DIRT: 2,
    GRASS: 3,
    GRASS_LUSH: 4,
    GRASS_DRY: 5,
    SAND: 6,
    SNOW: 7,
    WATER: 8,
    LOG: 9,
    LEAVES: 10,
    PINE: 11,
    GRAVEL: 12,
    ROCK: 13
  };

  function C(r, g, b) {
    return [r / 255, g / 255, b / 255];
  }

  var PALETTE = [
    null,
    { top: C(126, 132, 139), side: C(106, 113, 121) },
    { top: C(124, 85, 58), side: C(112, 77, 52) },
    { top: C(101, 178, 86), side: C(116, 92, 64) },
    { top: C(72, 150, 88), side: C(96, 112, 72) },
    { top: C(164, 168, 86), side: C(130, 130, 76) },
    { top: C(224, 206, 150), side: C(205, 186, 132) },
    { top: C(238, 243, 246), side: C(212, 222, 232) },
    null,
    { top: C(162, 128, 86), side: C(104, 76, 50) },
    { top: C(78, 150, 80), side: C(56, 116, 62) },
    { top: C(66, 124, 100), side: C(48, 98, 82) },
    { top: C(138, 132, 124), side: C(114, 110, 104) },
    { top: C(150, 138, 122), side: C(126, 116, 104) }
  ];
  var WATER_TOP = C(72, 148, 202);
  var WATER_SIDE = C(48, 112, 168);

  var FACES = [
    { d: [0, 1, 0], s: 1.0, top: true, v: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 0], [1, 1, 1], [0, 1, 1]] },
    { d: [0, -1, 0], s: 0.46, top: false, v: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [0, 0, 0], [1, 0, 1], [1, 0, 0]] },
    { d: [1, 0, 0], s: 0.82, top: false, v: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 0, 0], [1, 1, 1], [1, 1, 0]] },
    { d: [-1, 0, 0], s: 0.68, top: false, v: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1]] },
    { d: [0, 0, 1], s: 0.88, top: false, v: [[1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] },
    { d: [0, 0, -1], s: 0.62, top: false, v: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]] }
  ];

  function topBlockFor(kind) {
    if (kind === "snow") return BLOCK.SNOW;
    if (kind === "rock") return BLOCK.ROCK;
    if (kind === "sand") return BLOCK.SAND;
    if (kind === "gravel") return BLOCK.GRAVEL;
    if (kind === "grass_lush") return BLOCK.GRASS_LUSH;
    if (kind === "grass_dry") return BLOCK.GRASS_DRY;
    return BLOCK.GRASS;
  }

  function buildWorld(seed, radius) {
    var n = radius * 2 + 1;
    var side = n * 16;
    var W = side + MARGIN * 2;
    var D = W;
    var grid = new Uint8Array(W * H * D);
    var heights = new Int16Array(W * D);
    var ox = -MARGIN;
    var oz = -MARGIN;
    var lx, lz, y;

    for (lz = 0; lz < D; lz++) {
      var wz = oz + lz;
      for (lx = 0; lx < W; lx++) {
        var wx = ox + lx;
        var h = IG.clamp(Math.floor(IG.heightAt(wx, wz, seed)), 0, H - 1);
        heights[lz * W + lx] = h;
        var kind = IG.surfaceKind(h, wx, wz, seed);
        var top = topBlockFor(kind);
        var fill = kind === "sand" || kind === "gravel" ? BLOCK.SAND : BLOCK.DIRT;
        var colBase = (lz * W + lx) * H;
        var deep = Math.max(0, h - 3);
        for (y = 0; y < deep; y++) {
          grid[colBase + y] = BLOCK.STONE;
        }
        for (y = deep; y < h; y++) {
          grid[colBase + y] = fill;
        }
        grid[colBase + h] = top;
        if (h < IG.SEA) {
          for (y = h + 1; y <= IG.SEA && y < H; y++) {
            grid[colBase + y] = BLOCK.WATER;
          }
        }
      }
    }

    function getHeight(wx, wz) {
      var gx = wx - ox;
      var gz = wz - oz;
      if (gx >= 0 && gx < W && gz >= 0 && gz < D) {
        return heights[gz * W + gx];
      }
      return Math.floor(IG.heightAt(wx, wz, seed));
    }

    function setBlock(gx, gy, gz, block, onlyAir) {
      if (gx < 0 || gx >= W || gz < 0 || gz >= D || gy < 0 || gy >= H) {
        return;
      }
      var idx = (gz * W + gx) * H + gy;
      if (onlyAir && grid[idx] !== BLOCK.AIR) {
        return;
      }
      grid[idx] = block;
    }

    function leafLayer(cx0, cy0, cz0, radius, block) {
      for (var dz = -radius; dz <= radius; dz++) {
        for (var dx = -radius; dx <= radius; dx++) {
          if (radius > 1 && Math.abs(dx) === radius && Math.abs(dz) === radius) {
            continue;
          }
          setBlock(cx0 + dx, cy0, cz0 + dz, block, true);
        }
      }
    }

    var c0 = Math.floor(ox / 7) - 1;
    var c1 = Math.floor((ox + W) / 7) + 1;
    var z0c = Math.floor(oz / 7) - 1;
    var z1c = Math.floor((oz + D) / 7) + 1;
    for (var cz = z0c; cz <= z1c; cz++) {
      for (var cx = c0; cx <= c1; cx++) {
        var tree = IG.treeForCell(cx, cz, seed, getHeight);
        if (!tree) {
          continue;
        }
        var gx0 = tree.wx - ox;
        var gz0 = tree.wz - oz;
        var th = tree.h;
        var ty;
        if (tree.kind === 2) {
          for (ty = th + 1; ty <= th + 6; ty++) {
            setBlock(gx0, ty, gz0, BLOCK.LOG, false);
          }
          leafLayer(gx0, th + 3, gz0, 2, BLOCK.PINE);
          leafLayer(gx0, th + 4, gz0, 2, BLOCK.PINE);
          leafLayer(gx0, th + 5, gz0, 1, BLOCK.PINE);
          leafLayer(gx0, th + 6, gz0, 1, BLOCK.PINE);
          leafLayer(gx0, th + 7, gz0, 0, BLOCK.PINE);
        } else {
          for (ty = th + 1; ty <= th + 4; ty++) {
            setBlock(gx0, ty, gz0, BLOCK.LOG, false);
          }
          leafLayer(gx0, th + 3, gz0, 1, BLOCK.LEAVES);
          leafLayer(gx0, th + 4, gz0, 2, BLOCK.LEAVES);
          leafLayer(gx0, th + 5, gz0, 2, BLOCK.LEAVES);
          leafLayer(gx0, th + 6, gz0, 1, BLOCK.LEAVES);
        }
      }
    }

    var maxH = 0;
    var sum = 0;
    for (var z = 0; z < side; z++) {
      for (var x = 0; x < side; x++) {
        var hh = heights[(MARGIN + z) * W + (MARGIN + x)];
        if (hh > maxH) maxH = hh;
        sum += hh;
      }
    }

    return {
      seed: seed,
      radius: radius,
      n: n,
      side: side,
      W: W,
      D: D,
      ox: ox,
      oz: oz,
      grid: grid,
      heights: heights,
      maxH: maxH,
      avgHeight: sum / (side * side)
    };
  }

  function buildChunk(world, ccx, ccz) {
    var W = world.W;
    var grid = world.grid;
    var x0 = ccx * 16;
    var z0 = ccz * 16;
    var minG = MARGIN;
    var maxG = MARGIN + world.side;
    var solid = [];
    var water = [];

    function at(gx, gy, gz) {
      if (gy < 0 || gy >= H) return 0;
      if (gx < minG || gx >= maxG || gz < minG || gz >= maxG) return 0;
      return grid[((gz * W) + gx) * H + gy];
    }

    function pushFace(arr, px, py, pz, face, base, shade) {
      var verts = face.v;
      var r = base[0] * shade;
      var g = base[1] * shade;
      var b = base[2] * shade;
      if (r > 1) r = 1;
      if (g > 1) g = 1;
      if (b > 1) b = 1;
      for (var k = 0; k < 6; k++) {
        var v = verts[k];
        arr.push(px + v[0], py + v[1], pz + v[2], r, g, b);
      }
    }

    for (var lz = 0; lz < 16; lz++) {
      var gz = MARGIN + z0 + lz;
      var wz = z0 + lz;
      for (var lx = 0; lx < 16; lx++) {
        var gx = MARGIN + x0 + lx;
        var wx = x0 + lx;
        var baseIndex = (gz * W + gx) * H;
        for (var y = 0; y < H; y++) {
          var b = grid[baseIndex + y];
          if (b === BLOCK.AIR) {
            continue;
          }
          var jh = Math.imul(wx, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(wz, 83492791);
          var jitter = 0.93 + (((jh >>> 0) % 1000) / 1000) * 0.13;
          if (b === BLOCK.WATER) {
            for (var wf = 0; wf < FACES.length; wf++) {
              if (wf === 1) {
                continue;
              }
              var wface = FACES[wf];
              var wnb = at(gx + wface.d[0], y + wface.d[1], gz + wface.d[2]);
              if (wnb !== BLOCK.AIR) {
                continue;
              }
              pushFace(water, wx, y, wz, wface, wface.top ? WATER_TOP : WATER_SIDE, wface.s * jitter);
            }
          } else {
            var pal = PALETTE[b];
            if (!pal) {
              continue;
            }
            for (var f = 0; f < FACES.length; f++) {
              var face = FACES[f];
              var nb = at(gx + face.d[0], y + face.d[1], gz + face.d[2]);
              if (nb !== BLOCK.AIR && nb !== BLOCK.WATER) {
                continue;
              }
              pushFace(solid, wx, y, wz, face, face.top ? pal.top : pal.side, face.s * jitter);
            }
          }
        }
      }
    }

    var uniform = 0;
    var alloc = 0;
    for (var s = 0; s < SECTION_COUNT; s++) {
      var y0s = s * 16;
      if (y0s >= H) {
        uniform++;
        continue;
      }
      var first = grid[((MARGIN + z0) * W + (MARGIN + x0)) * H + y0s];
      var isUniform = true;
      for (var yy = y0s; yy < y0s + 16 && isUniform; yy++) {
        for (var zz = 0; zz < 16 && isUniform; zz++) {
          var rowBase = (MARGIN + z0 + zz) * W + MARGIN + x0;
          for (var xx = 0; xx < 16; xx++) {
            if (grid[(rowBase + xx) * H + yy] !== first) {
              isUniform = false;
              break;
            }
          }
        }
      }
      if (isUniform) {
        uniform++;
      } else {
        alloc++;
      }
    }

    return {
      solid: new Float32Array(solid),
      water: new Float32Array(water),
      uniform: uniform,
      alloc: alloc,
      bytes: uniform * 2 + alloc * 8192
    };
  }

  function perspective(fov, aspect, near, far) {
    var f = 1 / Math.tan(fov / 2);
    var nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  function sub3(a, b) {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  }

  function cross3(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }

  function norm3(a) {
    var len = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
    return [a[0] / len, a[1] / len, a[2] / len];
  }

  function dot3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function lookAt(eye, target, up) {
    var z = norm3(sub3(eye, target));
    var x = norm3(cross3(up, z));
    var y = cross3(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -dot3(x, eye), -dot3(y, eye), -dot3(z, eye), 1
    ]);
  }

  function multiply(a, b) {
    var out = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        var sum = 0;
        for (var k = 0; k < 4; k++) {
          sum += a[k * 4 + r] * b[c * 4 + k];
        }
        out[c * 4 + r] = sum;
      }
    }
    return out;
  }

  var gl = null;
  var program = null;
  var loc = {};
  var vao = null;
  var lineBuf = null;
  var lineCount = 0;
  var world = null;
  var chunks = [];
  var stream = null;
  var streamTimer = 0;
  var rafId = 0;
  var lastFrame = 0;
  var started = false;
  var stageVisible = false;
  var radius = 2;
  var drag = null;
  var webglReady = false;

  var cam = {
    yaw: -0.72,
    pitch: 0.56,
    dist: 150,
    minDist: 60,
    maxDist: 320,
    center: 40,
    targetY: 40,
    auto: true
  };

  var cacheCells = [];
  var cacheSlots = [];
  var cacheOrder = [];
  var slotOf = new Map();
  var firstFree = 0;

  function compile(type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error(log || "shader compile failed");
    }
    return sh;
  }

  function initGL() {
    try {
      gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
    } catch (err) {
      gl = null;
    }
    if (!gl) {
      return false;
    }
    var vsSrc = [
      "#version 300 es",
      "in vec3 aPos;",
      "in vec3 aColor;",
      "uniform mat4 uVP;",
      "uniform vec3 uCam;",
      "uniform float uYOffset;",
      "uniform float uFogNear;",
      "uniform float uFogFar;",
      "out vec3 vColor;",
      "out float vFog;",
      "void main() {",
      "  vec3 wp = aPos + vec3(0.0, uYOffset, 0.0);",
      "  gl_Position = uVP * vec4(wp, 1.0);",
      "  vFog = smoothstep(uFogNear, uFogFar, distance(wp, uCam));",
      "  vColor = aColor;",
      "}"
    ].join("\n");
    var fsSrc = [
      "#version 300 es",
      "precision mediump float;",
      "in vec3 vColor;",
      "in float vFog;",
      "uniform float uAlpha;",
      "uniform vec3 uFogColor;",
      "out vec4 outColor;",
      "void main() {",
      "  vec3 c = mix(vColor, uFogColor, vFog * 0.38);",
      "  outColor = vec4(c, uAlpha);",
      "}"
    ].join("\n");
    var vs = compile(gl.VERTEX_SHADER, vsSrc);
    var fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "program link failed");
    }
    gl.useProgram(program);
    loc.aPos = gl.getAttribLocation(program, "aPos");
    loc.aColor = gl.getAttribLocation(program, "aColor");
    loc.uVP = gl.getUniformLocation(program, "uVP");
    loc.uCam = gl.getUniformLocation(program, "uCam");
    loc.uYOffset = gl.getUniformLocation(program, "uYOffset");
    loc.uFogNear = gl.getUniformLocation(program, "uFogNear");
    loc.uFogFar = gl.getUniformLocation(program, "uFogFar");
    loc.uAlpha = gl.getUniformLocation(program, "uAlpha");
    loc.uFogColor = gl.getUniformLocation(program, "uFogColor");
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform3f(loc.uFogColor, 0.61, 0.72, 0.83);
    webglReady = true;
    return true;
  }

  function resizeCanvas() {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round((rect.width || 640) * dpr));
    var h = Math.max(1, Math.round((rect.height || 400) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    if (gl) {
      gl.viewport(0, 0, w, h);
    }
  }

  function setAuto(on) {
    cam.auto = !!on;
    orbitBtn.textContent = "Orbit: " + (cam.auto ? "on" : "off");
    orbitBtn.setAttribute("aria-pressed", cam.auto ? "true" : "false");
  }

  function fitDistance() {
    if (!world) return 150;
    var aspect = (canvas.clientWidth || 16 * 100) / Math.max(1, canvas.clientHeight || 10 * 100);
    var base = (world.side + 10) * 1.42 + 16;
    return base * Math.max(1, 1.05 / Math.max(aspect, 0.55));
  }

  function resetCamera() {
    if (!world) return;
    var fit = fitDistance();
    cam.yaw = -0.72;
    cam.pitch = 0.56;
    cam.dist = fit;
    cam.minDist = fit * 0.46;
    cam.maxDist = fit * 1.9;
    cam.center = world.side / 2;
    cam.targetY = world.avgHeight * 0.68;
  }

  function zoomBy(factor) {
    cam.dist = IG.clamp(cam.dist * factor, cam.minDist, cam.maxDist);
  }

  function buildLines(w) {
    if (lineBuf) {
      gl.deleteBuffer(lineBuf);
      lineBuf = null;
    }
    lineCount = 0;
    if (!gl) return;
    var out = [];
    var n = w.n;
    var yLine = Math.min(H - 1, w.maxH + 10);
    var r = 0.71;
    var g = 0.89;
    var b = 0.63;
    function seg(x1, y1, z1, x2, y2, z2) {
      out.push(x1, y1, z1, r, g, b, x2, y2, z2, r, g, b);
    }
    for (var i = 0; i <= n; i++) {
      var pos = i * 16;
      for (var j = 0; j < n; j++) {
        seg(pos, yLine, j * 16, pos, yLine, (j + 1) * 16);
        seg(j * 16, yLine, pos, (j + 1) * 16, yLine, pos);
      }
      for (var k = 0; k <= n; k++) {
        seg(pos, 0, k * 16, pos, yLine, k * 16);
      }
    }
    lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(out), gl.STATIC_DRAW);
    lineCount = out.length / 6;
  }

  function clearChunks() {
    for (var i = 0; i < chunks.length; i++) {
      if (chunks[i].solidBuf) gl.deleteBuffer(chunks[i].solidBuf);
      if (chunks[i].waterBuf) gl.deleteBuffer(chunks[i].waterBuf);
    }
    chunks = [];
    if (lineBuf) {
      gl.deleteBuffer(lineBuf);
      lineBuf = null;
    }
    lineCount = 0;
  }

  function renderCacheGrid(freshKey) {
    for (var i = 0; i < CACHE_CAP; i++) {
      var cell = cacheCells[i];
      var item = cacheSlots[i];
      if (!item) {
        cell.textContent = "";
        cell.className = "cache-cell";
        cell.removeAttribute("title");
        continue;
      }
      cell.textContent = "";
      cell.className = "cache-cell is-filled" + (item.key === freshKey ? " is-fresh" : "");
      cell.title = "chunk (" + item.cx + ", " + item.cz + ")";
    }
  }

  function resetCache() {
    for (var i = 0; i < CACHE_CAP; i++) {
      cacheCells[i].textContent = "";
      cacheCells[i].className = "cache-cell";
      cacheCells[i].removeAttribute("title");
      cacheSlots[i] = null;
    }
    cacheOrder = [];
    slotOf = new Map();
    firstFree = 0;
  }

  function cachePush(key, cx, cz) {
    var slot;
    if (cacheOrder.length >= CACHE_CAP) {
      var oldKey = cacheOrder.shift();
      slot = slotOf.get(oldKey);
    } else {
      slot = firstFree;
      firstFree++;
    }
    slotOf.set(key, slot);
    cacheOrder.push(key);
    cacheSlots[slot] = { cx: cx, cz: cz, key: key };
    renderCacheGrid(key);
  }

  function stopStream() {
    if (streamTimer) {
      window.clearTimeout(streamTimer);
      window.clearInterval(streamTimer);
      streamTimer = 0;
    }
  }

  function finishStream() {
    if (!stream || stream.done) return;
    stream.done = true;
    stopStream();
    window.setTimeout(function () {
      for (var i = 0; i < cacheCells.length; i++) {
        cacheCells[i].classList.remove("is-fresh");
      }
    }, 550);
  }

  function streamStep() {
    if (!stream || stream.done || !gl) {
      return;
    }
    if (stream.index >= stream.order.length) {
      finishStream();
      return;
    }
    var item = stream.order[stream.index];
    var data = buildChunk(world, item.cx, item.cz);
    var solidBuf = null;
    var waterBuf = null;
    if (data.solid.length) {
      solidBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, solidBuf);
      gl.bufferData(gl.ARRAY_BUFFER, data.solid, gl.STATIC_DRAW);
    }
    if (data.water.length) {
      waterBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, waterBuf);
      gl.bufferData(gl.ARRAY_BUFFER, data.water, gl.STATIC_DRAW);
    }
    var now = performance.now();
    chunks.push({
      cx: item.cx,
      cz: item.cz,
      solidBuf: solidBuf,
      solidCount: data.solid.length / 6,
      waterBuf: waterBuf,
      waterCount: data.water.length / 6,
      appearAt: IG.reducedMotion() ? now - 2000 : now
    });
    stream.index++;
    var key = item.cx + "," + item.cz;
    cachePush(key, item.cx, item.cz);
    if (stream.index >= stream.order.length) {
      finishStream();
    }
  }

  function replay() {
    if (!gl) {
      return;
    }
    started = true;
    stopStream();
    resizeCanvas();
    clearChunks();
    var seed = IG.parseSeed(seedInput.value);
    seedInput.value = IG.seedHex(seed);
    world = buildWorld(seed, radius);
    buildLines(world);
    resetCamera();
    var total = world.n * world.n;
    resetCache();
    var center = (world.n - 1) / 2;
    var order = [];
    for (var cz = 0; cz < world.n; cz++) {
      for (var cx = 0; cx < world.n; cx++) {
        var dx = cx - center;
        var dz = cz - center;
        order.push({ cx: cx, cz: cz, d: dx * dx + dz * dz, a: Math.atan2(dz, dx) });
      }
    }
    order.sort(function (a, b) {
      if (a.d !== b.d) return a.d - b.d;
      if (a.a !== b.a) return a.a - b.a;
      return a.cz - b.cz || a.cx - b.cx;
    });
    stream = {
      order: order,
      index: 0,
      total: total,
      done: false,
      interval: IG.reducedMotion() ? 14 : 72
    };
    var wait = IG.reducedMotion() ? 10 : 140;
    streamTimer = window.setTimeout(function () {
      streamTimer = 0;
      streamStep();
      if (stream && !stream.done) {
        streamTimer = window.setInterval(streamStep, stream.interval);
      }
    }, wait);
  }

  function bindMesh(buf, count) {
    if (!buf || !count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc.aPos);
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(loc.aColor);
    gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  function chunkOffset(ch, now) {
    var raw = (now - ch.appearAt) / 380;
    var t = IG.clamp(raw, 0, 1);
    t = Math.round(t * 6) / 6;
    return (1 - t) * 19;
  }

  function draw(now) {
    if (!gl) return;
    resizeCanvas();
    var aspect = canvas.width / Math.max(1, canvas.height);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!world) return;

    var delta = lastFrame ? Math.min(60, now - lastFrame) : 16;
    lastFrame = now;
    if (cam.auto && !drag && !IG.reducedMotion()) {
      cam.yaw += delta * 0.00009;
    }
    var target = [cam.center, cam.targetY, cam.center];
    var cp = Math.cos(cam.pitch);
    var sp = Math.sin(cam.pitch);
    var eye = [
      target[0] + Math.sin(cam.yaw) * cp * cam.dist,
      target[1] + sp * cam.dist,
      target[2] + Math.cos(cam.yaw) * cp * cam.dist
    ];
    var proj = perspective(0.82, aspect, 0.5, Math.max(320, cam.dist * 4));
    var view = lookAt(eye, target, [0, 1, 0]);
    var vp = multiply(proj, view);

    gl.useProgram(program);
    gl.uniformMatrix4fv(loc.uVP, false, vp);
    gl.uniform3f(loc.uCam, eye[0], eye[1], eye[2]);
    gl.uniform1f(loc.uFogNear, cam.dist * 1.5);
    gl.uniform1f(loc.uFogFar, cam.dist * 3.5);
    gl.bindVertexArray(vao);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.uniform1f(loc.uAlpha, 1);
    gl.depthMask(true);
    var i;
    for (i = 0; i < chunks.length; i++) {
      var ch = chunks[i];
      if (!ch.solidCount) continue;
      gl.uniform1f(loc.uYOffset, chunkOffset(ch, now));
      bindMesh(ch.solidBuf, ch.solidCount);
    }

    gl.uniform1f(loc.uAlpha, 0.78);
    gl.depthMask(false);
    for (i = 0; i < chunks.length; i++) {
      var cw = chunks[i];
      if (!cw.waterCount) continue;
      gl.uniform1f(loc.uYOffset, chunkOffset(cw, now));
      bindMesh(cw.waterBuf, cw.waterCount);
    }

    if (bordersBox && bordersBox.checked && lineBuf && lineCount) {
      gl.uniform1f(loc.uAlpha, 0.42);
      gl.uniform1f(loc.uYOffset, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(loc.aColor);
      gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, 24, 12);
      gl.drawArrays(gl.LINES, 0, lineCount);
    }
    gl.depthMask(true);
    gl.uniform1f(loc.uAlpha, 1);
  }

  function render(now) {
    rafId = 0;
    if (!gl || !stageVisible) {
      return;
    }
    draw(now || performance.now());
    rafId = window.requestAnimationFrame(render);
  }

  function startLoop() {
    if (!rafId && gl && stageVisible) {
      lastFrame = 0;
      rafId = window.requestAnimationFrame(render);
    }
  }

  function stopLoop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function setRadius(next) {
    radius = next;
    var btns = IG.$$("#viewRadius button");
    var target = null;
    btns.forEach(function (btn) {
      if (Number(btn.getAttribute("data-radius")) === radius) {
        target = btn;
      }
    });
    if (target) {
      IG.activate(btns, target);
    }
  }

  for (var ci = 0; ci < CACHE_CAP; ci++) {
    var cell = document.createElement("div");
    cell.className = "cache-cell";
    cell.textContent = "";
    cacheGrid.appendChild(cell);
    cacheCells.push(cell);
  }

  try {
    webglReady = initGL();
  } catch (err) {
    webglReady = false;
    gl = null;
  }
  if (!webglReady) {
    fallback.hidden = false;
  }

  if (radiusBox) {
    radiusBox.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-radius]");
      if (!btn) return;
      setRadius(Number(btn.getAttribute("data-radius")));
      if (webglReady) replay();
    });
  }

  seedInput.addEventListener("change", function () {
    if (webglReady) replay();
  });

  seedInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault();
      seedInput.blur();
    }
  });

  diceBtn.addEventListener("click", function () {
    seedInput.value = IG.seedHex(IG.randomSeed());
    if (webglReady) replay();
  });

  replayBtn.addEventListener("click", function () {
    if (webglReady) replay();
  });

  orbitBtn.addEventListener("click", function () {
    setAuto(!cam.auto);
  });

  zoomInBtn.addEventListener("click", function () {
    zoomBy(0.86);
  });

  zoomOutBtn.addEventListener("click", function () {
    zoomBy(1.16);
  });

  resetBtn.addEventListener("click", function () {
    resetCamera();
    setAuto(true);
  });

  canvas.addEventListener("pointerdown", function (e) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {}
    setAuto(false);
    canvas.focus({ preventScroll: true });
    e.preventDefault();
  });

  canvas.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.x;
    var dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    cam.yaw -= dx * 0.006;
    cam.pitch = IG.clamp(cam.pitch + dy * 0.0045, 0.14, 1.25);
  });

  function endDrag(e) {
    if (drag && e.pointerId === drag.id) {
      drag = null;
    }
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);

  canvas.addEventListener("wheel", function (e) {
    e.preventDefault();
    zoomBy(Math.exp(e.deltaY * 0.001));
  }, { passive: false });

  canvas.addEventListener("dblclick", function () {
    resetCamera();
    setAuto(true);
  });

  canvas.addEventListener("keydown", function (e) {
    var handled = true;
    if (e.key === "ArrowLeft") {
      cam.yaw += 0.12;
      setAuto(false);
    } else if (e.key === "ArrowRight") {
      cam.yaw -= 0.12;
      setAuto(false);
    } else if (e.key === "ArrowUp") {
      cam.pitch = IG.clamp(cam.pitch - 0.08, 0.14, 1.25);
    } else if (e.key === "ArrowDown") {
      cam.pitch = IG.clamp(cam.pitch + 0.08, 0.14, 1.25);
    } else if (e.key === "+" || e.key === "=") {
      zoomBy(0.86);
    } else if (e.key === "-" || e.key === "_") {
      zoomBy(1.16);
    } else if (e.key === "r" || e.key === "R") {
      resetCamera();
      setAuto(true);
    } else {
      handled = false;
    }
    if (handled) e.preventDefault();
  });

  if (webglReady) {
    setAuto(true);
    if (window.ResizeObserver && stage) {
      var ro = new ResizeObserver(function () {
        resizeCanvas();
      });
      ro.observe(stage);
    }
    window.addEventListener("resize", function () {
      resizeCanvas();
    });
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          stageVisible = entry.isIntersecting;
          if (stageVisible) {
            if (!started) {
              replay();
            }
            startLoop();
          } else {
            stopLoop();
          }
        });
      }, { threshold: 0.12 });
      io.observe(stage);
    } else {
      stageVisible = true;
      replay();
      startLoop();
    }
  }
})();
