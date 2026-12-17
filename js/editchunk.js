(function () {
  "use strict";
  var IG = window.IG;
  var canvas = IG.$("#editCanvas");
  if (!canvas) {
    return;
  }
  var stage = IG.$("#editStage");
  var fallback = IG.$("#editFallback");
  var prompt = IG.$("#editPrompt");
  var touchBox = IG.$("#editTouch");
  var restartBtn = IG.$("#editRestart");
  var clearBtn = IG.$("#editClear");
  var jsonOut = IG.$("#editJson");

  var SEED = IG.parseSeed("0xA103DE6C");
  var CHUNK_X = 1;
  var CHUNK_Z = -4;
  var BASE_Y = 34;
  var HEIGHT = 36;
  var B = IG.CHUNK_BLOCKS;
  var PALETTE = IG.CHUNK_PALETTE;
  var RADIUS = 0.3;
  var PLAYER_H = 1.8;
  var EYE = 1.62;
  var GRAVITY = 22;
  var JUMP = 8;
  var baseModel = IG.makeChunk(CHUNK_X, CHUNK_Z, SEED, BASE_Y, HEIGHT, 4);
  var baseGrid = baseModel.grid;
  var dims = baseModel.dims;
  var sx = dims.sx;
  var sy = dims.sy;
  var sz = dims.sz;
  var grid = baseGrid.slice();
  var edits = new Map();
  var busy = false;
  var locked = false;
  var touchEngaged = false;
  var keys = {};
  var touchLook = null;
  var lastTime = 0;
  var raf = 0;
  var visible = true;

  var gl = null;
  var program = null;
  var loc = {};
  var vao = null;
  var solidBuf = null;
  var waterBuf = null;
  var lineBuf = null;
  var solidCount = 0;
  var waterCount = 0;
  var lineCount = 0;

  var FACES = [
    { d: [0, 1, 0], s: 1.0, top: true, v: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 0], [1, 1, 1], [0, 1, 1]] },
    { d: [0, -1, 0], s: 0.46, top: false, v: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [0, 0, 0], [1, 0, 1], [1, 0, 0]] },
    { d: [1, 0, 0], s: 0.82, top: false, v: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 0, 0], [1, 1, 1], [1, 1, 0]] },
    { d: [-1, 0, 0], s: 0.68, top: false, v: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1]] },
    { d: [0, 0, 1], s: 0.88, top: false, v: [[1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] },
    { d: [0, 0, -1], s: 0.62, top: false, v: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]] }
  ];

  var player = {
    x: 8.5,
    y: 24,
    z: 8.5,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0.54,
    pitch: -0.06,
    onGround: false
  };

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
      "uniform vec3 uOffset;",
      "uniform float uFogNear;",
      "uniform float uFogFar;",
      "out vec3 vColor;",
      "out float vFog;",
      "void main() {",
      "  vec3 wp = aPos + uOffset;",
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
      "  vec3 c = mix(vColor, uFogColor, vFog * 0.55);",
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
    loc.uOffset = gl.getUniformLocation(program, "uOffset");
    loc.uFogNear = gl.getUniformLocation(program, "uFogNear");
    loc.uFogFar = gl.getUniformLocation(program, "uFogFar");
    loc.uAlpha = gl.getUniformLocation(program, "uAlpha");
    loc.uFogColor = gl.getUniformLocation(program, "uFogColor");
    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    solidBuf = gl.createBuffer();
    waterBuf = gl.createBuffer();
    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform3f(loc.uFogColor, 0.1, 0.16, 0.16);
    gl.uniform3f(loc.uOffset, 0, 0, 0);
    buildBoxLines();
    return true;
  }

  function buildBoxLines() {
    var lo = -0.004;
    var hi = 1.004;
    var c = [
      [lo, lo, lo], [hi, lo, lo], [hi, lo, hi], [lo, lo, hi],
      [lo, hi, lo], [hi, hi, lo], [hi, hi, hi], [lo, hi, hi]
    ];
    var edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7]
    ];
    var data = [];
    for (var i = 0; i < edges.length; i++) {
      var a = c[edges[i][0]];
      var b = c[edges[i][1]];
      data.push(a[0], a[1], a[2], 0.85, 0.96, 0.78, b[0], b[1], b[2], 0.85, 0.96, 0.78);
    }
    lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    lineCount = edges.length * 2;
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

  function idx(x, y, z) {
    return x + sx * (z + sz * y);
  }

  function blockAt(px, py, pz) {
    var x = Math.floor(px);
    var y = Math.floor(py);
    var z = Math.floor(pz);
    if (x < 0 || x >= sx || y < 0 || y >= sy || z < 0 || z >= sz) {
      return 0;
    }
    return grid[idx(x, y, z)];
  }

  function isSolidId(id) {
    return id !== 0 && id !== B.WATER;
  }

  function collides(px, py, pz) {
    if (py < 0) {
      return true;
    }
    var minX = Math.floor(px - RADIUS);
    var maxX = Math.floor(px + RADIUS);
    var minY = Math.floor(py);
    var maxY = Math.floor(py + PLAYER_H - 0.001);
    var minZ = Math.floor(pz - RADIUS);
    var maxZ = Math.floor(pz + RADIUS);
    for (var y = minY; y <= maxY; y++) {
      if (y < 0) {
        return true;
      }
      if (y >= sy) {
        continue;
      }
      for (var z = minZ; z <= maxZ; z++) {
        if (z < 0 || z >= sz) {
          continue;
        }
        for (var x = minX; x <= maxX; x++) {
          if (x < 0 || x >= sx) {
            continue;
          }
          if (isSolidId(grid[idx(x, y, z)])) {
            return true;
          }
        }
      }
    }
    return false;
  }

  function cellBlocksPlayer(cx, cy, cz) {
    return cx + 1 > player.x - RADIUS && cx < player.x + RADIUS &&
      cy + 1 > player.y && cy < player.y + PLAYER_H &&
      cz + 1 > player.z - RADIUS && cz < player.z + RADIUS;
  }

  function raycast() {
    var cp = Math.cos(player.pitch);
    var sp = Math.sin(player.pitch);
    var syw = Math.sin(player.yaw);
    var cyw = Math.cos(player.yaw);
    var dir = [-syw * cp, sp, -cyw * cp];
    var ox = player.x;
    var oy = player.y + EYE;
    var oz = player.z;
    var prev = null;
    for (var d = 0.08; d <= 6; d += 0.05) {
      var px = ox + dir[0] * d;
      var py = oy + dir[1] * d;
      var pz = oz + dir[2] * d;
      var x = Math.floor(px);
      var y = Math.floor(py);
      var z = Math.floor(pz);
      if (x < 0 || x >= sx || y < 0 || y >= sy || z < 0 || z >= sz) {
        continue;
      }
      var id = grid[idx(x, y, z)];
      if (isSolidId(id)) {
        return { hit: { x: x, y: y, z: z }, prev: prev };
      }
      if (id === 0) {
        prev = { x: x, y: y, z: z };
      }
    }
    return null;
  }

  function renderJson() {
    if (!jsonOut) {
      return;
    }
    var list = Array.from(edits.values());
    if (!list.length) {
      jsonOut.textContent = '{\n  "format_version": 2,\n  "block_changes": []\n}';
      return;
    }
    var lines = ["{", '  "format_version": 2,', '  "block_changes": ['];
    list.forEach(function (entry, index) {
      lines.push("    {");
      lines.push('      "x": ' + entry.x + ",");
      lines.push('      "y": ' + entry.y + ",");
      lines.push('      "z": ' + entry.z + ",");
      lines.push('      "block": ' + entry.block + ",");
      lines.push('      "dimension": 0');
      lines.push("    }" + (index < list.length - 1 ? "," : ""));
    });
    lines.push("  ]");
    lines.push("}");
    jsonOut.textContent = lines.join("\n");
  }

  function recordEdit(lx, ly, lz, block) {
    var i = idx(lx, ly, lz);
    grid[i] = block;
    var key = lx + "," + ly + "," + lz;
    if (block === baseGrid[i]) {
      edits.delete(key);
    } else {
      edits.set(key, {
        lx: lx,
        ly: ly,
        lz: lz,
        x: CHUNK_X * 16 + lx,
        y: BASE_Y + ly,
        z: CHUNK_Z * 16 + lz,
        block: block
      });
    }
    renderJson();
  }

  function buildMesh() {
    if (!gl) {
      return;
    }
    var solid = [];
    var water = [];
    for (var y = 0; y < sy; y++) {
      for (var z = 0; z < sz; z++) {
        for (var x = 0; x < sx; x++) {
          var id = grid[idx(x, y, z)];
          if (!id) {
            continue;
          }
          var def = PALETTE[id];
          if (!def) {
            continue;
          }
          var isWater = !!def.water;
          var jitter = 0.94 + ((IG.hash2(x * 13 + y * 7, z * 11 + y * 5, 0x51f15e) & 255) / 255) * 0.1;
          for (var fi = 0; fi < FACES.length; fi++) {
            var f = FACES[fi];
            var nx = x + f.d[0];
            var ny = y + f.d[1];
            var nz = z + f.d[2];
            var nid = 0;
            if (nx >= 0 && nx < sx && ny >= 0 && ny < sy && nz >= 0 && nz < sz) {
              nid = grid[idx(nx, ny, nz)];
            }
            if (isWater) {
              if (nid !== 0) {
                continue;
              }
            } else if (nid !== 0 && !(PALETTE[nid] && PALETTE[nid].water)) {
              continue;
            }
            var base = f.top && def.top ? def.top : def.side;
            var shade = f.s * jitter;
            var r = base[0] / 255 * shade;
            var g = base[1] / 255 * shade;
            var b = base[2] / 255 * shade;
            var target = isWater ? water : solid;
            var verts = f.v;
            for (var vi = 0; vi < verts.length; vi++) {
              var v = verts[vi];
              target.push(x + v[0], y + v[1], z + v[2], r, g, b);
            }
          }
        }
      }
    }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, solidBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(solid), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, waterBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(water), gl.DYNAMIC_DRAW);
    solidCount = solid.length / 6;
    waterCount = water.length / 6;
  }

  function bindMesh(buf, count) {
    if (!buf || !count) {
      return;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc.aPos);
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(loc.aColor);
    gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  function forwardVector() {
    var cp = Math.cos(player.pitch);
    return [-Math.sin(player.yaw) * cp, Math.sin(player.pitch), -Math.cos(player.yaw) * cp];
  }

  function draw(now) {
    if (!gl) {
      return;
    }
    resizeCanvas();
    var aspect = canvas.width / Math.max(1, canvas.height);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var eye = [player.x, player.y + EYE, player.z];
    var fwd = forwardVector();
    var target = [eye[0] + fwd[0], eye[1] + fwd[1], eye[2] + fwd[2]];
    var proj = perspective(1.2, aspect, 0.05, 140);
    var view = lookAt(eye, target, [0, 1, 0]);
    var vp = multiply(proj, view);
    gl.useProgram(program);
    gl.uniformMatrix4fv(loc.uVP, false, vp);
    gl.uniform3f(loc.uCam, eye[0], eye[1], eye[2]);
    gl.uniform3f(loc.uOffset, 0, 0, 0);
    gl.uniform1f(loc.uFogNear, 34);
    gl.uniform1f(loc.uFogFar, 95);
    gl.bindVertexArray(vao);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1f(loc.uAlpha, 1);
    gl.depthMask(true);
    bindMesh(solidBuf, solidCount);
    if (waterCount) {
      gl.uniform1f(loc.uAlpha, 0.72);
      gl.depthMask(false);
      bindMesh(waterBuf, waterCount);
      gl.depthMask(true);
      gl.uniform1f(loc.uAlpha, 1);
    }
    if (lineBuf && lineCount && (locked || touchEngaged) && !busy) {
      var hit = raycast();
      if (hit) {
        gl.uniform3f(loc.uOffset, hit.hit.x, hit.hit.y, hit.hit.z);
        gl.uniform1f(loc.uAlpha, 0.95);
        gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
        gl.enableVertexAttribArray(loc.aPos);
        gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(loc.aColor);
        gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, 24, 12);
        gl.drawArrays(gl.LINES, 0, lineCount);
        gl.uniform3f(loc.uOffset, 0, 0, 0);
        gl.uniform1f(loc.uAlpha, 1);
      }
    }
  }

  function activeInput() {
    return locked || touchEngaged;
  }

  function moveHorizontal(dx, dz) {
    var minX = RADIUS + 0.01;
    var maxX = sx - RADIUS - 0.01;
    var minZ = RADIUS + 0.01;
    var maxZ = sz - RADIUS - 0.01;
    if (dx !== 0) {
      var nx = IG.clamp(player.x + dx, minX, maxX);
      if (!collides(nx, player.y, player.z)) {
        player.x = nx;
      } else if (player.onGround && !collides(player.x, player.y + 1.002, player.z) && !collides(nx, player.y + 1.002, player.z)) {
        player.y += 1.002;
        player.x = nx;
      } else {
        player.vx = 0;
      }
    }
    if (dz !== 0) {
      var nz = IG.clamp(player.z + dz, minZ, maxZ);
      if (!collides(player.x, player.y, nz)) {
        player.z = nz;
      } else if (player.onGround && !collides(player.x, player.y + 1.002, player.z) && !collides(player.x, player.y + 1.002, nz)) {
        player.y += 1.002;
        player.z = nz;
      } else {
        player.vz = 0;
      }
    }
  }

  function update(dt) {
    if (busy) {
      player.vx = 0;
      player.vz = 0;
      return;
    }
    var active = activeInput();
    var fwd = 0;
    var strafe = 0;
    if (active) {
      if (keys.KeyW || keys.ArrowUp) fwd += 1;
      if (keys.KeyS || keys.ArrowDown) fwd -= 1;
      if (keys.KeyD || keys.ArrowRight) strafe += 1;
      if (keys.KeyA || keys.ArrowLeft) strafe -= 1;
    }
    var inWater = blockAt(player.x, player.y + 0.35, player.z) === B.WATER ||
      blockAt(player.x, player.y + 1.1, player.z) === B.WATER;
    var speed = inWater ? 2.6 : (keys.ShiftLeft ? 5.8 : 4.3);
    var len = Math.hypot(fwd, strafe);
    if (len > 0) {
      fwd /= len;
      strafe /= len;
    }
    var sinY = Math.sin(player.yaw);
    var cosY = Math.cos(player.yaw);
    var wishX = (-sinY * fwd + cosY * strafe) * speed;
    var wishZ = (-cosY * fwd - sinY * strafe) * speed;
    var accel = Math.min(1, dt * (player.onGround ? 14 : 5));
    player.vx = IG.lerp(player.vx, wishX, accel);
    player.vz = IG.lerp(player.vz, wishZ, accel);

    if (inWater) {
      player.vy -= 8 * dt;
      if (keys.Space) {
        player.vy += 26 * dt;
      }
      player.vy = IG.clamp(player.vy, -4, 4);
    } else {
      player.vy -= GRAVITY * dt;
      if (player.vy < -32) {
        player.vy = -32;
      }
      if (keys.Space && player.onGround) {
        player.vy = JUMP;
        player.onGround = false;
      }
    }

    moveHorizontal(player.vx * dt, player.vz * dt);

    var ny = player.y + player.vy * dt;
    if (!collides(player.x, ny, player.z)) {
      player.y = ny;
      player.onGround = false;
    } else if (player.vy <= 0) {
      var snap = Math.floor(ny) + 1;
      var guard = 0;
      while (snap < sy + 1 && collides(player.x, snap, player.z) && guard < 8) {
        snap++;
        guard++;
      }
      player.y = snap;
      player.vy = 0;
      player.onGround = true;
    } else {
      player.vy = 0;
    }

    if (!inWater && player.onGround && keys.Space) {
      player.vy = JUMP;
      player.onGround = false;
    }

    if (player.y < -4) {
      respawn();
    }
  }

  function loop(now) {
    raf = 0;
    if (!visible || !gl) {
      return;
    }
    var dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
    lastTime = now;
    update(dt);
    draw(now);
    raf = window.requestAnimationFrame(loop);
  }

  function start() {
    if (!raf && visible && gl) {
      lastTime = 0;
      raf = window.requestAnimationFrame(loop);
    }
  }

  function stop() {
    if (raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function setPlayingUi(on) {
    if (stage) {
      stage.classList.toggle("is-playing", !!on);
    }
  }

  function findSpawn() {
    var best = null;
    var bestScore = 1e9;
    for (var z = 2; z < sz - 2; z++) {
      for (var x = 2; x < sx - 2; x++) {
        var top = -1;
        for (var y = sy - 1; y >= 0; y--) {
          if (grid[idx(x, y, z)] !== 0) {
            top = y;
            break;
          }
        }
        if (top < 0 || top + 2 >= sy) {
          continue;
        }
        var id = grid[idx(x, top, z)];
        if (id === B.LEAVES || id === B.LOG || id === B.PINE || id === B.WATER) {
          continue;
        }
        if (grid[idx(x, top + 1, z)] !== 0 || grid[idx(x, top + 2, z)] !== 0) {
          continue;
        }
        var score = Math.hypot(x - 12.5, z - 10.5);
        if (id === B.GRASS || id === B.GRASS_LUSH || id === B.GRASS_DRY) {
          score -= 0.4;
        }
        if (score < bestScore) {
          bestScore = score;
          best = { x: x + 0.5, y: top + 1, z: z + 0.5 };
        }
      }
    }
    return best || { x: 12.5, y: 24, z: 10.5 };
  }

  function respawn() {
    var sp = findSpawn();
    player.x = sp.x;
    player.y = sp.y;
    player.z = sp.z;
    player.vx = 0;
    player.vy = 0;
    player.vz = 0;
    player.onGround = true;
  }

  function resolveStuck() {
    var guard = 0;
    while (guard < sy && collides(player.x, player.y, player.z)) {
      player.y += 1;
      guard++;
    }
  }

  function doAction(action) {
    if (busy) {
      return;
    }
    var hit = raycast();
    if (!hit) {
      return;
    }
    if (action === "break") {
      var pos = hit.hit;
      var id = grid[idx(pos.x, pos.y, pos.z)];
      if (!isSolidId(id)) {
        return;
      }
      recordEdit(pos.x, pos.y, pos.z, B.AIR);
      buildMesh();
    } else {
      var place = hit.prev;
      if (!place) {
        return;
      }
      if (grid[idx(place.x, place.y, place.z)] !== B.AIR) {
        return;
      }
      if (cellBlocksPlayer(place.x, place.y, place.z)) {
        return;
      }
      recordEdit(place.x, place.y, place.z, B.PLANKS);
      buildMesh();
    }
  }

  function setBusy(state) {
    busy = state;
    if (restartBtn) {
      restartBtn.disabled = state;
      restartBtn.textContent = state ? "Restarting..." : "Restart server";
    }
    if (clearBtn) {
      clearBtn.disabled = state;
    }
  }

  function applyEdits() {
    edits.forEach(function (entry) {
      grid[idx(entry.lx, entry.ly, entry.lz)] = entry.block;
    });
  }

  function restartServer() {
    if (busy) {
      return;
    }
    setBusy(true);
    grid = new Uint8Array(baseGrid.length);
    buildMesh();
    window.setTimeout(function () {
      grid = baseGrid.slice();
      buildMesh();
      window.setTimeout(function () {
        applyEdits();
        buildMesh();
        resolveStuck();
        setBusy(false);
      }, 700);
    }, 280);
  }

  function clearEdits() {
    if (busy) {
      return;
    }
    edits.clear();
    grid = baseGrid.slice();
    buildMesh();
    renderJson();
    resolveStuck();
  }

  function rotateLook(dx, dy, sens) {
    player.yaw -= dx * sens;
    player.pitch = IG.clamp(player.pitch - dy * sens, -1.45, 1.45);
  }

  function setPromptText() {
    if (!prompt) {
      return;
    }
    var coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (coarse) {
      prompt.querySelector("strong").textContent = "Tap to play";
      prompt.querySelector("span").textContent = "Drag to look · arrow buttons walk and jump · tap to break · hold to place";
    }
  }

  if (!initGL()) {
    if (fallback) {
      fallback.hidden = false;
    }
    return;
  }

  respawn();
  buildMesh();
  renderJson();
  setPromptText();

  canvas.addEventListener("contextmenu", function (e) {
    e.preventDefault();
  });

  canvas.addEventListener("click", function (e) {
    if (busy) {
      return;
    }
    if (locked) {
      return;
    }
    if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) {
      return;
    }
    if (canvas.requestPointerLock) {
      var res = canvas.requestPointerLock();
      if (res && typeof res.catch === "function") {
        res.catch(function () {});
      }
    }
  });

  canvas.addEventListener("mousedown", function (e) {
    if (!locked || busy) {
      return;
    }
    e.preventDefault();
    if (e.button === 0) {
      doAction("break");
    } else if (e.button === 2) {
      doAction("place");
    }
  });

  document.addEventListener("pointerlockchange", function () {
    locked = document.pointerLockElement === canvas;
    if (locked) {
      touchEngaged = false;
      setPlayingUi(true);
    } else {
      keys = {};
    }
    if (!locked && !touchEngaged) {
      setPlayingUi(false);
    }
  });

  document.addEventListener("mousemove", function (e) {
    if (!locked) {
      return;
    }
    rotateLook(e.movementX || 0, e.movementY || 0, 0.0023);
  });

  canvas.addEventListener("pointerdown", function (e) {
    if (locked || busy) {
      return;
    }
    if (e.pointerType !== "touch") {
      return;
    }
    touchLook = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, start: performance.now() };
    if (!touchEngaged) {
      touchEngaged = true;
      setPlayingUi(true);
    }
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch (err) {
      touchLook = touchLook;
    }
  });

  canvas.addEventListener("pointermove", function (e) {
    if (!touchLook || touchLook.id !== e.pointerId) {
      return;
    }
    var dx = e.clientX - touchLook.x;
    var dy = e.clientY - touchLook.y;
    touchLook.moved += Math.abs(dx) + Math.abs(dy);
    rotateLook(dx, dy, 0.0045);
    touchLook.x = e.clientX;
    touchLook.y = e.clientY;
  });

  function endTouchLook(e) {
    if (!touchLook || touchLook.id !== e.pointerId) {
      return;
    }
    var wasTap = touchLook.moved < 9;
    var held = performance.now() - touchLook.start;
    touchLook = null;
    if (wasTap) {
      doAction(held > 320 ? "place" : "break");
    }
  }
  canvas.addEventListener("pointerup", endTouchLook);
  canvas.addEventListener("pointercancel", function (e) {
    if (touchLook && touchLook.id === e.pointerId) {
      touchLook = null;
    }
  });

  window.addEventListener("keydown", function (e) {
    var tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return;
    }
    if (!locked && !touchEngaged) {
      return;
    }
    keys[e.code] = true;
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "ArrowDown" || e.code === "ArrowLeft" || e.code === "ArrowRight") {
      e.preventDefault();
    }
  });

  window.addEventListener("keyup", function (e) {
    keys[e.code] = false;
  });

  window.addEventListener("blur", function () {
    keys = {};
  });

  if (touchBox) {
    IG.$$("button[data-key]", touchBox).forEach(function (btn) {
      var code = btn.getAttribute("data-key");
      function down(e) {
        e.preventDefault();
        if (!touchEngaged) {
          touchEngaged = true;
          setPlayingUi(true);
        }
        keys[code] = true;
      }
      function up(e) {
        e.preventDefault();
        keys[code] = false;
      }
      btn.addEventListener("pointerdown", down);
      btn.addEventListener("pointerup", up);
      btn.addEventListener("pointercancel", up);
      btn.addEventListener("pointerleave", up);
    });
  }

  if (restartBtn) {
    restartBtn.addEventListener("click", restartServer);
  }
  if (clearBtn) {
    clearBtn.addEventListener("click", clearEdits);
  }

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) {
        start();
      } else {
        stop();
        if (document.pointerLockElement === canvas && document.exitPointerLock) {
          document.exitPointerLock();
        }
      }
    }, { threshold: 0.05 });
    io.observe(canvas);
  }

  if (window.ResizeObserver && stage) {
    var ro = new ResizeObserver(function () {
      resizeCanvas();
    });
    ro.observe(stage);
  }
  window.addEventListener("resize", resizeCanvas);

  setPlayingUi(false);
  resizeCanvas();
  draw(performance.now());
  start();
})();
