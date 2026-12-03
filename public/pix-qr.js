// Minimal pure-JS ISO/IEC 18004 QR Code (Byte mode, ECC-L, Versions 1-10) SVG renderer for Pix BR Codes.
(() => {
  "use strict";

  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  }
  const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const rem = new Uint8Array(ecLen);
    for (const byte of data) {
      const factor = byte ^ rem[0];
      rem.copyWithin(0, 1);
      rem[ecLen - 1] = 0;
      for (let j = 0; j < ecLen; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return rem;
  }

  // [version, size, totalDataCodewords, ecCodewordsPerBlock, group1Blocks, group1Data, group2Blocks, group2Data, alignPositions]
  const VERSIONS_L = [
    [1, 21, 19, 7, 1, 19, 0, 0, []],
    [2, 25, 34, 10, 1, 34, 0, 0, [6, 18]],
    [3, 29, 55, 15, 1, 55, 0, 0, [6, 22]],
    [4, 33, 80, 20, 1, 80, 0, 0, [6, 26]],
    [5, 37, 108, 26, 1, 108, 0, 0, [6, 30]],
    [6, 41, 136, 18, 2, 68, 0, 0, [6, 34]],
    [7, 45, 156, 20, 2, 78, 0, 0, [6, 22, 38]],
    [8, 49, 194, 24, 2, 97, 0, 0, [6, 24, 42]],
    [9, 53, 232, 30, 2, 116, 0, 0, [6, 26, 46]],
    [10, 57, 274, 18, 2, 68, 2, 69, [6, 28, 50]]
  ];

  function encodeQrMatrix(text) {
    const bytes = new TextEncoder().encode(String(text || ""));
    let spec = null;
    for (const v of VERSIONS_L) {
      const countBits = v[0] <= 9 ? 8 : 16;
      const totalBits = 4 + countBits + bytes.length * 8;
      if (Math.ceil(totalBits / 8) <= v[2]) {
        spec = v;
        break;
      }
    }
    if (!spec) throw new Error("QR payload too long.");

    const [version, size, dataCap, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, align] = spec;
    const countBits = version <= 9 ? 8 : 16;
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    pushBits(0b0100, 4); // Byte mode
    pushBits(bytes.length, countBits);
    for (const b of bytes) pushBits(b, 8);

    const capBits = dataCap * 8;
    const term = Math.min(4, capBits - bits.length);
    pushBits(0, term);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataBytes = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dataBytes.push(b);
    }
    let padToggle = true;
    while (dataBytes.length < dataCap) {
      dataBytes.push(padToggle ? 0xec : 0x11);
      padToggle = !padToggle;
    }

    // Split into RS blocks
    const blocks = [];
    const ecs = [];
    let offset = 0;
    for (let i = 0; i < g1Blocks; i++) {
      const blk = dataBytes.slice(offset, offset + g1Data);
      offset += g1Data;
      blocks.push(blk);
      ecs.push(rsRemainder(blk, ecPerBlock));
    }
    for (let i = 0; i < g2Blocks; i++) {
      const blk = dataBytes.slice(offset, offset + g2Data);
      offset += g2Data;
      blocks.push(blk);
      ecs.push(rsRemainder(blk, ecPerBlock));
    }

    const codewords = [];
    const maxDataLen = Math.max(g1Data, g2Data);
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of blocks) if (i < blk.length) codewords.push(blk[i]);
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (const ec of ecs) codewords.push(ec[i]);
    }

    // Build module grid: -1 = empty, 0 = light, 1 = dark; isFunc tracks reserved modules
    const grid = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
    const setFunc = (r, c, dark) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      grid[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    };

    const drawFinder = (top, left) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const dark =
            (r >= 0 && r <= 6 && (c === 0 || c === 6)) ||
            (c >= 0 && c <= 6 && (r === 0 || r === 6)) ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4);
          setFunc(top + r, left + c, dark);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    for (const r of align) {
      for (const c of align) {
        if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(r + dr, c + dc, dist !== 1);
          }
        }
      }
    }

    // Dark module & reserve format info areas
    setFunc(size - 8, 8, true);
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        if (!isFunc[8][i]) setFunc(8, i, false);
        if (!isFunc[i][8]) setFunc(i, 8, false);
      }
    }
    for (let i = size - 8; i < size; i++) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }

    // Version info for version >= 7
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
      const vBits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = ((vBits >> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    // Place data bits (mask 0: (r + c) % 2 === 0)
    const cwBits = [];
    for (const cw of codewords) {
      for (let i = 7; i >= 0; i--) cwBits.push((cw >> i) & 1);
    }
    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const r = upward ? size - 1 - step : step;
        for (let d = 0; d < 2; d++) {
          const c = col - d;
          if (!isFunc[r][c]) {
            const bit = bitIdx < cwBits.length ? cwBits[bitIdx++] : 0;
            const masked = (r + c) % 2 === 0 ? bit ^ 1 : bit;
            grid[r][c] = masked;
          }
        }
      }
      upward = !upward;
    }

    // Format info for ECC-L (01) + Mask 0 (000) -> data = 0b01000 = 8 -> BCH + XOR 0x5412 = 0x77c4
    const fmt = 0x77c4;
    for (let i = 0; i <= 5; i++) setFunc(8, i, ((fmt >> (14 - i)) & 1) === 1);
    setFunc(8, 7, ((fmt >> 8) & 1) === 1);
    setFunc(8, 8, ((fmt >> 7) & 1) === 1);
    setFunc(7, 8, ((fmt >> 6) & 1) === 1);
    for (let i = 9; i < 15; i++) setFunc(14 - i, 8, ((fmt >> (14 - i)) & 1) === 1);
    for (let i = 0; i < 8; i++) setFunc(8, size - 1 - i, ((fmt >> i) & 1) === 1);
    for (let i = 8; i < 15; i++) setFunc(size - 15 + i, 8, ((fmt >> i) & 1) === 1);

    return { size, grid };
  }

  function renderPixQrSvg(payload, pixelSize = 200) {
    const { size, grid } = encodeQrMatrix(payload);
    const quiet = 4;
    const total = size + quiet * 2;
    let d = "";
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c] === 1) {
          d += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="QR Code Pix" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#ffffff"/><path d="${d}" fill="#111827"/></svg>`;
  }

  window.BookingPixQr = Object.freeze({ encodeQrMatrix, renderPixQrSvg });
})();
