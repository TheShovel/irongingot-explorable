(function () {
  "use strict";
  var IG = window.IG;
  var canvas = IG.$("#threadCanvas");
  if (!canvas) {
    return;
  }
  var ctx = canvas.getContext("2d");
  var playBtn = IG.$("#threadPlay");
  var speedBox = IG.$("#threadSpeed");
  var titleOut = IG.$("#threadTitle");
  var filesOut = IG.$("#threadFiles");
  var textOut = IG.$("#threadText");
  var factsOut = IG.$("#threadFacts");

  var THREADS = [
    {
      key: "main",
      label: "Main thread",
      files: ["src/main.c", "src/packets.c", "src/procedures.c"],
      text: "One thread owns the listening socket and every client socket. It wakes from poll() when a packet arrives or a tick is due, dispatches packets to their handlers, and runs the 20 TPS game tick. Most world changes stay on this thread, so hot paths do not need locks.",
      facts: [
        "20 ticks per second, one tick every 50 ms",
        "Tick order: world time and player state, weather, portals and bows, fluids, inventory sync and save check, wheat, mob AI, projectiles, item and XP entities, mob spawning",
        "Every 15 seconds it writes world.json"
      ]
    },
    {
      key: "pool",
      label: "Thread pool",
      files: ["src/async.c", "src/thread_utils.c"],
      text: "A small pool runs the parallel part of per-player tick state, like timers, eating and breath. Results come back to the main thread, which handles damage, regen and packets afterward so shared state stays consistent. Pool threads use 256 KiB stacks and never write to send queues.",
      facts: [
        "Size is config.max_thread_pool",
        "Only per-player state work runs here",
        "256 KiB stack per pool thread"
      ]
    },
    {
      key: "streamer",
      label: "Chunk streamer",
      files: ["src/main.c", "src/chunk_generator.c"],
      text: "A dedicated thread walks the chunks in view distance around each player. It sends up to 10 chunks per cycle and drops to 4 when more than 512 KiB is waiting in the client's send queue. On a cache miss it generates the chunk synchronously and queues the packet. When there is nothing to do it sleeps 60 ms.",
      facts: [
        "20 ms cycle while working, 60 ms when idle",
        "Up to 10 chunks per cycle, 4 under backlog",
        "Uses a 512 KiB stack"
      ]
    },
    {
      key: "workers",
      label: "Chunk workers",
      files: ["src/chunk_generator.c", "src/worldgen.c"],
      text: "One to six workers pull chunk requests from a shared queue and pre-generate chunks into the same LRU cache. When the queue is quiet, worker 0 looks around active players and keeps a few chunks warm so the streamer finds them ready. Workers share height and biome caches with the main thread.",
      facts: [
        "1 to 6 workers, scaled to CPU count",
        "They never touch player or mob state",
        "512 KiB stack per worker"
      ]
    },
    {
      key: "senders",
      label: "Async senders",
      files: ["src/tools.c", "src/async.c"],
      text: "Each occupied client slot gets a lazy sender thread. The main thread pushes outgoing packets onto that client's queue, and the sender drains it in order with send_all(). A slow connection never holds up the game loop. Buffers start at 128 KiB and grow for large chunk packets, and zlib compresses packets above the threshold.",
      facts: [
        "One mutex and condition variable per client queue",
        "Packets stay ordered per client",
        "Compression threshold defaults to 256 bytes"
      ]
    }
  ];

  var viewW = 900;
  var viewH = 360;
  var dpr = 1;
  var selected = 0;
  var hover = -1;
  var playing = !IG.reducedMotion();
  var progress = IG.reducedMotion() ? 0.44 : 0;
  var speed = 1;
  var visible = true;
  var raf = 0;
  var lastTime = 0;
  var PERIOD = 6000;

  function resize() {
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(280, Math.round(rect.width || 900));
    var h = Math.max(250, Math.round(rect.height || 360));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    viewW = w;
    viewH = h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function layout() {
    var padL = viewW < 620 ? 98 : 138;
    var padR = 14;
    var padT = 24;
    var padB = 12;
    var gap = 7;
    var laneH = (viewH - padT - padB - gap * (THREADS.length - 1)) / THREADS.length;
    return { padL: padL, padR: padR, padT: padT, padB: padB, gap: gap, laneH: laneH, x0: padL, tw: viewW - padL - padR };
  }

  function litAlpha(x, w, playX) {
    return x + w * 0.5 <= playX ? 1 : 0.28;
  }

  function fillBlock(x, y, w, h, rgb, playX) {
    if (w < 0.6 || h < 0.8) {
      return;
    }
    var a = litAlpha(x, w, playX);
    ctx.fillStyle = "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + a.toFixed(2) + ")";
    ctx.fillRect(x, y, w, h);
  }

  function drawMain(top, laneH, L, playX) {
    var cell = L.tw / 20;
    var y = top + 5;
    var h = laneH - 10;
    var h1 = Math.round(h * 0.34);
    var h2 = Math.round(h * 0.26);
    var h3 = h - h1 - h2;
    for (var i = 0; i < 20; i++) {
      var x = L.x0 + i * cell + 1;
      var w = Math.max(2, cell - 2);
      fillBlock(x, y, w, h1, [182, 227, 160], playX);
      fillBlock(x, y + h1, w, h2, [92, 224, 216], playX);
      fillBlock(x, y + h1 + h2, w, h3, [108, 148, 196], playX);
    }
  }

  function drawPool(top, laneH, L, playX) {
    var cell = L.tw / 20;
    var y = top + laneH * 0.3;
    var h = laneH * 0.4;
    for (var i = 0; i < 20; i++) {
      var x = L.x0 + (i + 0.2) * cell;
      fillBlock(x, y, cell * 0.42, h, [126, 200, 80], playX);
    }
  }

  function drawStreamer(top, laneH, L, playX) {
    var cell = L.tw / 50;
    var y = top + laneH * 0.27;
    var h = laneH * 0.46;
    for (var i = 0; i < 50; i++) {
      var x = L.x0 + i * cell;
      var color = i % 5 === 0 ? [126, 200, 80] : [182, 227, 160];
      fillBlock(x, y, Math.max(1.5, cell * 0.56), h, color, playX);
    }
  }

  function drawWorkers(top, laneH, L, playX) {
    var rows = 4;
    var rh = (laneH - 8) / rows;
    for (var r = 0; r < rows; r++) {
      var y = top + 4 + r * rh;
      var h = Math.max(2, rh - 3);
      var pulseCount = 5;
      for (var p = 0; p < pulseCount; p++) {
        var pos = ((p * 0.19 + r * 0.13 + ((p * r) % 3) * 0.07) % 0.94);
        var w = L.tw * 0.035;
        var x = L.x0 + pos * L.tw;
        fillBlock(x, y, w, h, r % 2 === 0 ? [92, 224, 216] : [126, 200, 80], playX);
      }
    }
  }

  function drawSenders(top, laneH, L, playX) {
    var cell = L.tw / 20;
    var y = top + laneH * 0.32;
    var h = laneH * 0.36;
    for (var i = 0; i < 20; i++) {
      var x = L.x0 + (i + 0.55) * cell;
      fillBlock(x, y, cell * 0.32, h, [216, 216, 216], playX);
      if (i % 4 === 0) {
        fillBlock(x + cell * 0.42, y + h * 0.2, cell * 0.2, h * 0.6, [126, 200, 80], playX);
      }
    }
  }

  function draw() {
    if (viewW <= 0) {
      return;
    }
    var L = layout();
    var playX = L.x0 + L.tw * progress;
    ctx.clearRect(0, 0, viewW, viewH);
    var i;
    for (i = 0; i < THREADS.length; i++) {
      var top = L.padT + i * (L.laneH + L.gap);
      if (i === selected) {
        ctx.fillStyle = "rgba(182, 227, 160, 0.08)";
      } else if (i === hover) {
        ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
      } else {
        ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      }
      ctx.fillRect(L.x0 - 8, top, L.tw + 16, L.laneH);
      if (i === selected) {
        ctx.fillStyle = "#b6e3a0";
        ctx.fillRect(L.x0 - 8, top, 3, L.laneH);
      }
    }

    ctx.strokeStyle = "rgba(255, 255, 255, 0.055)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    var totalH = THREADS.length * L.laneH + (THREADS.length - 1) * L.gap;
    for (i = 0; i <= 20; i++) {
      var gx = Math.round(L.x0 + (L.tw * i) / 20) + 0.5;
      ctx.moveTo(gx, L.padT);
      ctx.lineTo(gx, L.padT + totalH);
    }
    ctx.stroke();

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    var labelSize = viewW < 620 ? 10 : 12;
    for (i = 0; i < THREADS.length; i++) {
      var rowTop = L.padT + i * (L.laneH + L.gap);
      ctx.font = "bold " + labelSize + "px 'Courier New', monospace";
      ctx.fillStyle = i === selected ? "#b6e3a0" : "#c6c6c6";
      ctx.fillText(THREADS[i].label, 10, rowTop + L.laneH / 2);
      if (THREADS[i].key === "main") {
        drawMain(rowTop, L.laneH, L, playX);
      } else if (THREADS[i].key === "pool") {
        drawPool(rowTop, L.laneH, L, playX);
      } else if (THREADS[i].key === "streamer") {
        drawStreamer(rowTop, L.laneH, L, playX);
      } else if (THREADS[i].key === "workers") {
        drawWorkers(rowTop, L.laneH, L, playX);
      } else {
        drawSenders(rowTop, L.laneH, L, playX);
      }
    }

    ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
    ctx.fillRect(Math.round(playX) - 2, L.padT - 4, 4, totalH + 8);
    ctx.fillStyle = "#d8f0a0";
    ctx.fillRect(Math.round(playX) - 1, L.padT - 4, 2, totalH + 8);
    ctx.beginPath();
    ctx.moveTo(playX - 6, L.padT - 12);
    ctx.lineTo(playX + 6, L.padT - 12);
    ctx.lineTo(playX, L.padT - 3);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(182, 227, 160, 0.55)";
    ctx.font = "bold 10px 'Courier New', monospace";
    ctx.textAlign = "right";
    ctx.fillText("1 second", viewW - 14, L.padT - 14);
  }

  function frame(now) {
    raf = 0;
    if (!visible) {
      return;
    }
    if (playing) {
      var dt = lastTime ? Math.min(80, now - lastTime) : 16;
      progress = (progress + (dt * speed) / PERIOD) % 1;
      lastTime = now;
    }
    draw();
    if (playing) {
      raf = window.requestAnimationFrame(frame);
    }
  }

  function start() {
    if (raf || !visible || !playing) {
      return;
    }
    lastTime = 0;
    raf = window.requestAnimationFrame(frame);
  }

  function stop() {
    if (raf) {
      window.cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function setPlayLabel() {
    if (playBtn) {
      playBtn.textContent = playing ? "Pause" : "Play";
      playBtn.setAttribute("aria-pressed", playing ? "true" : "false");
    }
  }

  function selectThread(index) {
    selected = IG.clamp(index, 0, THREADS.length - 1);
    var data = THREADS[selected];
    titleOut.textContent = data.label;
    filesOut.innerHTML = "";
    data.files.forEach(function (file) {
      var chip = document.createElement("span");
      chip.className = "file-chip";
      chip.textContent = file;
      filesOut.appendChild(chip);
    });
    textOut.textContent = data.text;
    factsOut.innerHTML = "";
    data.facts.forEach(function (fact) {
      var li = document.createElement("li");
      li.textContent = fact;
      factsOut.appendChild(li);
    });
    draw();
  }

  function laneAt(clientY) {
    var rect = canvas.getBoundingClientRect();
    var y = ((clientY - rect.top) / Math.max(1, rect.height)) * viewH;
    var L = layout();
    for (var i = 0; i < THREADS.length; i++) {
      var top = L.padT + i * (L.laneH + L.gap);
      if (y >= top && y <= top + L.laneH) {
        return i;
      }
    }
    return -1;
  }

  canvas.addEventListener("pointermove", function (e) {
    var lane = laneAt(e.clientY);
    if (lane !== hover) {
      hover = lane;
      canvas.style.cursor = lane >= 0 ? "pointer" : "default";
      if (!playing) {
        draw();
      }
    }
  });

  canvas.addEventListener("pointerleave", function () {
    if (hover !== -1) {
      hover = -1;
      if (!playing) {
        draw();
      }
    }
  });

  canvas.addEventListener("click", function (e) {
    var lane = laneAt(e.clientY);
    if (lane >= 0) {
      selectThread(lane);
    }
  });

  if (playBtn) {
    playBtn.addEventListener("click", function () {
      playing = !playing;
      setPlayLabel();
      if (playing) {
        start();
      } else {
        stop();
        draw();
      }
    });
  }

  if (speedBox) {
    speedBox.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-speed]");
      if (!btn) {
        return;
      }
      speed = Number(btn.getAttribute("data-speed")) || 1;
      IG.activate(IG.$$("#threadSpeed button"), btn);
    });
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

  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function () {
      resize();
      draw();
    });
    ro.observe(canvas);
  }
  window.addEventListener("resize", function () {
    resize();
    draw();
  });

  setPlayLabel();
  resize();
  selectThread(0);
  if (playing) {
    start();
  }
})();
