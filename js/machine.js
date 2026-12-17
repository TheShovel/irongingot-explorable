(function () {
  "use strict";
  var IG = window.IG;

  var ARCH = {
    client: {
      title: "Minecraft client",
      files: ["Minecraft 1.21.8", "protocol 772"],
      body: "A normal vanilla client can join directly. Packets are wrapped with a length prefix and compressed with zlib once they get bigger than 256 bytes.",
      facts: [
        "No mod or custom client needed",
        "Protocol 772 is the 1.21.8 protocol"
      ],
      metricValue: "1.21.8",
      metricLabel: "target game version"
    },
    socket: {
      title: "Socket loop",
      files: ["src/main.c", "src/tools.c"],
      body: "One thread waits on the open sockets. It wakes up when a packet arrives or a tick is due, so it does not busy wait.",
      facts: [
        "One poll loop handles all clients",
        "Packet format is length, packet ID, then data"
      ],
      metricValue: "~0.07%",
      metricLabel: "idle CPU with poll() in the project's notes"
    },
    state: {
      title: "handlePacket()",
      files: ["src/packets.c", "src/main.c", "include/procedures.h"],
      body: "Packet handlers update players, inventories and blocks. Responses go onto the client's send queue instead of being written to the socket straight away.",
      facts: [
        "Game logic runs on one thread, so there are no locks on hot paths",
        "Blocks are 16-bit IDs, with 493 block types in Iron Ingot"
      ],
      metricValue: "~170+",
      metricLabel: "client-to-server packet handlers"
    },
    sender: {
      title: "Async sender",
      files: ["src/tools.c", "src/async.c"],
      body: "Each connected player gets a sender thread. It empties that player's packet queue in order, so a slow connection does not hold up the game loop.",
      facts: [
        "Chunk packets get compressed when they are large",
        "The send buffer starts at 128 KiB and grows when needed"
      ],
      metricValue: "128 KiB",
      metricLabel: "initial outbound packet buffer"
    },
    tick: {
      title: "handleServerTick()",
      files: ["src/procedures.c"],
      body: "The server ticks 20 times a second. Time, weather, fluids, mobs, items and projectiles all move on that clock.",
      facts: [
        "Each tick takes 50 ms",
        "Mobs far from players skip their AI"
      ],
      metricValue: "20 TPS",
      metricLabel: "fixed tick rate"
    },
    pool: {
      title: "Global thread pool",
      files: ["src/async.c", "src/thread_utils.c"],
      body: "A small thread pool handles some per-player work in parallel, like timers and breath. Anything that changes the shared world stays on the main thread.",
      facts: [
        "Pool threads use 128 KiB stacks",
        "Workers never send packets directly"
      ],
      metricValue: "128 KiB",
      metricLabel: "pool thread stack size"
    },
    disk: {
      title: "world.json",
      files: ["src/serialize.c", "world.json", "src/config.c"],
      body: "Every 15 seconds the server writes world.json. It holds player edits, players, saved mobs and some block states. Generated terrain is left out.",
      facts: [
        "Terrain comes back from the seed",
        "Saved edits are applied over generated blocks on load"
      ],
      metricValue: "15 s",
      metricLabel: "save interval"
    },
    streamer: {
      title: "Chunk streamer",
      files: ["src/main.c", "src/chunk_generator.c"],
      body: "A thread checks which chunks around each player still need to be sent. It builds the missing ones and queues them, a few at a time.",
      facts: [
        "Up to 10 chunks per 20 ms cycle",
        "Slows down with a backlog and idles at 60 ms when caught up"
      ],
      metricValue: "20 ms",
      metricLabel: "streamer cycle"
    },
    cache: {
      title: "LRU cache",
      files: ["src/chunk_generator.c", "include/chunk_generator.h"],
      body: "Chunks sit in a 24-slot cache while they are being sent, and old slots get reused. Uniform sections keep one block value and no array.",
      facts: [
        "A mixed section allocates 8 KiB only when needed",
        "The code default is 8 slots, and server.conf uses 24"
      ],
      metricValue: "24",
      metricLabel: "chunk slots in server.conf"
    },
    workers: {
      title: "Chunk workers",
      files: ["src/chunk_generator.c", "src/worldgen.c"],
      body: "One to six workers generate chunks and fill the same cache. When nothing urgent is waiting, they pre-build a few chunks near players.",
      facts: [
        "Cave and ore noise uses a 4×4×4 sample grid",
        "Workers share caches for height, biomes and structures"
      ],
      metricValue: "1-6",
      metricLabel: "generation worker threads"
    }
  };

  var nodes = IG.$$(".arch-node[data-arch]");
  var archTitle = IG.$("#archTitle");
  var archFiles = IG.$("#archFiles");
  var archBody = IG.$("#archBody");
  var archFacts = IG.$("#archFacts");
  var archMetricValue = IG.$("#archMetricValue");
  var archMetricLabel = IG.$("#archMetricLabel");
  var archPlay = IG.$("#archPlay");
  var archBoard = IG.$(".arch-board");
  var playSeq = 0;
  var playTimer = 0;
  var playing = false;

  function selectArch(key) {
    var data = ARCH[key];
    if (!data) return;
    nodes.forEach(function (node) {
      var on = node.getAttribute("data-arch") === key;
      node.classList.toggle("is-active", on);
      node.classList.toggle("is-dim", !on);
      node.setAttribute("aria-pressed", on ? "true" : "false");
    });
    archTitle.textContent = data.title;
    archFiles.innerHTML = "";
    data.files.forEach(function (file) {
      var chip = document.createElement("span");
      chip.className = "file-chip";
      chip.textContent = file;
      archFiles.appendChild(chip);
    });
    archBody.textContent = data.body;
    archFacts.innerHTML = "";
    data.facts.forEach(function (fact) {
      var li = document.createElement("li");
      li.textContent = fact;
      archFacts.appendChild(li);
    });
    archMetricValue.textContent = data.metricValue;
    archMetricLabel.textContent = data.metricLabel;
  }

  function stopPlay() {
    playSeq++;
    if (playTimer) {
      window.clearTimeout(playTimer);
      playTimer = 0;
    }
    var token = IG.$("#packetToken");
    if (token) {
      token.remove();
    }
    nodes.forEach(function (node) {
      node.classList.remove("is-pulsing");
    });
    playing = false;
    if (archPlay) {
      archPlay.disabled = false;
    }
  }

  function playPacket() {
    if (!archBoard || !nodes.length) {
      return;
    }
    stopPlay();
    var run = ++playSeq;
    playing = true;
    if (archPlay) {
      archPlay.disabled = true;
    }
    var token = document.createElement("span");
    token.className = "packet-token";
    token.id = "packetToken";
    token.setAttribute("aria-hidden", "true");
    archBoard.appendChild(token);
    var steps = ["client", "socket", "state", "sender"];
    var index = 0;

    function place(key, immediate) {
      var node = archBoard.querySelector('.arch-node[data-arch="' + key + '"]');
      if (!node) {
        return;
      }
      var br = archBoard.getBoundingClientRect();
      var nr = node.getBoundingClientRect();
      var x = nr.left - br.left + nr.width / 2 - 7;
      var y = nr.top - br.top + nr.height / 2 - 7;
      if (immediate) {
        token.style.transition = "none";
        token.style.left = x + "px";
        token.style.top = y + "px";
        token.style.opacity = "1";
        void token.offsetWidth;
        token.style.transition = "";
      } else {
        token.style.left = x + "px";
        token.style.top = y + "px";
      }
      selectArch(key);
      node.classList.remove("is-pulsing");
      void node.offsetWidth;
      node.classList.add("is-pulsing");
      window.setTimeout(function () {
        node.classList.remove("is-pulsing");
      }, 460);
    }

    function advance() {
      if (run !== playSeq) {
        return;
      }
      if (index >= steps.length) {
        token.style.opacity = "0";
        playTimer = window.setTimeout(function () {
          if (run === playSeq) {
            var leftover = IG.$("#packetToken");
            if (leftover) {
              leftover.remove();
            }
            playing = false;
            if (archPlay) {
              archPlay.disabled = false;
            }
          }
        }, 360);
        return;
      }
      place(steps[index], index === 0);
      var delay = index === 0 ? 420 : 520;
      index++;
      playTimer = window.setTimeout(advance, delay);
    }

    advance();
  }

  nodes.forEach(function (node) {
    node.addEventListener("click", function () {
      if (playing) {
        stopPlay();
      }
      selectArch(node.getAttribute("data-arch"));
    });
  });
  if (archPlay) {
    archPlay.addEventListener("click", playPacket);
  }
  if (nodes.length) {
    selectArch("socket");
  }

  if (archBoard && "IntersectionObserver" in window && !IG.reducedMotion()) {
    var archSeen = false;
    var archObserver = new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting && !archSeen) {
        archSeen = true;
        archObserver.disconnect();
        window.setTimeout(function () {
          if (!playing) {
            playPacket();
          }
        }, 650);
      }
    }, { threshold: 0.35 });
    archObserver.observe(archBoard);
  }

  var varintInput = IG.$("#varintInput");
  var varintRange = IG.$("#varintRange");
  var varintQuick = IG.$("#varintQuick");
  var varintBytes = IG.$("#varintBytes");
  var varintMeta = IG.$("#varintMeta");
  var RANGE_MAX = 2097151;
  var INT_MAX = 2147483647;

  function encodeVarInt(value) {
    var v = Math.max(0, Math.min(INT_MAX, Math.floor(value)));
    var bytes = [];
    do {
      var b = v % 128;
      v = Math.floor(v / 128);
      if (v > 0) {
        b += 128;
      }
      bytes.push(b);
    } while (v > 0);
    return bytes;
  }

  function paintVarint(value) {
    var v = Math.max(0, Math.min(INT_MAX, Math.floor(value)));
    var bytes = encodeVarInt(v);
    var frag = document.createDocumentFragment();
    bytes.forEach(function (byte, index) {
      var chip = document.createElement("div");
      chip.className = "byte-chip";
      chip.style.animationDelay = index * 35 + "ms";
      var hex = document.createElement("b");
      hex.textContent = "0x" + byte.toString(16).toUpperCase().padStart(2, "0");
      var bin = document.createElement("small");
      bin.textContent = byte.toString(2).padStart(8, "0");
      chip.appendChild(hex);
      chip.appendChild(bin);
      frag.appendChild(chip);
    });
    varintBytes.innerHTML = "";
    varintBytes.appendChild(frag);
    var len = bytes.length;
    var saved = 4 - len;
    var tail;
    if (saved > 0) {
      tail = ", so this saves " + saved + " byte" + (saved === 1 ? "" : "s") + ".";
    } else if (saved === 0) {
      tail = ". Same size here.";
    } else {
      tail = ", so this one is " + -saved + " byte" + (saved === -1 ? "" : "s") + " larger because it uses the full 32-bit range.";
    }
    varintMeta.innerHTML =
      "<strong>" + len + " byte" + (len === 1 ? "" : "s") + "</strong> in VarInt form. " +
      "A fixed 32-bit integer would always take 4 bytes" + tail;
    IG.$$("#varintQuick button").forEach(function (btn) {
      btn.classList.toggle("is-active", Number(btn.getAttribute("data-v")) === v);
    });
  }

  function setVarintFromControl(value) {
    var v = Math.max(0, Math.min(INT_MAX, Math.floor(Number(value) || 0)));
    varintInput.value = String(v);
    varintRange.value = String(Math.min(v, RANGE_MAX));
    paintVarint(v);
  }

  if (varintInput && varintRange && varintQuick) {
    varintInput.addEventListener("input", function () {
      var raw = varintInput.value.trim();
      if (raw === "" || raw === "-") {
        return;
      }
      var v = Math.max(0, Math.min(INT_MAX, Math.floor(Number(raw) || 0)));
      if (String(v) !== raw) {
        varintInput.value = String(v);
      }
      varintRange.value = String(Math.min(v, RANGE_MAX));
      paintVarint(v);
    });
    varintInput.addEventListener("blur", function () {
      setVarintFromControl(varintInput.value);
    });
    varintRange.addEventListener("input", function () {
      setVarintFromControl(varintRange.value);
    });
    varintQuick.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-v]");
      if (!btn) return;
      setVarintFromControl(btn.getAttribute("data-v"));
    });
    paintVarint(25565);
  }

  var RAM = {
    "musl-idle": {
      value: 1.1,
      unit: "MB RSS",
      label: "musl static / idle",
      isPss: false,
      rss: null,
      note: "The server sitting idle with nobody connected. About 1.1 MB of RAM, which is why the project can quote around 7 MB for a running server."
    },
    "musl-drain": {
      value: 4.2,
      unit: "MB RSS",
      label: "musl static / full chunk drain",
      isPss: false,
      rss: null,
      note: "With chunks streaming, RAM use is about 4.2 MB. That leaves plenty of room under the 10 MB budget."
    },
    "glibc-drain": {
      value: 5.9,
      unit: "MB PSS",
      label: "glibc shared / full chunk drain",
      isPss: true,
      rss: 13,
      note: "PSS is about 5.9 MB because shared libraries are split across processes. A single process's RSS is closer to 13 MB. That is why the static musl build is recommended."
    }
  };
  var RAM_MAX = 14;
  var ramTabs = IG.$("#ramScenarios");
  var ramValue = IG.$("#ramValue");
  var ramUnit = IG.$("#ramUnit");
  var ramLabel = IG.$("#ramLabel");
  var ramBar = IG.$("#ramBar");
  var ramBarLabel = IG.$("#ramBarLabel");
  var ramGhost = IG.$("#ramGhost");
  var ramGhostLabel = IG.$("#ramGhostLabel");
  var ramNote = IG.$("#ramNote");

  function selectRam(key) {
    var s = RAM[key];
    if (!s) return;
    var pct = IG.clamp((s.value / RAM_MAX) * 100, 0, 100);
    ramValue.textContent = s.value.toFixed(1);
    ramUnit.textContent = s.unit;
    ramLabel.textContent = s.label;
    ramBar.style.width = pct.toFixed(2) + "%";
    ramBar.classList.toggle("is-pss", !!s.isPss);
    ramBarLabel.textContent = s.value.toFixed(1) + " MB";
    if (s.rss) {
      ramGhost.hidden = false;
      ramGhost.style.width = IG.clamp((s.rss / RAM_MAX) * 100, 0, 100).toFixed(2) + "%";
      ramGhostLabel.textContent = "≈" + s.rss + " MB RSS incl. shared libs";
    } else {
      ramGhost.hidden = true;
    }
    ramNote.textContent = s.note;
    IG.$$("#ramScenarios button").forEach(function (btn) {
      var on = btn.getAttribute("data-ram") === key;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  if (ramTabs) {
    ramTabs.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-ram]");
      if (!btn) return;
      selectRam(btn.getAttribute("data-ram"));
    });
    selectRam("musl-drain");
  }
})();
