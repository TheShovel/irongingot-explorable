(function () {
  "use strict";
  var IG = window.IG;

  function buildRamGrid() {
    var grid = IG.$("#ramGrid");
    if (!grid) {
      return;
    }
    var frag = document.createDocumentFragment();
    for (var i = 0; i < 400; i++) {
      var tile = document.createElement("span");
      tile.className = "ram-tile" + (i === 0 ? " ram-tile--lit" : "");
      var delay = ((i % 25) + Math.floor(i / 25)) * 11;
      tile.style.setProperty("--d", Math.min(delay, 460) + "ms");
      frag.appendChild(tile);
    }
    grid.appendChild(frag);
  }

  function setupRamCompare() {
    var box = IG.$("#ramCompare");
    var grid = IG.$("#ramGrid");
    if (!box || !grid) {
      return;
    }
    var copy = IG.$("#ramCopy");
    var footnote = IG.$("#ramFootnote");
    var leftLabel = IG.$("#ramStatLeftLabel");
    var left = IG.$("#ramStatLeft");
    var leftNote = IG.$("#ramStatLeftNote");
    var rightLabel = IG.$("#ramStatRightLabel");
    var right = IG.$("#ramStatRight");
    var rightNote = IG.$("#ramStatRightNote");
    var buttons = IG.$$("#ramCompare button");
    var modes = {
      vanilla: {
        copy: "Each tile is <strong>10 MB</strong>, so the whole grid is <strong>4 GB</strong>. A Minecraft server is often given 2 to 4 GB of heap, and it can fill most of that once chunks and players load.",
        leftLabel: "typical heap",
        left: "2 to 4 <small>GB</small>",
        leftNote: "raised as players and chunks load",
        rightLabel: "chunks in view",
        right: "441",
        rightNote: "view distance 10, one player",
        footnote: "Usual heap range for a vanilla Java server. The 441 chunks are a 21×21 square around one player before any other memory is counted.",
        aria: "A grid of 400 tiles representing 4 GB. All 400 tiles are lit for Minecraft's 4 GB heap."
      },
      iron: {
        copy: "The same grid, all <strong>4 GB</strong> of it. Iron Ingot runs in about <strong>7 MB</strong>, so its whole memory use fits inside the one lit tile, with room under the 10 MB budget.",
        leftLabel: "idle",
        left: "1.1 <small>MB</small>",
        leftNote: "RSS, musl build",
        rightLabel: "streaming chunks",
        right: "4.2 <small>MB</small>",
        rightNote: "RSS, musl build",
        footnote: "Numbers from the project's notes. The roughly 7 MB figure is the whole server's memory use with a static musl build, which fits inside one 10 MB tile.",
        aria: "A grid of 400 tiles representing 4 GB. One lit tile represents Iron Ingot's roughly 7 MB, which fits inside the 10 MB tile."
      }
    };
    function apply(name) {
      var mode = modes[name] || modes.vanilla;
      grid.classList.toggle("is-all", name !== "iron");
      grid.classList.add("is-animated");
      grid.setAttribute("aria-label", mode.aria);
      copy.innerHTML = mode.copy;
      if (footnote) footnote.textContent = mode.footnote;
      leftLabel.textContent = mode.leftLabel;
      left.innerHTML = mode.left;
      if (leftNote) leftNote.textContent = mode.leftNote;
      rightLabel.textContent = mode.rightLabel;
      right.innerHTML = mode.right;
      if (rightNote) rightNote.textContent = mode.rightNote;
    }
    box.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-mode]");
      if (!btn) {
        return;
      }
      IG.activate(buttons, btn);
      apply(btn.getAttribute("data-mode"));
    });
  }

  function setupScrollProgress() {
    var fill = IG.$("#scrollProgressFill");
    if (!fill) {
      return;
    }
    var ticking = false;
    function update() {
      ticking = false;
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var ratio = max > 0 ? IG.clamp(window.scrollY / max, 0, 1) : 0;
      fill.style.width = (ratio * 100).toFixed(2) + "%";
    }
    function onScroll() {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    update();
  }

  function setupReveals() {
    var items = IG.$$(".reveal");
    var reduce = IG.reducedMotion();
    if (!("IntersectionObserver" in window) || reduce) {
      items.forEach(function (el) {
        el.classList.add("is-visible");
      });
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -6% 0px" });
    items.forEach(function (el) {
      observer.observe(el);
    });
  }

  function setupBench() {
    var card = IG.$("#benchCard");
    if (!card) {
      return;
    }
    if (!("IntersectionObserver" in window) || IG.reducedMotion()) {
      card.classList.add("is-revealed");
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          card.classList.add("is-revealed");
          observer.disconnect();
        }
      });
    }, { threshold: 0.35 });
    observer.observe(card);
  }

  function setupDepGraph() {
    var graph = IG.$("#depGraph");
    var svg = IG.$("#depLines");
    var grid = IG.$("#depGrid");
    if (!graph || !svg || !grid) {
      return;
    }
    var edges = [
      { from: 2, to: 6 },
      { from: 6, to: 1 },
      { from: 1, to: 3 },
      { from: 1, to: 4 },
      { from: 10, to: 7 },
      { from: 7, to: 4 },
      { from: 7, to: 8 },
      { from: 8, to: 9, bend: 55 },
      { from: 5, to: 4 },
      { from: 5, to: 9 }
    ];
    var ns = "http://www.w3.org/2000/svg";
    var desktop = window.matchMedia("(min-width: 901px)");
    svg.innerHTML = '<defs><marker id="depArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10 z" fill="#b6e3a0"></path></marker></defs>';
    var group = document.createElementNS(ns, "g");
    svg.appendChild(group);

    function rectFor(step) {
      var el = grid.querySelector('.dep-node[data-step="' + step + '"]');
      if (!el) {
        return null;
      }
      var g = graph.getBoundingClientRect();
      var r = el.getBoundingClientRect();
      return {
        w: r.width,
        h: r.height,
        cx: r.left - g.left + r.width / 2,
        cy: r.top - g.top + r.height / 2
      };
    }

    function edgePoint(rect, toward) {
      var dx = toward.x - rect.cx;
      var dy = toward.y - rect.cy;
      var hw = rect.w / 2 + 4;
      var hh = rect.h / 2 + 4;
      var tx = dx ? hw / Math.abs(dx) : Infinity;
      var ty = dy ? hh / Math.abs(dy) : Infinity;
      var s = Math.min(tx, ty);
      if (!isFinite(s)) {
        s = 0;
      }
      return { x: rect.cx + dx * s, y: rect.cy + dy * s };
    }

    var focusStep = null;

    function applyFocus() {
      var paths = group.querySelectorAll(".dep-edge");
      var nodes = grid.querySelectorAll(".dep-node");
      graph.classList.toggle("is-hovering", focusStep != null);
      Array.prototype.forEach.call(paths, function (p) {
        var on = focusStep != null && (p.getAttribute("data-from") === String(focusStep) || p.getAttribute("data-to") === String(focusStep));
        p.classList.toggle("is-on", on);
      });
      Array.prototype.forEach.call(nodes, function (n) {
        n.classList.toggle("is-focus", focusStep != null && n.getAttribute("data-step") === String(focusStep));
      });
    }

    function draw() {
      while (group.firstChild) {
        group.removeChild(group.firstChild);
      }
      if (!desktop.matches) {
        return;
      }
      edges.forEach(function (e) {
        var a = rectFor(e.from);
        var b = rectFor(e.to);
        if (!a || !b) {
          return;
        }
        var mx = (a.cx + b.cx) / 2;
        var my = (a.cy + b.cy) / 2;
        var dx = b.cx - a.cx;
        var dy = b.cy - a.cy;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        var bend = e.bend || 0;
        var ctrl = { x: mx + (-dy / len) * bend, y: my + (dx / len) * bend };
        var start = edgePoint(a, ctrl);
        var end = edgePoint(b, ctrl);
        var path = document.createElementNS(ns, "path");
        path.setAttribute("d", "M" + start.x.toFixed(1) + " " + start.y.toFixed(1) + " Q " + ctrl.x.toFixed(1) + " " + ctrl.y.toFixed(1) + " " + end.x.toFixed(1) + " " + end.y.toFixed(1));
        path.setAttribute("class", "dep-edge");
        path.setAttribute("marker-end", "url(#depArrow)");
        path.setAttribute("data-from", e.from);
        path.setAttribute("data-to", e.to);
        group.appendChild(path);
      });
      applyFocus();
    }

    IG.$$(".dep-node", grid).forEach(function (node) {
      var step = node.getAttribute("data-step");
      function enter() {
        focusStep = step;
        applyFocus();
      }
      function leave() {
        if (focusStep === step) {
          focusStep = null;
          applyFocus();
        }
      }
      node.addEventListener("mouseenter", enter);
      node.addEventListener("mouseleave", leave);
      node.addEventListener("focusin", enter);
      node.addEventListener("focusout", leave);
    });

    draw();
    window.addEventListener("resize", draw);
    if ("ResizeObserver" in window) {
      new ResizeObserver(draw).observe(grid);
    }
    if (desktop.addEventListener) {
      desktop.addEventListener("change", draw);
    } else if (desktop.addListener) {
      desktop.addListener(draw);
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(draw);
    }
  }

  buildRamGrid();
  setupRamCompare();
  setupScrollProgress();
  setupReveals();
  setupBench();
  setupDepGraph();
})();
