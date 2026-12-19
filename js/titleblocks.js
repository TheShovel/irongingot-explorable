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

  // Vanilla Minecraft block textures extracted from the 1.21.8 client jar.
  // Faces map to per-block 16x16 PNGs in the blocks asset folder.
  function blockFaces(kind) {
    var all = function (file) {
      return { front: file, back: file, left: file, right: file, top: file, bottom: file };
    };
    var F = {
      grass: { front: 'grass_side.png', back: 'grass_side.png', left: 'grass_side.png', right: 'grass_side.png', top: 'grass_top.png', bottom: 'grass_bottom.png' },
      oak_log: { front: 'oak_log_side.png', back: 'oak_log_side.png', left: 'oak_log_side.png', right: 'oak_log_side.png', top: 'oak_log_top.png', bottom: 'oak_log_top.png' },
      diamond_ore: all('diamond_ore.png'),
      crafting_table: { front: 'crafting_table_front.png', back: 'crafting_table_side.png', left: 'crafting_table_front.png', right: 'crafting_table_side.png', top: 'crafting_table_top.png', bottom: 'crafting_table_bottom.png' },
      chest: { front: 'chest_front.png', back: 'chest_back.png', left: 'chest_side.png', right: 'chest_side.png', top: 'chest_top.png', bottom: 'chest_bottom.png' },
      iron_block: all('iron_block.png'),
      emerald_block: all('emerald_block.png'),
      furnace: { front: 'furnace_front.png', back: 'furnace_side.png', left: 'furnace_side.png', right: 'furnace_side.png', top: 'furnace_top.png', bottom: 'furnace_top.png' },
      observer: { front: 'observer_front.png', back: 'observer_back.png', left: 'observer_side.png', right: 'observer_side.png', top: 'observer_top.png', bottom: 'observer_back.png' },
      piston: { front: 'piston_side.png', back: 'piston_side.png', left: 'piston_side.png', right: 'piston_side.png', top: 'piston_top.png', bottom: 'piston_bottom.png' },
      bedrock: all('bedrock.png'),
      tnt: { front: 'tnt_side.png', back: 'tnt_side.png', left: 'tnt_side.png', right: 'tnt_side.png', top: 'tnt_top.png', bottom: 'tnt_bottom.png' },
      command_block: { front: 'command_block_front.png', back: 'command_block_back.png', left: 'command_block_side.png', right: 'command_block_side.png', top: 'command_block_side.png', bottom: 'command_block_side.png' },
    };
    return F[kind] || F.grass;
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
    var textures = blockFaces(spec.kind);
    ["front", "back", "right", "left", "top", "bottom"].forEach(function (faceName) {
      var f = document.createElement("div");
      f.className = "mc-face mc-face--" + faceName;
      f.style.backgroundImage = "url(assets/blocks/" + textures[faceName] + ")";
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
      ry: spec.kind === "chest" ? -14 : 36 + index * 22,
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
