(function () {
  "use strict";
  var IG = window.IG;
  var heads = IG.$$(".chapter > .section-head");
  if (!heads.length) {
    return;
  }

  var BLOCKS = {
    vanilla: { kind: "grass", label: "Grass Block", accent: "#7ec850", particles: ["#5da13b", "#7ec850", "#6e4d34", "#5b3e28"] },
    regenerate: { kind: "oak_log", label: "Oak Log", accent: "#b8915c", particles: ["#5c4329", "#4b3722", "#b8915c", "#9c7747"] },
    worldgen: { kind: "diamond_ore", label: "Diamond Ore", accent: "#5ce0d8", particles: ["#5ce0d8", "#9df7f1", "#7c7e80", "#5c5e60"] },
    edits: { kind: "crafting_table", label: "Crafting Table", accent: "#c9965b", particles: ["#9e7346", "#b68957", "#4a321d", "#8c969c"] },
    factory: { kind: "chest", label: "Chest", accent: "#e8c65a", particles: ["#9e7036", "#b58344", "#e8c65a", "#382510"] },
    sections: { kind: "iron_block", label: "Iron Block", accent: "#d8dadc", particles: ["#d8dadc", "#e8eaec", "#b4b8bc", "#989ca0"] },
    samples: { kind: "emerald_block", label: "Emerald Block", accent: "#58d874", particles: ["#38b856", "#58d874", "#8cf0a0", "#1f8a3b"] },
    threads: { kind: "furnace", label: "Furnace", accent: "#ff9b42", particles: ["#6d6f72", "#808285", "#ff8c28", "#ffd24c"] },
    packets: { kind: "observer", label: "Observer", accent: "#e05a52", particles: ["#6d6f72", "#4e5052", "#e03e36", "#ff7a70"] },
    wire: { kind: "piston", label: "Piston", accent: "#b38652", particles: ["#b38652", "#aeb2b6", "#6d6f72", "#8c6438"] },
    memory: { kind: "bedrock", label: "Bedrock", accent: "#8c9296", particles: ["#26282a", "#3c3f42", "#565a5e", "#18191b"] },
    limits: { kind: "tnt", label: "TNT", accent: "#e06c60", particles: ["#c4382b", "#a32a20", "#ececec", "#3a1a14"] },
    ai: { kind: "command_block", label: "Command Block", accent: "#5ce0d8", particles: ["#b37452", "#5ce0d8", "#7ec850", "#b6e3a0"] }
  };

  var FACE_NORMALS = {
    top: [0, -1, 0],
    bottom: [0, 1, 0],
    right: [1, 0, 0],
    left: [-1, 0, 0],
    front: [0, 0, 1],
    back: [0, 0, -1]
  };

  var LIGHT = (function () {
    var lx = 0.36, ly = -0.80, lz = 0.48;
    var len = Math.sqrt(lx * lx + ly * ly + lz * lz);
    return [lx / len, ly / len, lz / len];
  })();

  function hash(x, y, seed) {
    var h = Math.imul(x + 37, 374761393) ^ Math.imul(y + 17, 668265263) ^ Math.imul(seed || 1, 1442695041);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function makeCanvas() {
    var c = document.createElement("canvas");
    c.width = 16;
    c.height = 16;
    return c;
  }

  function fillNoise(ctx, colors, seed, x0, y0, w, h) {
    x0 = x0 || 0;
    y0 = y0 || 0;
    w = w || 16;
    h = h || 16;
    for (var y = y0; y < y0 + h; y++) {
      for (var x = x0; x < x0 + w; x++) {
        var idx = Math.floor(hash(x, y, seed) * colors.length) % colors.length;
        ctx.fillStyle = colors[idx];
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  function px(ctx, x, y, color, w, h) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w || 1, h || 1);
  }

  function buildTexture(kind, face, seed) {
    var c = makeCanvas();
    var ctx = c.getContext("2d");
    var dirt = ["#6e4d34", "#5b3e28", "#7d5a3e", "#4d3320"];
    var grass = ["#5da13b", "#6cb546", "#4c8a2e", "#7ec850"];
    var stone = ["#6c6e70", "#7c7e80", "#5c5e60", "#8a8c8e"];
    var cobble = ["#686a6d", "#56585b", "#7c7e82", "#4b4d50"];
    var oak = ["#a67b4b", "#8c6339", "#b68957", "#966d41"];

    if (kind === "grass") {
      if (face === "top") {
        fillNoise(ctx, grass, seed);
      } else if (face === "bottom") {
        fillNoise(ctx, dirt, seed + 5);
      } else {
        fillNoise(ctx, dirt, seed + 9);
        for (var x = 0; x < 16; x++) {
          var drop = 3 + Math.floor(hash(x, 2, seed + 13) * 3);
          for (var y = 0; y < drop; y++) {
            var g = grass[Math.floor(hash(x, y, seed + 21) * grass.length)];
            px(ctx, x, y, g);
          }
          px(ctx, x, drop, "#416c27");
        }
      }
    } else if (kind === "oak_log") {
      if (face === "top" || face === "bottom") {
        fillNoise(ctx, ["#4b3722", "#5c4329"], seed);
        px(ctx, 1, 1, "#b8915c", 14, 14);
        px(ctx, 2, 2, "#9c7747", 12, 12);
        px(ctx, 3, 3, "#cfb07a", 10, 10);
        px(ctx, 4, 4, "#a67f4d", 8, 8);
        px(ctx, 5, 5, "#c4a068", 6, 6);
        px(ctx, 6, 6, "#8c693c", 4, 4);
        px(ctx, 7, 7, "#b8915c", 2, 2);
      } else {
        for (var lx = 0; lx < 16; lx++) {
          var col = ["#5c4329", "#4b3722", "#6b4f32", "#3d2b19"][lx % 4];
          for (var ly = 0; ly < 16; ly++) {
            px(ctx, lx, ly, hash(lx, ly, seed) > 0.7 ? "#3d2b19" : col);
          }
        }
      }
    } else if (kind === "diamond_ore") {
      fillNoise(ctx, stone, seed);
      var spots = [[3, 3], [4, 4], [10, 2], [11, 3], [6, 9], [7, 10], [11, 11], [12, 10], [2, 12]];
      for (var i = 0; i < spots.length; i++) {
        var sx = (spots[i][0] + seed) % 14 + 1;
        var sy = (spots[i][1] + seed * 3) % 14 + 1;
        px(ctx, sx, sy, "#2ba8a2", 2, 2);
        px(ctx, sx, sy, "#5ce0d8", 1, 2);
        px(ctx, sx, sy, "#9df7f1", 1, 1);
      }
    } else if (kind === "crafting_table") {
      if (face === "top") {
        fillNoise(ctx, oak, seed);
        px(ctx, 2, 2, "#4a321d", 12, 12);
        for (var gx = 0; gx < 3; gx++) {
          for (var gy = 0; gy < 3; gy++) {
            px(ctx, 3 + gx * 4, 3 + gy * 4, "#b68957", 3, 3);
          }
        }
      } else if (face === "bottom") {
        fillNoise(ctx, oak, seed + 3);
        px(ctx, 0, 7, "#6b4927", 16, 1);
        px(ctx, 0, 15, "#6b4927", 16, 1);
      } else {
        fillNoise(ctx, oak, seed + 4);
        px(ctx, 0, 0, "#5c3d20", 16, 2);
        px(ctx, 0, 0, "#5c3d20", 2, 16);
        px(ctx, 14, 0, "#5c3d20", 2, 16);
        px(ctx, 0, 14, "#5c3d20", 16, 2);
        px(ctx, 4, 4, "#4a321d", 8, 8);
        px(ctx, 5, 5, "#b68957", 6, 6);
        px(ctx, 6, 6, "#8c969c", 2, 4);
        px(ctx, 9, 6, "#8c969c", 1, 4);
        px(ctx, 5, 10, "#3b2816", 6, 1);
      }
    } else if (kind === "chest") {
      fillNoise(ctx, ["#9e7036", "#875c28", "#b58344"], seed);
      px(ctx, 0, 0, "#382510", 16, 1);
      px(ctx, 0, 15, "#382510", 16, 1);
      px(ctx, 0, 0, "#382510", 1, 16);
      px(ctx, 15, 0, "#382510", 1, 16);
      if (face !== "top" && face !== "bottom") {
        px(ctx, 0, 5, "#241608", 16, 1);
        if (face === "front") {
          px(ctx, 6, 3, "#9c7c28", 4, 5);
          px(ctx, 7, 4, "#e8c65a", 2, 3);
          px(ctx, 7, 4, "#f7e28b", 1, 1);
        }
      }
    } else if (kind === "iron_block") {
      fillNoise(ctx, ["#d8dadc", "#dfe1e3", "#cfd2d5"], seed);
      px(ctx, 0, 0, "#f4f6f8", 16, 1);
      px(ctx, 0, 0, "#f4f6f8", 1, 16);
      px(ctx, 0, 15, "#989ca0", 16, 1);
      px(ctx, 15, 0, "#989ca0", 1, 16);
      px(ctx, 2, 2, "#b4b8bc", 12, 1);
      px(ctx, 2, 2, "#b4b8bc", 1, 12);
      px(ctx, 2, 13, "#eef0f2", 12, 1);
      px(ctx, 13, 2, "#eef0f2", 1, 12);
    } else if (kind === "emerald_block") {
      fillNoise(ctx, ["#2ca64a", "#38b856", "#23913e"], seed);
      px(ctx, 0, 0, "#8cf0a0", 16, 1);
      px(ctx, 0, 0, "#8cf0a0", 1, 16);
      px(ctx, 0, 15, "#19702e", 16, 1);
      px(ctx, 15, 0, "#19702e", 1, 16);
      px(ctx, 3, 3, "#58d874", 10, 10);
      px(ctx, 4, 4, "#23913e", 8, 8);
      px(ctx, 5, 5, "#8cf0a0", 6, 6);
      px(ctx, 6, 6, "#b6f7c4", 4, 4);
      px(ctx, 7, 7, "#e2ffea", 2, 2);
    } else if (kind === "furnace") {
      if (face === "top") {
        fillNoise(ctx, stone, seed);
        px(ctx, 2, 2, "#4c4e50", 12, 12);
        px(ctx, 4, 4, "#66686a", 8, 8);
      } else if (face === "front") {
        fillNoise(ctx, cobble, seed + 2);
        px(ctx, 3, 2, "#3a3c3e", 10, 4);
        px(ctx, 4, 3, "#1f2022", 8, 2);
        px(ctx, 3, 8, "#26282a", 10, 7);
        px(ctx, 4, 9, "#d94814", 8, 5);
        px(ctx, 5, 10, "#ff8c28", 6, 4);
        px(ctx, 6, 11, "#ffd24c", 4, 2);
      } else {
        fillNoise(ctx, cobble, seed + 7);
      }
    } else if (kind === "observer") {
      fillNoise(ctx, ["#585a5e", "#6a6c70", "#4b4d50"], seed);
      if (face === "front") {
        px(ctx, 2, 4, "#2b2d30", 12, 2);
        px(ctx, 3, 6, "#d8dade", 3, 2);
        px(ctx, 10, 6, "#d8dade", 3, 2);
        px(ctx, 4, 6, "#1f2124", 1, 2);
        px(ctx, 11, 6, "#1f2124", 1, 2);
        px(ctx, 6, 10, "#2b2d30", 4, 3);
        px(ctx, 7, 11, "#e03e36", 2, 2);
        px(ctx, 7, 11, "#ff7a70", 1, 1);
      } else if (face === "back") {
        px(ctx, 5, 5, "#2b2d30", 6, 6);
        px(ctx, 6, 6, "#d9382e", 4, 4);
        px(ctx, 7, 7, "#ff7a70", 2, 2);
      } else if (face === "top") {
        px(ctx, 6, 3, "#2b2d30", 4, 10);
        px(ctx, 5, 9, "#2b2d30", 6, 2);
        px(ctx, 4, 8, "#2b2d30", 8, 1);
      } else {
        px(ctx, 2, 7, "#2b2d30", 12, 2);
      }
    } else if (kind === "piston") {
      if (face === "top") {
        fillNoise(ctx, ["#b38652", "#8c6438", "#c99c66"], seed);
        px(ctx, 2, 2, "#755129", 12, 12);
        px(ctx, 3, 3, "#b38652", 10, 10);
      } else if (face === "bottom") {
        fillNoise(ctx, cobble, seed + 4);
      } else {
        fillNoise(ctx, cobble, seed + 6);
        fillNoise(ctx, ["#b38652", "#c99c66", "#8c6438"], seed + 1, 0, 0, 16, 4);
        px(ctx, 0, 4, "#aeb2b6", 16, 2);
        px(ctx, 0, 6, "#46484b", 16, 1);
      }
    } else if (kind === "bedrock") {
      fillNoise(ctx, ["#26282a", "#3c3f42", "#565a5e", "#18191b", "#474a4e"], seed);
    } else if (kind === "tnt") {
      if (face === "top" || face === "bottom") {
        fillNoise(ctx, ["#b83428", "#8f241b", "#3a1a14"], seed);
        px(ctx, 6, 6, "#dcdcdc", 4, 4);
        px(ctx, 7, 7, "#262626", 2, 2);
      } else {
        for (var tx = 0; tx < 16; tx++) {
          var tc = tx % 2 === 0 ? "#c4382b" : "#a32a20";
          px(ctx, tx, 0, tc, 1, 16);
        }
        px(ctx, 0, 5, "#ececec", 16, 6);
        // Pixel TNT lettering
        px(ctx, 2, 6, "#181818", 3, 1);
        px(ctx, 3, 6, "#181818", 1, 4);
        px(ctx, 6, 6, "#181818", 1, 4);
        px(ctx, 7, 7, "#181818", 1, 1);
        px(ctx, 8, 8, "#181818", 1, 1);
        px(ctx, 9, 6, "#181818", 1, 4);
        px(ctx, 11, 6, "#181818", 3, 1);
        px(ctx, 12, 6, "#181818", 1, 4);
      }
    } else if (kind === "command_block") {
      fillNoise(ctx, ["#b37452", "#9e6242", "#8c563a"], seed);
      px(ctx, 0, 0, "#593624", 16, 1);
      px(ctx, 0, 15, "#593624", 16, 1);
      px(ctx, 0, 0, "#593624", 1, 16);
      px(ctx, 15, 0, "#593624", 1, 16);
      px(ctx, 3, 3, "#3b2a22", 10, 10);
      px(ctx, 5, 5, "#5ce0d8", 2, 2);
      px(ctx, 9, 5, "#7ec850", 2, 2);
      px(ctx, 7, 7, "#b6e3a0", 2, 2);
      px(ctx, 5, 9, "#7ec850", 2, 2);
      px(ctx, 9, 9, "#5ce0d8", 2, 2);
    }

    return c.toDataURL();
  }

  function rotateNormal(n, rx, ry) {
    // CSS rotateX(rx) then rotateY(ry) applies rotateY then rotateX in object space:
    // v' = R_x(rx) * R_y(ry) * v
    var cy = Math.cos(ry), sy = Math.sin(ry);
    var cx = Math.cos(rx), sx = Math.sin(rx);
    var x1 = n[0] * cy + n[2] * sy;
    var y1 = n[1];
    var z1 = -n[0] * sy + n[2] * cy;
    return [
      x1,
      y1 * cx - z1 * sx,
      y1 * sx + z1 * cx
    ];
  }

  var reduceMotion = IG.reducedMotion();
  var instances = [];

  heads.forEach(function (head, index) {
    var section = head.closest(".chapter");
    var id = section ? section.id : "";
    var spec = BLOCKS[id] || BLOCKS.vanilla;

    head.style.setProperty("--block-accent", spec.accent);

    if (!head.querySelector(".section-head-copy")) {
      var copyWrap = document.createElement("div");
      copyWrap.className = "section-head-copy";
      while (head.firstChild) {
        copyWrap.appendChild(head.firstChild);
      }
      head.appendChild(copyWrap);
    }

    var stage = document.createElement("div");
    stage.className = "title-block-stage";
    stage.setAttribute("role", "button");
    stage.setAttribute("tabindex", "0");
    stage.setAttribute("aria-label", spec.label + " — drag to rotate in 3D, click to pop");
    stage.title = spec.label + " — drag to rotate, click to pop";

    var fxCanvas = document.createElement("canvas");
    fxCanvas.className = "title-block-fx";
    fxCanvas.width = 160;
    fxCanvas.height = 160;
    fxCanvas.setAttribute("aria-hidden", "true");
    var fxCtx = fxCanvas.getContext("2d");

    var cube = document.createElement("div");
    cube.className = "mc-cube";

    var faces = {};
    ["front", "back", "right", "left", "top", "bottom"].forEach(function (faceName, fi) {
      var f = document.createElement("div");
      f.className = "mc-face mc-face--" + faceName;
      f.style.backgroundImage = "url(" + buildTexture(spec.kind, faceName, index * 19 + fi * 7 + 1) + ")";
      cube.appendChild(f);
      faces[faceName] = f;
    });

    stage.appendChild(cube);
    stage.appendChild(fxCanvas);
    head.insertBefore(stage, head.firstChild);

    var state = {
      head: head,
      stage: stage,
      cube: cube,
      faces: faces,
      fxCanvas: fxCanvas,
      fxCtx: fxCtx,
      spec: spec,
      visible: false,
      rx: -24,
      ry: 36 + index * 22,
      vx: 0,
      vy: 0,
      bounce: 0,
      bounceVel: 0,
      flash: 0,
      dragging: false,
      moved: 0,
      lastX: 0,
      lastY: 0,
      hovering: false,
      phase: index * 0.85,
      particles: []
    };

    function spawnBurst() {
      var count = 12;
      for (var i = 0; i < count; i++) {
        var ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        var spd = 1.4 + Math.random() * 2.8;
        state.particles.push({
          x: 80 + (Math.random() - 0.5) * 24,
          y: 78 + (Math.random() - 0.5) * 24,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.8,
          size: 5 + Math.floor(Math.random() * 5),
          color: spec.particles[i % spec.particles.length],
          life: 1
        });
      }
    }

    function popBlock() {
      state.bounceVel = 0.28;
      state.vy += 10;
      state.vx += (Math.random() - 0.5) * 4;
      state.flash = 1;
      if (!reduceMotion) {
        spawnBurst();
      }
      renderFrame(performance.now());
    }

    stage.addEventListener("pointerdown", function (e) {
      state.dragging = true;
      state.moved = 0;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      stage.classList.add("is-dragging");
      if (stage.setPointerCapture) {
        try { stage.setPointerCapture(e.pointerId); } catch (err) {}
      }
    });

    stage.addEventListener("pointermove", function (e) {
      if (!state.dragging) {
        return;
      }
      var dx = e.clientX - state.lastX;
      var dy = e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
      state.moved += Math.abs(dx) + Math.abs(dy);
      state.ry += dx * 0.75;
      state.rx = IG.clamp(state.rx - dy * 0.75, -85, 85);
      state.vy = dx * 0.35;
      state.vx = -dy * 0.35;
      renderFrame(performance.now());
    });

    function endDrag(e) {
      if (!state.dragging) {
        return;
      }
      state.dragging = false;
      stage.classList.remove("is-dragging");
      if (stage.releasePointerCapture && e && e.pointerId != null) {
        try { stage.releasePointerCapture(e.pointerId); } catch (err) {}
      }
      if (state.moved < 6) {
        popBlock();
      }
    }

    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);

    stage.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        popBlock();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        state.vy -= 4;
        renderFrame(performance.now());
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        state.vy += 4;
        renderFrame(performance.now());
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        state.rx = IG.clamp(state.rx + 12, -85, 85);
        renderFrame(performance.now());
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        state.rx = IG.clamp(state.rx - 12, -85, 85);
        renderFrame(performance.now());
      }
    });

    // Subtle 3D tilt on the title card itself
    head.addEventListener("pointerenter", function () {
      state.hovering = true;
    });

    head.addEventListener("pointermove", function (e) {
      if (reduceMotion) return;
      var rect = head.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      var ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      head.style.setProperty("--card-rx", (-ny * 2.2).toFixed(2) + "deg");
      head.style.setProperty("--card-ry", (nx * 2.2).toFixed(2) + "deg");
    });

    head.addEventListener("pointerleave", function () {
      state.hovering = false;
      head.style.setProperty("--card-rx", "0deg");
      head.style.setProperty("--card-ry", "0deg");
    });

    head.addEventListener("click", function (e) {
      if (e.target.closest(".title-block-stage") || e.target.closest("a, button")) {
        return;
      }
      head.classList.remove("is-pressed");
      void head.offsetWidth;
      head.classList.add("is-pressed");
      popBlock();
    });

    instances.push(state);
    renderFrame(performance.now(), true);
  });

  function renderFrame(now, force) {
    var t = now * 0.001;
    for (var i = 0; i < instances.length; i++) {
      var s = instances[i];
      if (!force && !s.visible && s.particles.length === 0 && !s.dragging && Math.abs(s.bounce) < 0.001) {
        continue;
      }

      if (!force && !s.dragging) {
        if (!reduceMotion) {
          var targetSpeed = s.hovering ? 0.65 : 0.24;
          s.ry += targetSpeed + s.vy;
          s.rx += s.vx;
          s.rx = IG.lerp(s.rx, -22, 0.018);
          s.vx *= 0.91;
          s.vy *= 0.92;
        }
      }

      // Spring bounce
      s.bounceVel += -s.bounce * 0.26;
      s.bounceVel *= 0.78;
      s.bounce += s.bounceVel;
      if (s.flash > 0) {
        s.flash = Math.max(0, s.flash - 0.08);
      }

      var bob = reduceMotion ? 0 : Math.sin(t * 2.1 + s.phase) * 4.5;
      var scale = 1 + s.bounce * 0.32;
      s.cube.style.transform =
        "translateY(" + bob.toFixed(2) + "px) scale3d(" + scale.toFixed(3) + "," + (1 / Math.sqrt(scale)).toFixed(3) + "," + scale.toFixed(3) + ") " +
        "rotateX(" + s.rx.toFixed(2) + "deg) rotateY(" + s.ry.toFixed(2) + "deg)";

      var rxRad = (s.rx * Math.PI) / 180;
      var ryRad = (s.ry * Math.PI) / 180;
      var faceKeys = ["front", "back", "right", "left", "top", "bottom"];
      for (var fk = 0; fk < faceKeys.length; fk++) {
        var fname = faceKeys[fk];
        var n = rotateNormal(FACE_NORMALS[fname], rxRad, ryRad);
        var dot = n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2];
        var bright = 0.64 + Math.max(-0.2, dot) * 0.42 + s.flash * 0.38;
        s.faces[fname].style.filter = "brightness(" + bright.toFixed(2) + ")";
      }

      // Particle burst
      if (s.particles.length) {
        var ctx = s.fxCtx;
        ctx.clearRect(0, 0, 160, 160);
        for (var p = s.particles.length - 1; p >= 0; p--) {
          var pt = s.particles[p];
          pt.x += pt.vx;
          pt.y += pt.vy;
          pt.vy += 0.22;
          pt.life -= 0.032;
          if (pt.life <= 0) {
            s.particles.splice(p, 1);
            continue;
          }
          ctx.globalAlpha = Math.max(0, pt.life);
          ctx.fillStyle = pt.color;
          ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
        }
        ctx.globalAlpha = 1;
      } else if (s.fxCleared !== true) {
        s.fxCtx.clearRect(0, 0, 160, 160);
        s.fxCleared = true;
      }
      if (s.particles.length) {
        s.fxCleared = false;
      }
    }
  }

  var raf = 0;
  function loop(now) {
    renderFrame(now);
    raf = window.requestAnimationFrame(loop);
  }

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        for (var i = 0; i < instances.length; i++) {
          if (instances[i].head === entry.target) {
            instances[i].visible = entry.isIntersecting;
          }
        }
      });
    }, { threshold: 0.05, rootMargin: "120px 0px" });
    instances.forEach(function (s) {
      io.observe(s.head);
    });
  } else {
    instances.forEach(function (s) {
      s.visible = true;
    });
  }

  if (!reduceMotion) {
    raf = window.requestAnimationFrame(loop);
  }
})();
