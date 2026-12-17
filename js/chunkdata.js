(function () {
  "use strict";
  var IG = window.IG;

  var B = {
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
    ROCK: 13,
    COAL: 14,
    IRON: 15,
    COPPER: 16,
    DIAMOND: 17,
    EMERALD: 18,
    PLANKS: 19
  };

  function color(r, g, b) {
    return [r, g, b];
  }

  IG.CHUNK_BLOCKS = B;
  IG.CHUNK_BLOCK_NAMES = [
    "air", "stone", "dirt", "grass", "grass", "grass", "sand", "snow",
    "water", "log", "leaves", "leaves", "gravel", "rock", "coal ore",
    "iron ore", "copper ore", "diamond ore", "emerald ore", "planks"
  ];
  IG.CHUNK_PALETTE = [
    null,
    { top: color(126, 132, 139), side: color(106, 113, 121) },
    { top: color(124, 85, 58), side: color(112, 77, 52) },
    { top: color(101, 178, 86), side: color(116, 92, 64) },
    { top: color(72, 150, 88), side: color(96, 112, 72) },
    { top: color(164, 168, 86), side: color(130, 130, 76) },
    { top: color(224, 206, 150), side: color(205, 186, 132) },
    { top: color(238, 243, 246), side: color(212, 222, 232) },
    { top: color(72, 148, 202), side: color(48, 112, 168), water: true },
    { top: color(162, 128, 86), side: color(104, 76, 50) },
    { top: color(78, 150, 80), side: color(56, 116, 62) },
    { top: color(66, 124, 100), side: color(48, 98, 82) },
    { top: color(138, 132, 124), side: color(114, 110, 104) },
    { top: color(150, 138, 122), side: color(126, 116, 104) },
    { top: color(46, 46, 50), side: color(34, 34, 38) },
    { top: color(216, 196, 168), side: color(180, 156, 130) },
    { top: color(204, 128, 84), side: color(164, 96, 62) },
    { top: color(104, 224, 216), side: color(62, 166, 162) },
    { top: color(138, 220, 126), side: color(88, 168, 90) },
    { top: color(198, 164, 110), side: color(160, 128, 82) }
  ];

  function surfaceBlock(kind) {
    if (kind === "sand") return B.SAND;
    if (kind === "gravel") return B.GRAVEL;
    if (kind === "rock") return B.ROCK;
    if (kind === "snow") return B.SNOW;
    if (kind === "grass_lush") return B.GRASS_LUSH;
    if (kind === "grass_dry") return B.GRASS_DRY;
    return B.GRASS;
  }

  IG.makeChunk = function (chunkX, chunkZ, seed, baseY, height, stage) {
    var sx = 16;
    var sz = 16;
    var sy = height;
    var stageNum = stage == null ? 4 : stage;
    var grid = new Uint8Array(sx * sy * sz);
    var heights = new Int16Array(sx * sz);
    var x, y, z;

    function idx(gx, gy, gz) {
      return gx + sx * (gz + sz * gy);
    }

    function setBlock(gx, gy, gz, block, onlyAir) {
      if (gx < 0 || gx >= sx || gy < 0 || gy >= sy || gz < 0 || gz >= sz) {
        return;
      }
      var i = idx(gx, gy, gz);
      if (onlyAir && grid[i] !== 0) {
        return;
      }
      grid[i] = block;
    }

    for (z = 0; z < sz; z++) {
      for (x = 0; x < sx; x++) {
        var wx = chunkX * 16 + x;
        var wz = chunkZ * 16 + z;
        var h = Math.floor(IG.heightAt(wx, wz, seed));
        heights[z * sx + x] = h;
        var hy = h - baseY;
        var kind = IG.surfaceKind(h, wx, wz, seed);
        var top = surfaceBlock(kind);
        for (y = 0; y < sy; y++) {
          if (y > hy) {
            break;
          }
          var block;
          if (y === hy) {
            block = top;
          } else if (y >= hy - 3) {
            block = B.DIRT;
          } else {
            block = B.STONE;
          }
          grid[idx(x, y, z)] = block;
        }
        if (h < IG.SEA) {
          for (y = Math.max(0, hy + 1); y < sy && baseY + y <= IG.SEA; y++) {
            grid[idx(x, y, z)] = B.WATER;
          }
        }
      }
    }

    if (stageNum >= 2) {
      for (z = 0; z < sz; z++) {
        for (x = 0; x < sx; x++) {
          var wx2 = chunkX * 16 + x;
          var wz2 = chunkZ * 16 + z;
          var h2 = heights[z * sx + x];
          var relH = h2 - baseY;
          var limit = Math.min(sy - 1, relH - 4);
          for (y = 0; y <= limit; y++) {
            var id = grid[idx(x, y, z)];
            if (id === 0 || id === B.WATER) {
              continue;
            }
            var wy = baseY + y;
            var n1 = IG.fbm2(wx2 / 17 + wy * 0.09, wz2 / 17 - wy * 0.07, (seed ^ 0x51ed270b) >>> 0, 3);
            var n2 = IG.fbm2(wx2 / 8 - 20, wz2 / 8 + wy * 0.15, (seed ^ 0x1f0e) >>> 0, 2);
            if (n1 + n2 * 0.42 > 0.18) {
              grid[idx(x, y, z)] = 0;
            }
          }
        }
      }
    }

    if (stageNum >= 3) {
      for (y = 0; y < sy; y++) {
        var wy3 = baseY + y;
        for (z = 0; z < sz; z++) {
          for (x = 0; x < sx; x++) {
            if (grid[idx(x, y, z)] !== B.STONE) {
              continue;
            }
            var wx3 = chunkX * 16 + x;
            var wz3 = chunkZ * 16 + z;
            var h3 = heights[z * sx + x];
            if (wy3 > h3 - 2) {
              continue;
            }
            var hash = IG.hash2(wx3 * 7 + wy3 * 73, wz3 * 13 + wy3 * 37, (seed ^ 0x0f0e) >>> 0);
            var r = hash % 1000;
            var ore = 0;
            if (wy3 < 46 && r < 5) {
              ore = B.EMERALD;
            } else if (wy3 < 44 && r < 13) {
              ore = B.DIAMOND;
            } else if (wy3 < 52 && r < 29) {
              ore = B.COPPER;
            } else if (wy3 < 50 && r < 46) {
              ore = B.IRON;
            } else if (wy3 < 58 && r < 66) {
              ore = B.COAL;
            }
            if (ore) {
              grid[idx(x, y, z)] = ore;
            }
          }
        }
      }
    }

    if (stageNum >= 4) {
      function getHeight(wx, wz) {
        return Math.floor(IG.heightAt(wx, wz, seed));
      }
      function leafLayer(cx, cy, cz, radius, block) {
        for (var dz = -radius; dz <= radius; dz++) {
          for (var dx = -radius; dx <= radius; dx++) {
            if (radius > 1 && Math.abs(dx) === radius && Math.abs(dz) === radius) {
              continue;
            }
            setBlock(cx + dx, cy, cz + dz, block, true);
          }
        }
      }
      var minCellX = Math.floor((chunkX * 16 - 2) / 7) - 1;
      var maxCellX = Math.ceil((chunkX * 16 + 17) / 7) + 1;
      var minCellZ = Math.floor((chunkZ * 16 - 2) / 7) - 1;
      var maxCellZ = Math.ceil((chunkZ * 16 + 17) / 7) + 1;
      for (var cz = minCellZ; cz <= maxCellZ; cz++) {
        for (var cx = minCellX; cx <= maxCellX; cx++) {
          var tree = IG.treeForCell(cx, cz, seed, getHeight);
          if (!tree) {
            continue;
          }
          var gx = tree.wx - chunkX * 16;
          var gz = tree.wz - chunkZ * 16;
          var th = tree.h - baseY;
          if (th < 0 || th >= sy) {
            continue;
          }
          var ty;
          if (tree.kind === 2) {
            for (ty = th + 1; ty <= th + 6; ty++) {
              setBlock(gx, ty, gz, B.LOG, false);
            }
            leafLayer(gx, th + 3, gz, 2, B.PINE);
            leafLayer(gx, th + 4, gz, 2, B.PINE);
            leafLayer(gx, th + 5, gz, 1, B.PINE);
            leafLayer(gx, th + 6, gz, 1, B.PINE);
            leafLayer(gx, th + 7, gz, 0, B.PINE);
          } else {
            for (ty = th + 1; ty <= th + 4; ty++) {
              setBlock(gx, ty, gz, B.LOG, false);
            }
            leafLayer(gx, th + 3, gz, 1, B.LEAVES);
            leafLayer(gx, th + 4, gz, 2, B.LEAVES);
            leafLayer(gx, th + 5, gz, 2, B.LEAVES);
            leafLayer(gx, th + 6, gz, 1, B.LEAVES);
          }
        }
      }
    }

    var avg = 0;
    for (var i = 0; i < heights.length; i++) {
      avg += heights[i];
    }
    avg /= heights.length;

    return {
      grid: grid,
      dims: { sx: sx, sy: sy, sz: sz },
      baseY: baseY,
      heights: heights,
      avgHeight: avg,
      chunkX: chunkX,
      chunkZ: chunkZ
    };
  };

  IG.chunkIndex = function (x, y, z) {
    return x + 16 * (z + 16 * y);
  };
})();
