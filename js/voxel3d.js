(function () {
  "use strict";
  var IG = window.IG;

  var FACES = [
    { d: [0, 1, 0], s: 1.0, top: true, v: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 0], [1, 1, 1], [0, 1, 1]] },
    { d: [0, -1, 0], s: 0.46, top: false, v: [[0, 0, 0], [0, 0, 1], [1, 0, 1], [0, 0, 0], [1, 0, 1], [1, 0, 0]] },
    { d: [1, 0, 0], s: 0.82, top: false, v: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 0, 0], [1, 1, 1], [1, 1, 0]] },
    { d: [-1, 0, 0], s: 0.68, top: false, v: [[0, 0, 1], [0, 0, 0], [0, 1, 0], [0, 0, 1], [0, 1, 0], [0, 1, 1]] },
    { d: [0, 0, 1], s: 0.88, top: false, v: [[1, 0, 1], [0, 0, 1], [0, 1, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]] },
    { d: [0, 0, -1], s: 0.62, top: false, v: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 0, 0], [1, 1, 0], [0, 1, 0]] }
  ];

  var STRIDE = 10;
  var ANIM_DUR = 0.3;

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

  IG.createVoxel3D = function (canvas, options) {
    options = options || {};
    var gl = null;
    var program = null;
    var loc = {};
    var vao = null;
    var layers = [];
    var grid = null;
    var dims = null;
    var palette = null;
    var cutZ = -1;
    var centerY = 16;
    var framed = false;
    var visible = true;
    var raf = 0;
    var lastFrame = 0;
    var drag = null;
    var moved = 0;
    var autoOrbit = options.autoOrbit !== false;
    var animating = false;
    var animStart = 0;
    var animTotal = 0;

    var cam = {
      yaw: options.yaw != null ? options.yaw : -0.72,
      pitch: options.pitch != null ? options.pitch : 0.52,
      dist: 70,
      minDist: 26,
      maxDist: 190
    };

    var instance = { ready: false };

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
        "in vec3 aCenter;",
        "in float aDelay;",
        "uniform mat4 uVP;",
        "uniform vec3 uCam;",
        "uniform float uFogNear;",
        "uniform float uFogFar;",
        "uniform float uAnimMode;",
        "uniform float uAnimTime;",
        "uniform float uAnimDur;",
        "out vec3 vColor;",
        "out float vFog;",
        "float easeOutBack(float t) {",
        "  float c1 = 1.70158;",
        "  float c3 = c1 + 1.0;",
        "  float x = t - 1.0;",
        "  return 1.0 + c3 * x * x * x + c1 * x * x;",
        "}",
        "float easeInCubic(float t) { return t * t * t; }",
        "void main() {",
        "  vec3 wp = aPos;",
        "  if (uAnimMode > 0.5) {",
        "    float t = clamp((uAnimTime - aDelay) / uAnimDur, 0.0, 1.0);",
        "    float s = uAnimMode < 1.5 ? easeOutBack(t) : 1.0 - easeInCubic(t);",
        "    wp = aCenter + (wp - aCenter) * max(s, 0.0);",
        "    if (uAnimMode < 1.5) {",
        "      wp.y += (1.0 - clamp(t * 1.5, 0.0, 1.0)) * 0.18;",
        "    }",
        "  }",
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
        "  vec3 c = mix(vColor, uFogColor, vFog * 0.35);",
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
      loc.aCenter = gl.getAttribLocation(program, "aCenter");
      loc.aDelay = gl.getAttribLocation(program, "aDelay");
      loc.uVP = gl.getUniformLocation(program, "uVP");
      loc.uCam = gl.getUniformLocation(program, "uCam");
      loc.uFogNear = gl.getUniformLocation(program, "uFogNear");
      loc.uFogFar = gl.getUniformLocation(program, "uFogFar");
      loc.uAnimMode = gl.getUniformLocation(program, "uAnimMode");
      loc.uAnimTime = gl.getUniformLocation(program, "uAnimTime");
      loc.uAnimDur = gl.getUniformLocation(program, "uAnimDur");
      loc.uAlpha = gl.getUniformLocation(program, "uAlpha");
      loc.uFogColor = gl.getUniformLocation(program, "uFogColor");
      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.clearColor(0, 0, 0, 0);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform3f(loc.uFogColor, 0.33, 0.45, 0.52);
      instance.ready = true;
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

    function fitCamera() {
      if (!dims) {
        return;
      }
      var aspect = (canvas.clientWidth || 640) / Math.max(1, canvas.clientHeight || 400);
      var base = Math.max(dims.sx, dims.sz) * 1.35 + dims.sy * 0.72 + 5;
      cam.dist = base * Math.max(1, 1.03 / Math.max(aspect, 0.55));
      cam.minDist = cam.dist * 0.42;
      cam.maxDist = cam.dist * 1.95;
    }

    function cameraState() {
      var target = [dims ? dims.sx / 2 : 8, centerY, dims ? dims.sz / 2 : 8];
      var cp = Math.cos(cam.pitch);
      var sp = Math.sin(cam.pitch);
      var eye = [
        target[0] + Math.sin(cam.yaw) * cp * cam.dist,
        target[1] + sp * cam.dist,
        target[2] + Math.cos(cam.yaw) * cp * cam.dist
      ];
      return { target: target, eye: eye };
    }

    function clearLayers() {
      if (gl) {
        for (var i = 0; i < layers.length; i++) {
          if (layers[i].buf) {
            gl.deleteBuffer(layers[i].buf);
          }
        }
      }
      layers = [];
    }

    function jitterFor(x, y, z) {
      return 0.94 + ((IG.hash2(x * 13 + y * 7, z * 11 + y * 5, 0x51f15e) & 255) / 255) * 0.1;
    }

    function delayFor(x, y, z, d) {
      var sum = x + z * 0.75 + y * 0.35;
      var span = (d.sx - 1) + (d.sz - 1) * 0.75 + (d.sy - 1) * 0.35;
      var wave = span > 0 ? sum / span : 0;
      var jitter = ((IG.hash2(x * 17 + z * 13, y * 7 + z * 5, 0x1234) & 255) / 255) * 0.08;
      return wave * 0.42 + jitter;
    }

    function pushFace(arr, x, y, z, face, def, jitter, delay) {
      var base = face.top && def.top ? def.top : def.side;
      var shade = face.s * jitter;
      var r = base[0] / 255 * shade;
      var g = base[1] / 255 * shade;
      var b = base[2] / 255 * shade;
      var cx = x + 0.5;
      var cy = y + 0.5;
      var cz = z + 0.5;
      var verts = face.v;
      for (var vi = 0; vi < verts.length; vi++) {
        var v = verts[vi];
        arr.push(x + v[0], y + v[1], z + v[2], r, g, b, cx, cy, cz, delay);
      }
    }

    function makeLayer(arr, water, mode) {
      if (!arr.length) {
        return null;
      }
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.DYNAMIC_DRAW);
      return { buf: buf, count: arr.length / STRIDE, water: water, mode: mode };
    }

    function buildStatic(newGrid, d, pal) {
      clearLayers();
      var solid = [];
      var water = [];
      var sx = d.sx;
      var sy = d.sy;
      var sz = d.sz;
      for (var y = 0; y < sy; y++) {
        for (var z = 0; z < sz; z++) {
          if (cutZ >= 0 && z > cutZ) {
            continue;
          }
          for (var x = 0; x < sx; x++) {
            var id = newGrid[x + sx * (z + sz * y)];
            if (!id) {
              continue;
            }
            var def = pal[id];
            if (!def) {
              continue;
            }
            var isWater = !!def.water;
            var jitter = jitterFor(x, y, z);
            for (var fi = 0; fi < FACES.length; fi++) {
              var f = FACES[fi];
              var nx = x + f.d[0];
              var ny = y + f.d[1];
              var nz = z + f.d[2];
              var nid = 0;
              if (nx >= 0 && nx < sx && ny >= 0 && ny < sy && nz >= 0 && nz < sz && !(cutZ >= 0 && nz > cutZ)) {
                nid = newGrid[nx + sx * (nz + sz * ny)];
              }
              if (isWater) {
                if (nid !== 0) {
                  continue;
                }
              } else if (nid !== 0 && !(pal[nid] && pal[nid].water)) {
                continue;
              }
              pushFace(isWater ? water : solid, x, y, z, f, def, jitter, 0);
            }
          }
        }
      }
      var sl = makeLayer(solid, false, 0);
      var wl = makeLayer(water, true, 0);
      if (sl) layers.push(sl);
      if (wl) layers.push(wl);
    }

    function buildDiff(oldGrid, newGrid, d, pal) {
      clearLayers();
      var sx = d.sx;
      var sy = d.sy;
      var sz = d.sz;
      var keptSolid = [];
      var keptWater = [];
      var addedSolid = [];
      var addedWater = [];
      var removedSolid = [];
      var removedWater = [];
      var maxDelay = 0;

      function keptId(nx, ny, nz) {
        if (nx < 0 || nx >= sx || ny < 0 || ny >= sy || nz < 0 || nz >= sz) {
          return 0;
        }
        if (cutZ >= 0 && nz > cutZ) {
          return 0;
        }
        var i = nx + sx * (nz + sz * ny);
        return oldGrid[i] === newGrid[i] ? newGrid[i] : 0;
      }

      for (var y = 0; y < sy; y++) {
        for (var z = 0; z < sz; z++) {
          if (cutZ >= 0 && z > cutZ) {
            continue;
          }
          for (var x = 0; x < sx; x++) {
            var i = x + sx * (z + sz * y);
            var oldId = oldGrid[i];
            var newId = newGrid[i];
            if (oldId === newId) {
              if (!newId) {
                continue;
              }
              var def = pal[newId];
              if (!def) {
                continue;
              }
              var isWater = !!def.water;
              var jitter = jitterFor(x, y, z);
              for (var fi = 0; fi < FACES.length; fi++) {
                var f = FACES[fi];
                var nid = keptId(x + f.d[0], y + f.d[1], z + f.d[2]);
                if (isWater) {
                  if (nid !== 0) {
                    continue;
                  }
                } else if (nid !== 0 && !(pal[nid] && pal[nid].water)) {
                  continue;
                }
                pushFace(isWater ? keptWater : keptSolid, x, y, z, f, def, jitter, 0);
              }
              continue;
            }
            if (newId) {
              var addDef = pal[newId];
              if (!addDef) {
                continue;
              }
              var addDelay = delayFor(x, y, z, d);
              if (addDelay > maxDelay) {
                maxDelay = addDelay;
              }
              var addJitter = jitterFor(x, y, z);
              var addWater = !!addDef.water;
              for (var ai = 0; ai < FACES.length; ai++) {
                pushFace(addWater ? addedWater : addedSolid, x, y, z, FACES[ai], addDef, addJitter, addDelay);
              }
            } else if (oldId) {
              var remDef = pal[oldId];
              if (!remDef) {
                continue;
              }
              var remDelay = delayFor(x, y, z, d);
              if (remDelay > maxDelay) {
                maxDelay = remDelay;
              }
              var remJitter = jitterFor(x, y, z);
              var remWater = !!remDef.water;
              for (var ri = 0; ri < FACES.length; ri++) {
                pushFace(remWater ? removedWater : removedSolid, x, y, z, FACES[ri], remDef, remJitter, remDelay);
              }
            }
          }
        }
      }
      var defs = [
        [keptSolid, false, 0],
        [keptWater, true, 0],
        [addedSolid, false, 1],
        [addedWater, true, 1],
        [removedSolid, false, 2],
        [removedWater, true, 2]
      ];
      for (var di = 0; di < defs.length; di++) {
        var layer = makeLayer(defs[di][0], defs[di][1], defs[di][2]);
        if (layer) {
          layers.push(layer);
        }
      }
      return maxDelay;
    }

    function finalizeAnimation() {
      if (!animating || !grid || !dims || !palette) {
        return;
      }
      animating = false;
      buildStatic(grid, dims, palette);
    }

    function bindLayer(layer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, layer.buf);
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 40, 0);
      gl.enableVertexAttribArray(loc.aColor);
      gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, 40, 12);
      gl.enableVertexAttribArray(loc.aCenter);
      gl.vertexAttribPointer(loc.aCenter, 3, gl.FLOAT, false, 40, 24);
      gl.enableVertexAttribArray(loc.aDelay);
      gl.vertexAttribPointer(loc.aDelay, 1, gl.FLOAT, false, 40, 36);
      gl.drawArrays(gl.TRIANGLES, 0, layer.count);
    }

    function draw(now) {
      if (!gl || !grid || !dims) {
        return;
      }
      if (animating && now - animStart >= animTotal) {
        finalizeAnimation();
      }
      resizeCanvas();
      var aspect = canvas.width / Math.max(1, canvas.height);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var delta = lastFrame ? Math.min(60, now - lastFrame) : 16;
      lastFrame = now;
      if (autoOrbit && !drag && !IG.reducedMotion()) {
        cam.yaw += delta * 0.0001;
      }
      var cs = cameraState();
      var proj = perspective(0.82, aspect, 0.5, Math.max(320, cam.dist * 4));
      var view = lookAt(cs.eye, cs.target, [0, 1, 0]);
      var vp = multiply(proj, view);
      var elapsed = animating ? (now - animStart) / 1000 : 0;
      gl.useProgram(program);
      gl.uniformMatrix4fv(loc.uVP, false, vp);
      gl.uniform3f(loc.uCam, cs.eye[0], cs.eye[1], cs.eye[2]);
      gl.uniform1f(loc.uFogNear, cam.dist * 1.6);
      gl.uniform1f(loc.uFogFar, cam.dist * 3.6);
      gl.uniform1f(loc.uAnimDur, ANIM_DUR);
      gl.bindVertexArray(vao);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(loc.uAlpha, 1);
      gl.depthMask(true);
      for (var i = 0; i < layers.length; i++) {
        var layer = layers[i];
        if (layer.water) {
          continue;
        }
        gl.uniform1f(loc.uAnimMode, animating ? layer.mode : 0);
        gl.uniform1f(loc.uAnimTime, elapsed);
        bindLayer(layer);
      }
      gl.uniform1f(loc.uAlpha, 0.74);
      gl.depthMask(false);
      for (var j = 0; j < layers.length; j++) {
        var wlayer = layers[j];
        if (!wlayer.water) {
          continue;
        }
        gl.uniform1f(loc.uAnimMode, animating ? wlayer.mode : 0);
        gl.uniform1f(loc.uAnimTime, elapsed);
        bindLayer(wlayer);
      }
      gl.depthMask(true);
      gl.uniform1f(loc.uAlpha, 1);
      gl.uniform1f(loc.uAnimMode, 0);
    }

    function loop(now) {
      raf = 0;
      if (!visible || !instance.ready) {
        return;
      }
      draw(now);
      if (!IG.reducedMotion()) {
        raf = window.requestAnimationFrame(loop);
      }
    }

    function start() {
      if (!instance.ready || !visible || raf) {
        return;
      }
      if (IG.reducedMotion()) {
        draw(performance.now());
        return;
      }
      lastFrame = 0;
      raf = window.requestAnimationFrame(loop);
    }

    function stop() {
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
    }

    function zoomBy(factor) {
      cam.dist = IG.clamp(cam.dist * factor, cam.minDist, cam.maxDist);
      if (IG.reducedMotion()) {
        draw(performance.now());
      }
    }

    function setGrid(newGrid, newDims, newPalette, opts) {
      opts = opts || {};
      grid = newGrid;
      dims = newDims;
      palette = newPalette;
      cutZ = typeof opts.cutZ === "number" ? opts.cutZ : -1;
      centerY = opts.centerY != null ? opts.centerY : newDims.sy / 2;
      if (!framed || opts.refit) {
        fitCamera();
        framed = true;
      }
      if (!instance.ready) {
        return;
      }
      animating = false;
      resizeCanvas();
      buildStatic(grid, dims, palette);
      draw(performance.now());
      start();
    }

    function transitionGrid(newGrid, newDims, newPalette, opts) {
      opts = opts || {};
      var old = grid;
      if (opts.fromEmpty || !old || old.length !== newGrid.length) {
        old = new Uint8Array(newGrid.length);
      }
      grid = newGrid;
      dims = newDims;
      palette = newPalette;
      cutZ = typeof opts.cutZ === "number" ? opts.cutZ : -1;
      centerY = opts.centerY != null ? opts.centerY : newDims.sy / 2;
      if (!framed || opts.refit) {
        fitCamera();
        framed = true;
      }
      if (!instance.ready) {
        return;
      }
      resizeCanvas();
      var maxDelay = buildDiff(old, newGrid, dims, palette);
      animStart = performance.now();
      animTotal = (maxDelay + ANIM_DUR) * 1000 + 90;
      animating = layers.length > 0 && maxDelay > 0;
      if (IG.reducedMotion()) {
        finalizeAnimation();
      }
      draw(performance.now());
      start();
    }

    function refresh() {
      if (!instance.ready || !grid || !dims) {
        return;
      }
      animating = false;
      buildStatic(grid, dims, palette);
      draw(performance.now());
    }

    function setCutZ(value) {
      cutZ = typeof value === "number" ? value : -1;
      if (!instance.ready || !grid || !dims) {
        return;
      }
      animating = false;
      buildStatic(grid, dims, palette);
      draw(performance.now());
    }

    function pick(clientX, clientY) {
      if (!grid || !dims || !palette) {
        return null;
      }
      var rect = canvas.getBoundingClientRect();
      var nx = ((clientX - rect.left) / rect.width) * 2 - 1;
      var ny = 1 - ((clientY - rect.top) / rect.height) * 2;
      var aspect = rect.width / Math.max(1, rect.height);
      var cs = cameraState();
      var forward = norm3(sub3(cs.target, cs.eye));
      var right = norm3(cross3(forward, [0, 1, 0]));
      var up = cross3(right, forward);
      var tanHalf = Math.tan(0.82 / 2);
      var dir = norm3([
        forward[0] + right[0] * nx * aspect * tanHalf + up[0] * ny * tanHalf,
        forward[1] + right[1] * nx * aspect * tanHalf + up[1] * ny * tanHalf,
        forward[2] + right[2] * nx * aspect * tanHalf + up[2] * ny * tanHalf
      ]);
      var sx = dims.sx;
      var sy = dims.sy;
      var sz = dims.sz;
      var prev = null;
      var maxDist = cam.dist * 3 + 80;
      for (var d = 0.3; d < maxDist; d += 0.08) {
        var px = cs.eye[0] + dir[0] * d;
        var py = cs.eye[1] + dir[1] * d;
        var pz = cs.eye[2] + dir[2] * d;
        var cx = Math.floor(px);
        var cy = Math.floor(py);
        var cz = Math.floor(pz);
        if (cx < 0 || cx >= sx || cy < 0 || cy >= sy || cz < 0 || cz >= sz) {
          continue;
        }
        if (cutZ >= 0 && cz > cutZ) {
          continue;
        }
        var id = grid[cx + sx * (cz + sz * cy)];
        if (id && !(palette[id] && palette[id].water)) {
          return { hit: { x: cx, y: cy, z: cz }, prev: prev };
        }
        if (id === 0) {
          prev = { x: cx, y: cy, z: cz };
        }
      }
      return null;
    }

    function resetView() {
      cam.yaw = options.yaw != null ? options.yaw : -0.72;
      cam.pitch = options.pitch != null ? options.pitch : 0.52;
      fitCamera();
      draw(performance.now());
    }

    canvas.addEventListener("pointerdown", function (e) {
      if (e.button != null && e.button !== 0) {
        return;
      }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      moved = 0;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener("pointermove", function (e) {
      if (!drag || drag.id !== e.pointerId) {
        return;
      }
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      moved += Math.abs(dx) + Math.abs(dy);
      cam.yaw -= dx * 0.008;
      cam.pitch = IG.clamp(cam.pitch + dy * 0.006, 0.08, 1.3);
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (IG.reducedMotion()) {
        draw(performance.now());
      }
    });

    function endDrag(e) {
      if (!drag || drag.id !== e.pointerId) {
        return;
      }
      var wasClick = moved < 5;
      drag = null;
      if (wasClick && options.onClick) {
        options.onClick(e.clientX, e.clientY);
      }
      start();
    }
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    canvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      zoomBy(Math.exp(e.deltaY * 0.0012));
    }, { passive: false });

    canvas.addEventListener("dblclick", function () {
      resetView();
    });

    canvas.addEventListener("keydown", function (e) {
      var handled = true;
      if (e.key === "ArrowLeft") {
        cam.yaw += 0.12;
      } else if (e.key === "ArrowRight") {
        cam.yaw -= 0.12;
      } else if (e.key === "ArrowUp") {
        cam.pitch = IG.clamp(cam.pitch - 0.08, 0.08, 1.3);
      } else if (e.key === "ArrowDown") {
        cam.pitch = IG.clamp(cam.pitch + 0.08, 0.08, 1.3);
      } else if (e.key === "+" || e.key === "=") {
        zoomBy(0.86);
      } else if (e.key === "-" || e.key === "_") {
        zoomBy(1.16);
      } else if (e.key === "r" || e.key === "R") {
        resetView();
      } else {
        handled = false;
      }
      if (handled) {
        e.preventDefault();
        if (IG.reducedMotion()) {
          draw(performance.now());
        }
      }
    });

    instance.setGrid = setGrid;
    instance.transitionGrid = transitionGrid;
    instance.refresh = refresh;
    instance.setCutZ = setCutZ;
    instance.pick = pick;
    instance.resetView = resetView;
    instance.start = start;
    instance.stop = stop;
    instance.zoomBy = zoomBy;
    instance.setAuto = function (on) {
      autoOrbit = !!on;
    };

    if (!initGL()) {
      instance.ready = false;
      return instance;
    }

    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        visible = entries[0].isIntersecting;
        if (visible) {
          start();
        } else {
          stop();
        }
      }, { threshold: 0.05 });
      io.observe(canvas);
    }

    return instance;
  };
})();
