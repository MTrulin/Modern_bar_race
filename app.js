(function () {
  'use strict';

  // Live Google Sheets configuration (closed history 1S2023-1S2026 embedded in data/closed_base.js; 2S2026 fetched live)
  const LIVE_CONFIG = {
    semester: '2S2026',
    timeoutMs: 12000,
    sources: [
      {
        name: 'Ranking Oficial (Inside)',
        sheetId: '11vANKkBC7tO5BAq236-FlcWzIB7SusQmKJsqLTdSqbs',
        sheetName: 'DADOS_TORNEIO',
        query: "select A,B,C,D,E,F,G,H,L,M,N,P,R where A = 'MODERN' and E is not null"
      },
      {
        name: 'Inside Ranking 2S2026',
        sheetId: '1BjaihYOGkMi5TJyt8fOigRs7er7e0XbHoNbsaU48yy4',
        sheetName: 'DADOS_TORNEIO',
        query: "select A,B,C,D,E,F,G,H,L,M,N,P,R where E is not null"
      }
    ]
  };

  const NAME_ALIASES = window.NAME_ALIASES || {};
  const CLOSED_BASE = window.CLOSED_BASE;
  const FALLBACK_2S2026 = window.FALLBACK_2S2026 || [];
  const WINRATE_MIN_PCT = 0.25;
  const TOP_N = 15;

  const METRIC_TO_PARAM = { pts: 'pontos', wr: 'winrate', t: 'presencas' };
  const PARAM_TO_METRIC = {
    pontos: 'pts', pts: 'pts',
    winrate: 'wr', wr: 'wr',
    presencas: 't', t: 't', torneios: 't'
  };

  // Curated 20-color matte editorial palette (same tone/contrast family as #46b9ac / #d36566 / #dba74e)
  const PALETTE = [
    '#46b9ac', '#d36566', '#dba74e', '#6da7d6', '#a48bd1',
    '#79bf7e', '#df895b', '#5bb8cf', '#cc7da5', '#a9be5f',
    '#e0a26c', '#7da2db', '#5bc29d', '#d17878', '#b894d6',
    '#85bfa4', '#d4a65a', '#6eb4c2', '#c98878', '#90a9cc'
  ];
  const MONO_FONT = "'JetBrains Mono', Consolas, 'Liberation Mono', monospace";

  function hashName(name) {
    let h = 2166136261;
    for (let i = 0; i < name.length; i++) {
      h ^= name.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function normName(s) {
    if (!s) return '';
    return String(s)
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s.]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const CLOSED_BY_NORM = new Map();
  for (let i = 0; i < CLOSED_BASE.players.length; i++) {
    CLOSED_BY_NORM.set(normName(CLOSED_BASE.players[i].name), CLOSED_BASE.players[i].name);
  }

  function canonicalName(rawName) {
    const trimmed = String(rawName || '').trim().replace(/\s+/g, ' ');
    if (!trimmed) return '';
    const nn = normName(trimmed);
    if (NAME_ALIASES[nn]) return NAME_ALIASES[nn];
    if (CLOSED_BY_NORM.has(nn)) return CLOSED_BY_NORM.get(nn);
    return trimmed;
  }

  function round1(x) {
    return Math.round(x * 10) / 10;
  }

  function fmtNum(n, dec = 1) {
    return Number(n).toFixed(dec).replace('.', ',');
  }

  function fmtInt(n) {
    return Math.round(n).toLocaleString('pt-BR');
  }

  function dateStrToSortKey(ddmmyy) {
    const m = /^(\d{2})\/(\d{2})\/(\d{2})$/.exec(String(ddmmyy || '').trim());
    if (!m) return 0;
    return (2000 + parseInt(m[3], 10)) * 10000 + parseInt(m[2], 10) * 100 + parseInt(m[1], 10);
  }

  function parseGvizDate(cellP, cellC) {
    const pad2 = n => String(n).padStart(2, '0');
    if (cellP && typeof cellP.v === 'string') {
      const m = /^Date\((\d{4}),\s*(\d{1,2}),\s*(\d{1,2})\)/.exec(cellP.v);
      if (m) {
        const y = parseInt(m[1], 10);
        const mo = parseInt(m[2], 10) + 1;
        const d = parseInt(m[3], 10);
        if (y >= 2020 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
          return {
            sortKey: y * 10000 + mo * 100 + d,
            ddmmyy: pad2(d) + '/' + pad2(mo) + '/' + String(y).slice(-2)
          };
        }
      }
    }
    if (cellC && cellC.v !== null && cellC.v !== undefined) {
      let s = String(cellC.v).replace(/\D/g, '');
      if (s.length === 7) s = '0' + s;
      if (s.length === 8) {
        const d = parseInt(s.slice(0, 2), 10);
        const mo = parseInt(s.slice(2, 4), 10);
        const y = parseInt(s.slice(4, 8), 10);
        if (y >= 2020 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
          return {
            sortKey: y * 10000 + mo * 100 + d,
            ddmmyy: pad2(d) + '/' + pad2(mo) + '/' + String(y).slice(-2)
          };
        }
      }
    }
    if (cellP && typeof cellP.f === 'string') {
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(cellP.f.trim());
      if (m) {
        const d = parseInt(m[1], 10);
        const mo = parseInt(m[2], 10);
        let y = parseInt(m[3], 10);
        if (y < 100) y += 2000;
        if (y >= 2020 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
          return {
            sortKey: y * 10000 + mo * 100 + d,
            ddmmyy: pad2(d) + '/' + pad2(mo) + '/' + String(y).slice(-2)
          };
        }
      }
    }
    return null;
  }

  function parseGvizTable(resp) {
    if (!resp || resp.status !== 'ok' || !resp.table || !Array.isArray(resp.table.rows)) {
      throw new Error('Resposta inválida do Google Sheets');
    }
    const rows = [];
    for (const r of resp.table.rows) {
      const c = r && r.c;
      if (!c || c.length < 5) continue;
      const fmt = c[0] && c[0].v != null ? String(c[0].v).trim().toUpperCase() : '';
      if (fmt && fmt !== 'MODERN') continue;
      const rawPlayer = c[4] && c[4].v != null ? String(c[4].v).trim() : '';
      if (!rawPlayer || rawPlayer === '-') continue;
      const dt = parseGvizDate(c[11], c[2]);
      if (!dt) continue;

      let w = (c[8] && typeof c[8].v === 'number') ? Math.round(c[8].v) : null;
      let l = (c[9] && typeof c[9].v === 'number') ? Math.round(c[9].v) : null;
      let d = (c[10] && typeof c[10].v === 'number') ? Math.round(c[10].v) : null;
      if (w === null || l === null || d === null) {
        const vde = c[7] && c[7].v != null ? String(c[7].v).trim() : '';
        const vm = /^(\d+)\s*\/\s*(\d+)\s*\/\s*(\d+)$/.exec(vde);
        if (vm) {
          w = parseInt(vm[1], 10);
          l = parseInt(vm[2], 10);
          d = parseInt(vm[3], 10);
        } else {
          w = w || 0; l = l || 0; d = d || 0;
        }
      }
      let pts = (c[12] && typeof c[12].v === 'number') ? Math.round(c[12].v) : null;
      if (pts === null) {
        const gPts = (c[6] && typeof c[6].v === 'number') ? Math.round(c[6].v) : 0;
        pts = 1 + gPts;
      }
      rows.push([dt.ddmmyy, rawPlayer, pts, w, l, d, dt.sortKey]);
    }
    if (rows.length === 0) throw new Error('Nenhum registro Modern encontrado na planilha');
    return rows;
  }

  // Timeline builder supporting all 3 metrics: 'pts' (Pontos), 'wr' (Winrate w/ fixed 25% final cutoff), 't' (Presenças)
  function buildTimeline(weeksSubset, playersList, metric = 'pts') {
    const nW = weeksSubset.length;
    const nP = playersList.length;

    // Pre-pass: final participation count in this period (fixed eligibility for Winrate race)
    const finalT = new Int32Array(nP);
    for (let w = 0; w < nW; w++) {
      const entries = weeksSubset[w][2];
      for (let i = 0; i < entries.length; i++) {
        finalT[entries[i][0]] += 1;
      }
    }
    const minTournaments = Math.max(1, Math.ceil(WINRATE_MIN_PCT * nW));
    const eligibleMask = new Uint8Array(nP);
    let eligibleCount = 0;
    for (let p = 0; p < nP; p++) {
      if (metric !== 'wr' || finalT[p] >= minTournaments) {
        eligibleMask[p] = 1;
        if (finalT[p] >= minTournaments) eligibleCount++;
      }
    }

    const cValues = new Array(nW);
    const cActive = new Array(nW); // 1 if player should be shown on chart at week w
    const cTourn = new Array(nW);
    const wRanks = new Array(nW);
    const wGains = new Array(nW);
    const wTop8Cut = new Float64Array(nW);
    const wMaxVal = new Float64Array(nW);
    const wHasTop8 = new Uint8Array(nW);
    const wMvps = new Array(nW);
    const yrStart = {};

    const runPts = new Int32Array(nP);
    const runW = new Int32Array(nP);
    const runL = new Int32Array(nP);
    const runT = new Int32Array(nP);
    const prevWr = new Float64Array(nP);
    const hadWr = new Uint8Array(nP);

    for (let w = 0; w < nW; w++) {
      const [dateStr, , entries] = weeksSubset[w];
      const yr = dateStr.slice(-2);
      if (yrStart[yr] === undefined) yrStart[yr] = w;

      const gainsMap = new Map();
      const playedThisWeek = new Set();
      let maxPtsGain = 0;
      const ptsMap = new Map();

      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        const pIdx = e[0];
        const gPts = e[1] || 0;
        const gW = e[2] || 0;
        const gL = e[3] || 0;

        runPts[pIdx] += gPts;
        runW[pIdx] += gW;
        runL[pIdx] += gL;
        runT[pIdx] += 1;
        playedThisWeek.add(pIdx);

        const curP = (ptsMap.get(pIdx) || 0) + gPts;
        ptsMap.set(pIdx, curP);
        if (curP > maxPtsGain) maxPtsGain = curP;
      }

      const mvpNames = [];
      for (const [pIdx, g] of ptsMap.entries()) {
        if (g === maxPtsGain && maxPtsGain > 0) mvpNames.push(playersList[pIdx].name);
      }
      wMvps[w] = { names: mvpNames, pts: maxPtsGain };

      const valSnap = new Float64Array(nP);
      const actSnap = new Uint8Array(nP);
      const tSnap = new Int32Array(runT);

      const active = [];
      for (let p = 0; p < nP; p++) {
        if (metric === 'pts') {
          valSnap[p] = runPts[p];
          if (runPts[p] > 0) {
            actSnap[p] = 1;
            active.push(p);
          }
          if (playedThisWeek.has(p)) gainsMap.set(p, ptsMap.get(p) || 0);
        } else if (metric === 't') {
          valSnap[p] = runT[p];
          if (runT[p] > 0) {
            actSnap[p] = 1;
            active.push(p);
          }
          if (playedThisWeek.has(p)) gainsMap.set(p, 1);
        } else {
          // Winrate metric: fixed eligibility by finalT >= ceil(25% * nW)
          if (eligibleMask[p] === 1 && (runW[p] + runL[p]) > 0) {
            const curWr = (100 * runW[p]) / (runW[p] + runL[p]);
            valSnap[p] = curWr;
            actSnap[p] = 1;
            active.push(p);
            if (playedThisWeek.has(p)) {
              if (hadWr[p] === 1) {
                gainsMap.set(p, curWr - prevWr[p]);
              }
            }
            prevWr[p] = curWr;
            hadWr[p] = 1;
          }
        }
      }

      wGains[w] = gainsMap;
      cValues[w] = valSnap;
      cActive[w] = actSnap;
      cTourn[w] = tSnap;

      active.sort((a, b) => {
        const diff = valSnap[b] - valSnap[a];
        if (Math.abs(diff) > 1e-9) return diff;
        if (metric === 'wr' && tSnap[b] !== tSnap[a]) return tSnap[b] - tSnap[a];
        return playersList[a].name.localeCompare(playersList[b].name);
      });

      const ranks = new Int16Array(nP);
      ranks.fill(999);
      for (let r = 0; r < active.length; r++) {
        ranks[active[r]] = r + 1;
      }
      wRanks[w] = ranks;

      if (metric === 'wr') {
        wMaxVal[w] = active.length ? Math.min(100, Math.max(50, Math.ceil(valSnap[active[0]] / 10) * 10)) : 100;
      } else {
        wMaxVal[w] = active.length ? Math.max(metric === 't' ? 5 : 10, valSnap[active[0]]) : 10;
      }

      wTop8Cut[w] = active.length >= 8 ? valSnap[active[7]] : (active.length ? valSnap[active[active.length - 1]] : 0);
      if (metric === 'pts' && w > 0 && active.length >= 9) {
        const prevR = wRanks[w - 1];
        let changed = 0;
        for (let p = 0; p < nP; p++) {
          if ((prevR[p] > 8 && ranks[p] <= 8) || (prevR[p] <= 8 && ranks[p] > 8 && prevR[p] < 900)) {
            changed = 1;
            break;
          }
        }
        wHasTop8[w] = changed;
      }
    }

    return {
      metric,
      weeks: weeksSubset,
      numWeeks: nW,
      cumScores: cValues,
      cumActive: cActive,
      cumTourn: cTourn,
      weekRanks: wRanks,
      weekGains: wGains,
      weekTop8Cut: wTop8Cut,
      weekMaxVal: wMaxVal,
      weekHasTop8Change: wHasTop8,
      weekMvps: wMvps,
      yearStartIdx: yrStart,
      minTournaments,
      eligibleCount
    };
  }

  function buildDataset(closedBase, rows2S2026) {
    const players = closedBase.players.map(bp => ({
      name: bp.name,
      pts: bp.pts,
      w: bp.w,
      l: bp.l,
      d: bp.d,
      m: bp.w + bp.l + bp.d,
      t: bp.t,
      wr: 0,
      sd: 0,
      avg: 0,
      top8: 0,
      sems: bp.sems.map(s => s.slice()),
      roll5: bp.roll5.map(r => r.slice()),
      _tail: (bp.tail4 || []).map(x => x.slice()),
      _s26: { pts: 0, w: 0, l: 0, d: 0, t: 0 }
    }));

    const idxByName = new Map();
    const idxByNorm = new Map();
    for (let i = 0; i < players.length; i++) {
      idxByName.set(players[i].name, i);
      idxByNorm.set(normName(players[i].name), i);
    }

    function getOrCreatePlayerIdx(rawName) {
      const cn = canonicalName(rawName);
      if (idxByName.has(cn)) return idxByName.get(cn);
      const nn = normName(cn);
      if (idxByNorm.has(nn)) return idxByNorm.get(nn);
      const newIdx = players.length;
      players.push({
        name: cn,
        pts: 0, w: 0, l: 0, d: 0, m: 0, t: 0,
        wr: 0, sd: 0, avg: 0, top8: 0,
        sems: [],
        roll5: [],
        _tail: [],
        _s26: { pts: 0, w: 0, l: 0, d: 0, t: 0 }
      });
      idxByName.set(cn, newIdx);
      idxByNorm.set(nn, newIdx);
      return newIdx;
    }

    const prepared = rows2S2026.map((r, order) => ({
      ddmmyy: r[0],
      rawName: r[1],
      pts: Number(r[2]) || 0,
      w: Number(r[3]) || 0,
      l: Number(r[4]) || 0,
      d: Number(r[5]) || 0,
      sortKey: r.length >= 7 && r[6] ? r[6] : dateStrToSortKey(r[0]),
      order
    })).sort((a, b) => (a.sortKey - b.sortKey) || (a.order - b.order));

    const dateGroups = [];
    const groupByKey = new Map();
    for (const row of prepared) {
      let grp = groupByKey.get(row.sortKey);
      if (!grp) {
        grp = { ddmmyy: row.ddmmyy, sortKey: row.sortKey, rows: [] };
        groupByKey.set(row.sortKey, grp);
        dateGroups.push(grp);
      }
      grp.rows.push(row);
    }

    const weeks = closedBase.weeks.slice();
    const num2S2026Weeks = dateGroups.length;

    for (const grp of dateGroups) {
      const weekIdx = weeks.length;
      const weekEntries = [];
      for (const row of grp.rows) {
        const pIdx = getOrCreatePlayerIdx(row.rawName);
        const p = players[pIdx];
        weekEntries.push([pIdx, row.pts, row.w, row.l, row.d]);
        p.pts += row.pts;
        p.w += row.w;
        p.l += row.l;
        p.d += row.d;
        p.t += 1;
        p._s26.pts += row.pts;
        p._s26.w += row.w;
        p._s26.l += row.l;
        p._s26.d += row.d;
        p._s26.t += 1;

        p._tail.push([row.w, row.l]);
        if (p._tail.length > 5) p._tail.shift();
        let sw = 0, sl = 0;
        for (let k = 0; k < p._tail.length; k++) {
          sw += p._tail[k][0];
          sl += p._tail[k][1];
        }
        const r5Wr = (sw + sl) > 0 ? round1(100 * sw / (sw + sl)) : 0;
        p.roll5.push([weekIdx, r5Wr]);
      }
      weeks.push([grp.ddmmyy, LIVE_CONFIG.semester, weekEntries]);
    }

    const s26Players = [];
    for (let i = 0; i < players.length; i++) {
      if (players[i]._s26.t > 0) s26Players.push(i);
    }
    s26Players.sort((a, b) => (players[b]._s26.pts - players[a]._s26.pts) || players[a].name.localeCompare(players[b].name));
    const s26RankMap = new Map();
    for (let r = 0; r < s26Players.length; r++) {
      s26RankMap.set(s26Players[r], r + 1);
    }

    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      p.m = p.w + p.l + p.d;
      const wl = p.w + p.l;
      if (wl > 0) {
        const pHat = p.w / wl;
        p.wr = round1(100 * pHat);
        p.sd = round1(100 * Math.sqrt(pHat * (1 - pHat) / wl));
      } else {
        p.wr = 0;
        p.sd = 0;
      }
      p.avg = p.t > 0 ? round1(p.pts / p.t) : 0;

      if (p._s26.t > 0) {
        const s = p._s26;
        const swl = s.w + s.l;
        let sWr = 0, sSd = 0;
        if (swl > 0) {
          const sp = s.w / swl;
          sWr = round1(100 * sp);
          sSd = round1(100 * Math.sqrt(sp * (1 - sp) / swl));
        }
        const sAvg = round1(s.pts / s.t);
        p.sems.push([LIVE_CONFIG.semester, s26RankMap.get(i), s.pts, s.t, num2S2026Weeks, sWr, sSd, sAvg]);
      }
      delete p._tail;
      delete p._s26;
    }

    const fullTl = buildTimeline(weeks, players, 'pts');
    for (let w = 0; w < fullTl.numWeeks; w++) {
      const ranks = fullTl.weekRanks[w];
      for (let i = 0; i < players.length; i++) {
        if (ranks[i] <= 8) players[i].top8 += 1;
      }
    }

    return {
      meta: {
        totalDates: weeks.length,
        firstDate: closedBase.firstDate,
        lastDate: weeks[weeks.length - 1][0],
        totalPlayers: players.length,
        totalEntries: closedBase.entries + prepared.length,
        live2S2026Dates: num2S2026Weeks
      },
      players,
      weeks,
      fullTl
    };
  }

  // Mutable Dataset & Active Timeline State
  let RAW_DATA = buildDataset(CLOSED_BASE, FALLBACK_2S2026);
  let PLAYERS = RAW_DATA.players;
  let ALL_WEEKS = RAW_DATA.weeks;
  let NUM_PLAYERS = PLAYERS.length;
  let FULL_NUM_WEEKS = ALL_WEEKS.length;
  let PLAYER_COLORS = PLAYERS.map(p => PALETTE[hashName(p.name) % PALETTE.length]);
  let FULL_TL = RAW_DATA.fullTl;
  let finalRanks = FULL_TL.weekRanks[FULL_TL.numWeeks - 1];
  let sortedPlayersFinal = PLAYERS.map((p, i) => ({ ...p, idx: i, finalRank: finalRanks[i] }))
    .sort((a, b) => a.finalRank - b.finalRank);

  let ACTIVE_TL = FULL_TL;
  let WEEKS = FULL_TL.weeks;
  let NUM_WEEKS = FULL_TL.numWeeks;
  let cumScores = FULL_TL.cumScores;
  let cumActive = FULL_TL.cumActive;
  let cumTourn = FULL_TL.cumTourn;
  let weekRanks = FULL_TL.weekRanks;
  let weekGains = FULL_TL.weekGains;
  let weekTop8Cut = FULL_TL.weekTop8Cut;
  let weekMaxVal = FULL_TL.weekMaxVal;
  let weekHasTop8Change = FULL_TL.weekHasTop8Change;
  let weekMvps = FULL_TL.weekMvps;
  let yearStartIdx = FULL_TL.yearStartIdx;

  function detectMobileViewport() {
    const narrow = window.innerWidth <= 768;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const portraitTouch = coarse && window.innerHeight > window.innerWidth && window.innerWidth <= 920;
    return narrow || portraitTouch;
  }

  const SPEEDS = [0.5, 1.0, 1.5, 2.0, 3.0];
  let state = {
    period: 'ALL',
    metric: 'pts', // 'pts' | 'wr' | 't'
    progress: NUM_WEEKS - 1,
    playing: false,
    speedIdx: 1,
    mobileMode: detectMobileViewport(),
    userToggledMode: false,
    recording: false,
    selectedPlayerIdx: null,
    modalScope: 'all', // 'all' | 'year' | 'sem'
    modalYearKey: '',
    modalSemKey: '',
    compareAIdx: null,
    compareBIdx: null,
    compareChartMode: 'pts', // 'pts' | 'roll5'
    savedScrollY: 0
  };

  let smoothRank = new Float64Array(NUM_PLAYERS);
  smoothRank.fill(TOP_N + 2);
  let smoothMaxVal = 10;
  let currentSlowMo = 1.0;
  let smoothingInitialized = false;
  let lastBarHitboxes = [];

  // DOM Refs
  const appShell = document.getElementById('appShell');
  const canvas = document.getElementById('raceCanvas');
  const ctx = canvas.getContext('2d');
  const playBtn = document.getElementById('playBtn');
  const iconPlay = document.getElementById('iconPlay');
  const iconPause = document.getElementById('iconPause');
  const scrubberContainer = document.getElementById('scrubberContainer');
  const scrubberProgress = document.getElementById('scrubberProgress');
  const scrubberHandle = document.getElementById('scrubberHandle');
  const scrubberTicks = document.getElementById('scrubberTicks');
  const restartBtn = document.getElementById('restartBtn');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');
  const periodSelect = document.getElementById('periodSelect');
  const metricSwitch = document.getElementById('metricSwitch');
  const compareBtn = document.getElementById('compareBtn');
  const shareBtn = document.getElementById('shareBtn');
  const yearPillsWrap = document.getElementById('yearPills');
  const modeBtn = document.getElementById('modeBtn');
  const speedBtn = document.getElementById('speedBtn');
  const videoBtn = document.getElementById('videoBtn');
  const pngBtn = document.getElementById('pngBtn');
  const stepCounterLabel = document.getElementById('stepCounterLabel');
  const lastDateBadge = document.getElementById('lastDateBadge');
  const syncBtn = document.getElementById('syncBtn');
  const headerMeta = document.getElementById('headerMeta');
  const stageSummary = document.getElementById('stageSummary');
  const searchInput = document.getElementById('playerSearch');
  const searchDropdown = document.getElementById('searchDropdown');
  const toastEl = document.getElementById('toast');

  // Player Detail Modal DOM refs
  const playerModal = document.getElementById('playerModal');
  const modalTitleSwitcher = document.getElementById('modalTitleSwitcher');
  const modalPlayerTrigger = document.getElementById('modalPlayerTrigger');
  const modalPlayerName = document.getElementById('modalPlayerName');
  const modalPlayerSearch = document.getElementById('modalPlayerSearch');
  const modalSearchDropdown = document.getElementById('modalSearchDropdown');
  const modalCompareBtn = document.getElementById('modalCompareBtn');
  const modalShareBtn = document.getElementById('modalShareBtn');
  const modalPngBtn = document.getElementById('modalPngBtn');
  const modalCloseBtn = document.getElementById('modalCloseBtn');
  const modalScopeBar = document.getElementById('modalScopeBar');
  const scopeBtnAll = document.getElementById('scopeBtnAll');
  const scopeGroupYear = document.getElementById('scopeGroupYear');
  const scopeGroupSem = document.getElementById('scopeGroupSem');
  const scopeBtnYear = document.getElementById('scopeBtnYear');
  const scopeBtnSem = document.getElementById('scopeBtnSem');
  const modalYearSelect = document.getElementById('modalYearSelect');
  const modalSemSelect = document.getElementById('modalSemSelect');
  const mCard1Label = document.getElementById('mCard1Label');
  const mPts = document.getElementById('mPts');
  const mRank = document.getElementById('mRank');
  const mCampLabel = document.getElementById('mCampLabel');
  const mRecord = document.getElementById('mRecord');
  const mTop8Weeks = document.getElementById('mTop8Weeks');
  const mCard3Label = document.getElementById('mCard3Label');
  const mWinrate = document.getElementById('mWinrate');
  const mWinrateSub = document.getElementById('mWinrateSub');
  const mCard4Label = document.getElementById('mCard4Label');
  const mTournaments = document.getElementById('mTournaments');
  const mAvgPts = document.getElementById('mAvgPts');
  const mHistoryTitle = document.getElementById('mHistoryTitle');
  const mHistoryHead = document.getElementById('mHistoryHead');
  const mHistoryCount = document.getElementById('mHistoryCount');
  const mHistoryList = document.getElementById('mHistoryList');
  const distCanvas = document.getElementById('distCanvas');

  // Compare Modal DOM refs
  const compareModal = document.getElementById('compareModal');
  const compareShareBtn = document.getElementById('compareShareBtn');
  const compareCloseBtn = document.getElementById('compareCloseBtn');
  const compareSelectA = document.getElementById('compareSelectA');
  const compareSelectB = document.getElementById('compareSelectB');
  const compareSwapBtn = document.getElementById('compareSwapBtn');
  const compareHeaderNames = document.getElementById('compareHeaderNames');
  const compareStatsList = document.getElementById('compareStatsList');
  const compareChartTitle = document.getElementById('compareChartTitle');
  const compareChartTabs = document.getElementById('compareChartTabs');
  const compareCanvas = document.getElementById('compareCanvas');
  const compareSemCount = document.getElementById('compareSemCount');
  const compareSemHeadA = document.getElementById('compareSemHeadA');
  const compareSemHeadB = document.getElementById('compareSemHeadB');
  const compareSemList = document.getElementById('compareSemList');

  // Export Preview / iOS Save Modal DOM refs
  const exportPreviewModal = document.getElementById('exportPreviewModal');
  const exportPreviewTitle = document.getElementById('exportPreviewTitle');
  const exportPreviewHint = document.getElementById('exportPreviewHint');
  const exportPreviewImg = document.getElementById('exportPreviewImg');
  const exportPreviewVideo = document.getElementById('exportPreviewVideo');
  const exportPreviewShareBtn = document.getElementById('exportPreviewShareBtn');
  const exportPreviewDownloadLink = document.getElementById('exportPreviewDownloadLink');
  const exportPreviewCloseBtn = document.getElementById('exportPreviewCloseBtn');

  const isIOS = /iP(ad|hone|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAppleSafari = isIOS || /^((?!chrome|android).)*safari/i.test(navigator.userAgent);

  let exportPreviewObjectUrl = null;
  let exportPreviewFile = null;
  let exportPreviewTitleText = '';

  function dataUrlToBlob(dataUrl) {
    const parts = dataUrl.split(',');
    const mimeMatch = /data:([^;]+);/.exec(parts[0] || '');
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const bstr = atob(parts[1] || '');
    const n = bstr.length;
    const u8 = new Uint8Array(n);
    for (let i = 0; i < n; i++) u8[i] = bstr.charCodeAt(i);
    return new Blob([u8], { type: mime });
  }

  function makeExportFile(blob, filename) {
    try {
      return new File([blob], filename, { type: blob.type || 'application/octet-stream' });
    } catch (_) {
      return null;
    }
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      if (link.parentNode) link.parentNode.removeChild(link);
      URL.revokeObjectURL(url);
    }, 15000);
  }

  function closeExportPreviewModal() {
    exportPreviewModal.classList.remove('open');
    try { exportPreviewVideo.pause(); } catch (_) {}
    exportPreviewVideo.removeAttribute('src');
    exportPreviewVideo.style.display = 'none';
    exportPreviewImg.removeAttribute('src');
    exportPreviewImg.style.display = 'none';
    if (exportPreviewObjectUrl) {
      URL.revokeObjectURL(exportPreviewObjectUrl);
      exportPreviewObjectUrl = null;
    }
    exportPreviewFile = null;
    unlockBodyScrollIfNoModal();
  }

  function openExportPreviewModal({ kind, blob, filename, title, hint }) {
    if (exportPreviewObjectUrl) {
      URL.revokeObjectURL(exportPreviewObjectUrl);
      exportPreviewObjectUrl = null;
    }
    exportPreviewObjectUrl = URL.createObjectURL(blob);
    exportPreviewFile = makeExportFile(blob, filename);
    exportPreviewTitleText = title || filename;

    exportPreviewTitle.textContent = kind === 'video' ? '🎬 Vídeo pronto para salvar' : '📷 Imagem pronta para salvar';
    exportPreviewHint.textContent = hint || '';
    exportPreviewDownloadLink.href = exportPreviewObjectUrl;
    exportPreviewDownloadLink.download = filename;

    const canNativeShare = Boolean(
      exportPreviewFile &&
      typeof navigator.share === 'function' &&
      (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [exportPreviewFile] }))
    );
    exportPreviewShareBtn.style.display = canNativeShare ? 'inline-flex' : 'none';

    if (kind === 'video') {
      exportPreviewImg.style.display = 'none';
      exportPreviewImg.removeAttribute('src');
      exportPreviewVideo.src = exportPreviewObjectUrl;
      exportPreviewVideo.style.display = 'block';
      try { exportPreviewVideo.load(); } catch (_) {}
    } else {
      try { exportPreviewVideo.pause(); } catch (_) {}
      exportPreviewVideo.style.display = 'none';
      exportPreviewVideo.removeAttribute('src');
      exportPreviewImg.src = exportPreviewObjectUrl;
      exportPreviewImg.style.display = 'block';
    }

    lockBodyScroll();
    exportPreviewModal.classList.add('open');
  }

  exportPreviewCloseBtn.addEventListener('click', closeExportPreviewModal);
  exportPreviewModal.addEventListener('click', (e) => {
    if (e.target === exportPreviewModal) closeExportPreviewModal();
  });
  exportPreviewShareBtn.addEventListener('click', () => {
    if (!exportPreviewFile || typeof navigator.share !== 'function') return;
    navigator.share({ files: [exportPreviewFile], title: exportPreviewTitleText })
      .then(() => showToast('✅ Arquivo compartilhado / salvo!'))
      .catch((err) => {
        if (err && err.name === 'AbortError') return;
        showToast('Use o botão Baixar ou pressione e segure na imagem.');
      });
  });

  function saveCanvasAsPng(canvasEl, filename, title, toastMsg) {
    const blob = dataUrlToBlob(canvasEl.toDataURL('image/png'));
    const file = makeExportFile(blob, filename);
    const iosHint = 'No iPhone: toque em "Salvar / Compartilhar" → "Salvar Imagem", ou pressione e segure na imagem abaixo para salvar em Fotos.';

    if (isIOS) {
      const canShareFile = Boolean(
        file &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      );
      if (canShareFile) {
        navigator.share({ files: [file], title })
          .then(() => showToast(toastMsg))
          .catch((err) => {
            if (err && err.name === 'AbortError') return;
            openExportPreviewModal({ kind: 'image', blob, filename, title, hint: iosHint });
          });
        return;
      }
      openExportPreviewModal({ kind: 'image', blob, filename, title, hint: iosHint });
      return;
    }

    triggerBlobDownload(blob, filename);
    showToast(toastMsg);
  }

  function saveRecordedVideoBlob(blob, filename, title) {
    if (isIOS) {
      openExportPreviewModal({
        kind: 'video',
        blob,
        filename,
        title,
        hint: 'Vídeo pronto! No iPhone, toque em "Salvar / Compartilhar" → "Salvar Vídeo" para guardar no app Fotos.'
      });
      showToast('🎬 Vídeo pronto! Toque em Salvar / Compartilhar.');
      return;
    }
    triggerBlobDownload(blob, filename);
    showToast('🎬 Vídeo salvo com sucesso!');
  }

  // Toast helper
  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
  }

  function isSemesterPeriod(periodKey) {
    return /^[12]S\d{4}$/.test(String(periodKey || ''));
  }

  function setPlayButtonVisual(isPlayingNow) {
    if (iconPlay) iconPlay.style.display = isPlayingNow ? 'none' : 'block';
    if (iconPause) iconPause.style.display = isPlayingNow ? 'block' : 'none';
    playBtn.title = isPlayingNow ? 'Pausar' : 'Reproduzir';
  }

  function renderScrubberTicks() {
    scrubberTicks.innerHTML = '';
    const maxIdx = Math.max(1, NUM_WEEKS - 1);
    const maxLabels = window.innerWidth <= 640 ? 5 : 8;
    const labelStep = Math.max(1, Math.ceil(maxIdx / Math.max(1, maxLabels - 1)));
    const tickStep = NUM_WEEKS > 60 ? Math.max(1, Math.round(NUM_WEEKS / 36)) : 1;

    for (let i = 0; i < NUM_WEEKS; i += tickStep) {
      const pct = NUM_WEEKS <= 1 ? 0 : (i / maxIdx) * 100;
      const isMajor = (i === 0) || (i === NUM_WEEKS - 1) || (i % labelStep === 0);
      const tickEl = document.createElement('div');
      tickEl.className = 'scrubber-tick' + (isMajor ? ' major' : '');
      tickEl.style.left = pct + '%';

      const mark = document.createElement('div');
      mark.className = 'scrubber-tick-mark';
      tickEl.appendChild(mark);

      // Avoid crowding last label if previous major tick is very close
      const nearEnd = (i !== NUM_WEEKS - 1) && ((NUM_WEEKS - 1 - i) < labelStep * 0.55);
      if (isMajor && !nearEnd) {
        const lbl = document.createElement('div');
        lbl.className = 'scrubber-tick-label';
        lbl.textContent = WEEKS[i][0];
        tickEl.appendChild(lbl);
      }
      scrubberTicks.appendChild(tickEl);
    }

    // Ensure final date tick is always rendered cleanly at 100%
    if (NUM_WEEKS > 1 && ((NUM_WEEKS - 1) % tickStep !== 0)) {
      const tickEl = document.createElement('div');
      tickEl.className = 'scrubber-tick major';
      tickEl.style.left = '100%';
      const mark = document.createElement('div');
      mark.className = 'scrubber-tick-mark';
      const lbl = document.createElement('div');
      lbl.className = 'scrubber-tick-label';
      lbl.textContent = WEEKS[NUM_WEEKS - 1][0];
      tickEl.appendChild(mark);
      tickEl.appendChild(lbl);
      scrubberTicks.appendChild(tickEl);
    }
  }

  function updateScrubberPosition(progressVal) {
    const pct = NUM_WEEKS <= 1 ? 100 : (Math.max(0, Math.min(NUM_WEEKS - 1, progressVal)) / (NUM_WEEKS - 1)) * 100;
    scrubberProgress.style.width = pct + '%';
    scrubberHandle.style.left = pct + '%';
  }

  // Dynamic Period Select & Year Pills (auto-generated from ALL_WEEKS)
  function getAvailablePeriods() {
    const sems = [];
    const semSet = new Set();
    const years = [];
    const yearSet = new Set();
    for (let i = 0; i < ALL_WEEKS.length; i++) {
      const sem = ALL_WEEKS[i][1];
      if (!semSet.has(sem)) {
        semSet.add(sem);
        sems.push(sem);
      }
      const m = /(\d{4})$/.exec(sem);
      if (m && !yearSet.has(m[1])) {
        yearSet.add(m[1]);
        years.push(m[1]);
      }
    }
    return { years, sems };
  }

  function populatePeriodControls() {
    const { years, sems } = getAvailablePeriods();
    const spanLabel = years.length >= 2 ? `${years[0]}–${years[years.length - 1]}` : (years[0] || '');

    periodSelect.innerHTML = '';
    const optAll = document.createElement('option');
    optAll.value = 'ALL';
    optAll.textContent = `📅 ${spanLabel} (Todos)`;
    periodSelect.appendChild(optAll);

    if (years.length > 0) {
      const grpY = document.createElement('optgroup');
      grpY.label = 'Por Ano';
      for (const y of years) {
        const o = document.createElement('option');
        o.value = y;
        o.textContent = `Ano ${y}`;
        grpY.appendChild(o);
      }
      periodSelect.appendChild(grpY);
    }

    if (sems.length > 0) {
      const grpS = document.createElement('optgroup');
      grpS.label = 'Por Semestre';
      for (const s of sems) {
        const o = document.createElement('option');
        o.value = s;
        o.textContent = s;
        grpS.appendChild(o);
      }
      periodSelect.appendChild(grpS);
    }

    const validValues = new Set(['ALL', ...years, ...sems]);
    if (!validValues.has(state.period)) state.period = 'ALL';
    periodSelect.value = state.period;

    // Dynamic year jump pills
    yearPillsWrap.innerHTML = '';
    for (const y of years) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'year-pill';
      btn.dataset.year = y.slice(-2);
      btn.textContent = y;
      btn.addEventListener('click', () => {
        const yr = btn.dataset.year;
        if (yearStartIdx[yr] !== undefined) {
          stopLoop();
          state.progress = yearStartIdx[yr];
          renderFrame(state.progress);
        }
      });
      yearPillsWrap.appendChild(btn);
    }
  }

  // Shareable URL state management
  function buildShareUrl(overrides = {}) {
    const url = new URL(window.location.href);
    url.search = '';
    const period = overrides.period !== undefined ? overrides.period : state.period;
    const metric = overrides.metric !== undefined ? overrides.metric : state.metric;

    if (period && period !== 'ALL') url.searchParams.set('periodo', period);
    if (metric && metric !== 'pts') url.searchParams.set('metrica', METRIC_TO_PARAM[metric] || 'pontos');
    if (overrides.jogador) url.searchParams.set('jogador', overrides.jogador);
    if (overrides.comparar) url.searchParams.set('comparar', overrides.comparar);
    return url.toString();
  }

  function syncBrowserUrl() {
    try {
      const overrides = {};
      if (playerModal.classList.contains('open') && state.selectedPlayerIdx !== null && PLAYERS[state.selectedPlayerIdx]) {
        overrides.jogador = PLAYERS[state.selectedPlayerIdx].name;
      } else if (compareModal.classList.contains('open') && PLAYERS[state.compareAIdx] && PLAYERS[state.compareBIdx]) {
        overrides.comparar = `${PLAYERS[state.compareAIdx].name},${PLAYERS[state.compareBIdx].name}`;
      }
      const nextUrl = buildShareUrl(overrides);
      window.history.replaceState(null, '', nextUrl);
    } catch (_) { /* ignore on restricted file:// origins */ }
  }

  function copyTextToClipboard(text, toastMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(toastMsg)).catch(() => fallbackCopy(text, toastMsg));
    } else {
      fallbackCopy(text, toastMsg);
    }
  }

  function fallbackCopy(text, toastMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); showToast(toastMsg); } catch (_) { showToast('Não foi possível copiar o link.'); }
    document.body.removeChild(ta);
  }

  function findPlayerByNameQuery(query) {
    if (!query) return -1;
    const target = normName(canonicalName(query));
    if (!target) return -1;
    let idx = PLAYERS.findIndex(p => normName(p.name) === target);
    if (idx >= 0) return idx;
    idx = PLAYERS.findIndex(p => normName(p.name).includes(target));
    return idx;
  }

  function readInitialUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const pParam = params.get('periodo');
    const mParam = params.get('metrica');
    const jParam = params.get('jogador');
    const cParam = params.get('comparar');

    if (mParam) {
      const mKey = PARAM_TO_METRIC[normName(mParam)];
      if (mKey) state.metric = mKey;
    }
    if (pParam) {
      const { years, sems } = getAvailablePeriods();
      const valid = new Set(['ALL', ...years, ...sems]);
      const up = pParam.trim().toUpperCase();
      if (valid.has(up)) state.period = up;
    }
    return { jParam, cParam };
  }

  // Smoothing & Rendering
  function resetSmoothingTo(progressVal) {
    const w0 = Math.max(0, Math.min(NUM_WEEKS - 1, Math.floor(progressVal)));
    const w1 = Math.min(NUM_WEEKS - 1, w0 + 1);
    const frac = progressVal - w0;
    const s0 = cumScores[w0];
    const s1 = cumScores[w1];
    const a0 = cumActive[w0];
    const a1 = cumActive[w1];
    const t0 = cumTourn[w0];
    const t1 = cumTourn[w1];
    const isWr = state.metric === 'wr';
    const active = [];
    let maxV = isWr ? 50 : (state.metric === 't' ? 5 : 10);

    for (let p = 0; p < NUM_PLAYERS; p++) {
      if (a0[p] === 0 && a1[p] === 0) continue;
      let v;
      if (isWr) {
        if (a0[p] === 0) v = s1[p];
        else if (a1[p] === 0) v = s0[p];
        else v = s0[p] + (s1[p] - s0[p]) * frac;
      } else {
        v = s0[p] + (s1[p] - s0[p]) * frac;
      }
      if (!isWr && v <= 0) continue;
      active.push([p, v, Math.max(t0[p], t1[p])]);
      if (v > maxV) maxV = v;
    }

    active.sort((a, b) => {
      const diff = b[1] - a[1];
      if (Math.abs(diff) > 1e-9) return diff;
      if (isWr && b[2] !== a[2]) return b[2] - a[2];
      return PLAYERS[a[0]].name.localeCompare(PLAYERS[b[0]].name);
    });

    smoothRank.fill(TOP_N + 2);
    for (let r = 0; r < active.length; r++) {
      smoothRank[active[r][0]] = Math.min(TOP_N + 2, r + 1);
    }
    smoothMaxVal = isWr ? Math.min(100, Math.max(50, Math.ceil(maxV / 10) * 10)) : maxV;
    currentSlowMo = 1.0;
    smoothingInitialized = true;
  }

  function getLogicalSize() {
    return state.mobileMode ? { w: 720, h: 1280 } : { w: 1280, h: 720 };
  }

  function updateCanvasDimensions() {
    if (state.mobileMode) {
      canvas.width = 1080;
      canvas.height = 1920;
      appShell.classList.add('mobile-mode');
      modeBtn.textContent = '🖥️ Modo Largo';
    } else {
      canvas.width = 1920;
      canvas.height = 1080;
      appShell.classList.remove('mobile-mode');
      modeBtn.textContent = '📱 Modo Celular';
    }
    renderFrame(state.progress);
  }

  function drawRaceOnContext(targetCtx, physW, physH, progressVal, recordHitboxes, dtSec = 0) {
    if (!smoothingInitialized) resetSmoothingTo(progressVal);
    const isMob = physH > physW;
    const W = isMob ? 720 : 1280;
    const H = isMob ? 1280 : 720;
    targetCtx.save();
    targetCtx.scale(physW / W, physH / H);

    const w0 = Math.max(0, Math.min(NUM_WEEKS - 1, Math.floor(progressVal)));
    const w1 = Math.min(NUM_WEEKS - 1, w0 + 1);
    const frac = progressVal - w0;

    const isTransitioning = (w1 > w0) && (frac > 0.001);
    const activeWeekIdx = isTransitioning ? w1 : w0;
    const prevWeekIdx = isTransitioning ? w0 : Math.max(0, w0 - 1);
    const [dateStr, semStr] = WEEKS[frac >= 0.5 ? w1 : w0];

    const isPts = state.metric === 'pts';
    const isWr = state.metric === 'wr';
    const isT = state.metric === 't';
    const showTop8Cut = isPts && isSemesterPeriod(state.period);

    const isMobile = H > W;
    const headerH = isMobile ? 84 : 66;
    const padL = isMobile ? 14 : 22;
    const padR = isMobile ? 18 : 26;
    const topY = headerH + (isMobile ? 48 : 42);
    const bottomY = isMobile ? H - 118 : H - 36;
    const rankColW = isMobile ? 42 : 46;
    const barStartX = padL + rankColW + 8;
    const barAreaW = W - barStartX - padR - (isMobile ? 162 : 220);

    // Flat matte graphite background (#25262b, faithful to classic 2S2026 HTML)
    targetCtx.fillStyle = '#25262b';
    targetCtx.fillRect(0, 0, W, H);

    // Crisp light divider line under header (1.5px solid #dcdcdc)
    targetCtx.strokeStyle = '#dcdcdc';
    targetCtx.lineWidth = 1.5;
    targetCtx.beginPath();
    targetCtx.moveTo(0, headerH);
    targetCtx.lineTo(W, headerH);
    targetCtx.stroke();

    // Header title + subtitle inside canvas
    targetCtx.fillStyle = '#ffffff';
    targetCtx.font = `700 ${isMobile ? 25 : 26}px ${MONO_FONT}`;
    targetCtx.textAlign = 'left';
    targetCtx.textBaseline = 'middle';
    const { years } = getAvailablePeriods();
    const spanLabel = years.length >= 2 ? `${years[0]}-${years[years.length - 1]}` : (years[0] || '');
    const periodTitle = state.period === 'ALL' ? spanLabel : state.period;
    const metricTitle = isPts ? 'Rank Modern' : isWr ? 'Winrate Modern' : 'Presenças Modern';
    targetCtx.fillText(`${metricTitle} · ${periodTitle}`, padL, isMobile ? 30 : headerH / 2);

    targetCtx.fillStyle = '#9ca3af';
    targetCtx.font = `600 ${isMobile ? 14 : 14.5}px ${MONO_FONT}`;
    let subLine;
    if (isPts) {
      subLine = `Pontos acumulados · Torneio ${activeWeekIdx + 1}/${NUM_WEEKS} (${semStr})`;
    } else if (isWr) {
      subLine = `Winrate · Mín. ${ACTIVE_TL.minTournaments}t (${Math.round(WINRATE_MIN_PCT * 100)}%) · ${ACTIVE_TL.eligibleCount} elegíveis · ${activeWeekIdx + 1}/${NUM_WEEKS}`;
    } else {
      subLine = `Presenças em torneios · Torneio ${activeWeekIdx + 1}/${NUM_WEEKS} (${semStr})`;
    }
    if (isMobile) {
      targetCtx.textAlign = 'left';
      targetCtx.fillText(subLine, padL, 62);
    } else {
      targetCtx.textAlign = 'right';
      targetCtx.fillText(subLine, W - padR, headerH / 2);
    }

    // Interpolated bar values
    const scores0 = cumScores[w0];
    const scores1 = cumScores[w1];
    const act0 = cumActive[w0];
    const act1 = cumActive[w1];
    const tournCur = cumTourn[activeWeekIdx];
    const liveList = [];
    let targetMaxVal = isWr ? 50 : (isT ? 5 : 10);

    for (let p = 0; p < NUM_PLAYERS; p++) {
      if (act0[p] === 0 && act1[p] === 0) continue;
      let val;
      if (isWr) {
        if (act0[p] === 0) {
          if (frac < 0.05) continue;
          val = scores1[p];
        } else if (act1[p] === 0) {
          val = scores0[p];
        } else {
          val = scores0[p] + (scores1[p] - scores0[p]) * frac;
        }
      } else {
        val = scores0[p] + (scores1[p] - scores0[p]) * frac;
        if (val <= 0) continue;
      }
      if (val > targetMaxVal) targetMaxVal = val;
      liveList.push({ p, val, tourn: tournCur[p] });
    }

    liveList.sort((a, b) => {
      const diff = b.val - a.val;
      if (Math.abs(diff) > 1e-9) return diff;
      if (isWr && b.tourn !== a.tourn) return b.tourn - a.tourn;
      return PLAYERS[a.p].name.localeCompare(PLAYERS[b.p].name);
    });

    if (isWr) {
      targetMaxVal = Math.min(100, Math.max(50, Math.ceil(targetMaxVal / 10) * 10));
    }

    const targetRanks = new Float64Array(NUM_PLAYERS);
    targetRanks.fill(TOP_N + 2);
    for (let r = 0; r < liveList.length; r++) {
      targetRanks[liveList[r].p] = Math.min(TOP_N + 2, r + 1);
    }

    if (dtSec > 0) {
      const rankAlpha = 1 - Math.exp(-dtSec * 8.5);
      const scaleAlpha = 1 - Math.exp(-dtSec * 7.0);
      for (let p = 0; p < NUM_PLAYERS; p++) {
        smoothRank[p] += (targetRanks[p] - smoothRank[p]) * rankAlpha;
      }
      smoothMaxVal += (targetMaxVal - smoothMaxVal) * scaleAlpha;
    }

    const maxVal = dtSec > 0 ? smoothMaxVal : targetMaxVal;
    const items = [];
    for (let i = 0; i < liveList.length; i++) {
      const { p, val, tourn } = liveList[i];
      const interpRank = dtSec > 0 ? smoothRank[p] : targetRanks[p];
      if (interpRank <= TOP_N + 0.95) {
        items.push({
          idx: p,
          name: PLAYERS[p].name,
          val,
          tourn,
          interpRank,
          displayRank: Math.max(1, i + 1),
          currRank: weekRanks[activeWeekIdx][p],
          prevRank: weekRanks[prevWeekIdx][p],
          gain: weekGains[activeWeekIdx].has(p) ? weekGains[activeWeekIdx].get(p) : null,
          color: PLAYER_COLORS[p]
        });
      }
    }

    // Vertical gridlines (clean white 22% opacity + crisp mono labels at top)
    const rowH = (bottomY - topY) / TOP_N;
    const barH = Math.max(20, rowH * 0.78);
    let niceStep;
    if (isWr) {
      niceStep = 20;
    } else if (isT) {
      niceStep = maxVal <= 15 ? 2 : maxVal <= 40 ? 5 : maxVal <= 100 ? 10 : 25;
    } else {
      niceStep = maxVal <= 50 ? 10 : maxVal <= 200 ? 50 : maxVal <= 600 ? 100 : maxVal <= 1200 ? 200 : 400;
    }

    targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
    targetCtx.lineWidth = 1;
    targetCtx.font = `700 14.5px ${MONO_FONT}`;
    targetCtx.fillStyle = '#f1f3f5';
    targetCtx.textAlign = 'center';
    targetCtx.textBaseline = 'middle';
    for (let tick = 0; tick <= maxVal + 0.001; tick += niceStep) {
      const x = barStartX + (tick / maxVal) * barAreaW;
      targetCtx.beginPath();
      targetCtx.moveTo(x, topY - 4);
      targetCtx.lineTo(x, bottomY);
      targetCtx.stroke();
      targetCtx.fillText(isWr ? `${Math.round(tick)}%` : fmtInt(tick), x, topY - 21);
    }

    // 50% reference line for Winrate OR Top 8 Cutoff Line ONLY when viewing a specific semester in Pontos
    if (showTop8Cut) {
      const cutY = topY + 8 * rowH - (rowH - barH) * 0.5;
      targetCtx.save();
      targetCtx.strokeStyle = '#dba74e';
      targetCtx.lineWidth = 2.5;
      targetCtx.setLineDash([7, 6]);
      targetCtx.beginPath();
      targetCtx.moveTo(padL, cutY);
      targetCtx.lineTo(W - padR, cutY);
      targetCtx.stroke();
      targetCtx.setLineDash([]);
      targetCtx.fillStyle = '#dba74e';
      targetCtx.font = `700 ${isMobile ? 14 : 14}px ${MONO_FONT}`;
      targetCtx.textAlign = 'right';
      targetCtx.textBaseline = 'alphabetic';
      targetCtx.fillText('— CORTE TOP 8 —', W - padR, cutY - 7);
      targetCtx.restore();
    } else if (isWr && maxVal >= 50) {
      const x50 = barStartX + (50 / maxVal) * barAreaW;
      targetCtx.save();
      targetCtx.strokeStyle = 'rgba(219, 167, 78, 0.72)';
      targetCtx.lineWidth = 1.8;
      targetCtx.setLineDash([6, 5]);
      targetCtx.beginPath();
      targetCtx.moveTo(x50, topY - 4);
      targetCtx.lineTo(x50, bottomY);
      targetCtx.stroke();
      targetCtx.setLineDash([]);
      targetCtx.fillStyle = '#dba74e';
      targetCtx.font = `700 14px ${MONO_FONT}`;
      targetCtx.textAlign = 'center';
      targetCtx.textBaseline = 'middle';
      targetCtx.fillText('50%', x50, topY - 21);
      targetCtx.restore();
    }

    // Draw flat matte bars with player name INSIDE the bar (right-aligned, dark ink #141619)
    items.sort((a, b) => b.interpRank - a.interpRank);
    if (recordHitboxes) lastBarHitboxes = [];

    for (const it of items) {
      const y = topY + (it.interpRank - 1) * rowH;
      if (y > bottomY + 10) continue;
      const alpha = it.interpRank > TOP_N ? Math.max(0, 1 - (it.interpRank - TOP_N)) : 1;
      targetCtx.save();
      targetCtx.globalAlpha = alpha;

      const barW = Math.max(4, Math.min(barAreaW, (it.val / maxVal) * barAreaW));
      const radius = 2.5;

      const enteredTop8 = showTop8Cut && activeWeekIdx > 0 && it.prevRank > 8 && it.currRank <= 8;
      const exitedTop8 = showTop8Cut && activeWeekIdx > 0 && it.prevRank <= 8 && it.currRank > 8 && it.prevRank < 900;
      const rankDelta = (activeWeekIdx > 0 && it.prevRank < 900 && it.currRank < 900) ? (it.prevRank - it.currRank) : 0;
      const pulse = isTransitioning ? (0.55 + 0.45 * Math.sin(frac * Math.PI)) : 1;

      // Compact rank number on left (#1..#15) — gold #1..#8 ONLY inside a specific semester
      const isHighlightedRank = showTop8Cut && (it.displayRank <= 8);
      targetCtx.fillStyle = isHighlightedRank ? '#dba74e' : '#9ca3af';
      targetCtx.font = `700 ${isMobile ? 17 : 17}px ${MONO_FONT}`;
      targetCtx.textAlign = 'right';
      targetCtx.textBaseline = 'middle';
      targetCtx.fillText(`#${it.displayRank}`, padL + rankColW, y + barH / 2);

      // Subtle glow only when crossing Top 8
      if (enteredTop8 || exitedTop8) {
        targetCtx.save();
        targetCtx.shadowColor = enteredTop8 ? '#46b9ac' : '#d36566';
        targetCtx.shadowBlur = 12 * pulse;
        targetCtx.fillStyle = it.color;
        targetCtx.beginPath();
        targetCtx.moveTo(barStartX, y);
        targetCtx.lineTo(barStartX + barW - radius, y);
        targetCtx.quadraticCurveTo(barStartX + barW, y, barStartX + barW, y + radius);
        targetCtx.lineTo(barStartX + barW, y + barH - radius);
        targetCtx.quadraticCurveTo(barStartX + barW, y + barH, barStartX + barW - radius, y + barH);
        targetCtx.lineTo(barStartX, y + barH);
        targetCtx.closePath();
        targetCtx.fill();
        targetCtx.restore();
      }

      // Crisp flat matte bar (0 2.5px 2.5px 0, no plastic gloss)
      targetCtx.fillStyle = it.color;
      targetCtx.beginPath();
      targetCtx.moveTo(barStartX, y);
      targetCtx.lineTo(barStartX + barW - radius, y);
      targetCtx.quadraticCurveTo(barStartX + barW, y, barStartX + barW, y + radius);
      targetCtx.lineTo(barStartX + barW, y + barH - radius);
      targetCtx.quadraticCurveTo(barStartX + barW, y + barH, barStartX + barW - radius, y + barH);
      targetCtx.lineTo(barStartX, y + barH);
      targetCtx.closePath();
      targetCtx.fill();

      if (enteredTop8 || exitedTop8) {
        targetCtx.strokeStyle = enteredTop8 ? '#7ee2d6' : '#f29e9e';
        targetCtx.lineWidth = 1.8;
        targetCtx.stroke();
      }

      // Player name INSIDE bar (right-aligned, dark #141619 text, exact classic look)
      const nameFontSize = isMobile ? 17.5 : 18.5;
      targetCtx.font = `700 ${nameFontSize}px ${MONO_FONT}`;
      const fullNameW = targetCtx.measureText(it.name).width;
      const insidePad = 10;
      let namePlacedOutside = false;

      if (barW >= 78) {
        let insideText = it.name;
        const maxInsideW = barW - insidePad * 2;
        if (fullNameW > maxInsideW) {
          while (targetCtx.measureText(insideText + '…').width > maxInsideW && insideText.length > 2) {
            insideText = insideText.slice(0, -1);
          }
          insideText = insideText.trimEnd() + '…';
        }
        targetCtx.fillStyle = '#141619';
        targetCtx.textAlign = 'right';
        targetCtx.textBaseline = 'middle';
        targetCtx.fillText(insideText, barStartX + barW - insidePad, y + barH / 2 + 0.5);
      } else {
        namePlacedOutside = true;
      }

      // Bold white score outside the bar + weekly gain + rank delta
      let cursorX = barStartX + barW + 10;
      const valText = isWr ? `${fmtNum(it.val, 1)}%` : fmtInt(it.val);
      targetCtx.fillStyle = '#ffffff';
      targetCtx.font = `700 ${isMobile ? 19.5 : 21}px ${MONO_FONT}`;
      targetCtx.textAlign = 'left';
      targetCtx.textBaseline = 'middle';
      targetCtx.fillText(valText, cursorX, y + barH / 2 + 0.5);
      cursorX += targetCtx.measureText(valText).width + 8;

      if (namePlacedOutside) {
        targetCtx.fillStyle = '#e5e7eb';
        targetCtx.font = `600 ${isMobile ? 15.5 : 16}px ${MONO_FONT}`;
        targetCtx.fillText(it.name, cursorX, y + barH / 2 + 0.5);
        cursorX += targetCtx.measureText(it.name).width + 8;
      }

      if (isWr) {
        const tLabel = `(${it.tourn}t)`;
        targetCtx.fillStyle = '#9ca3af';
        targetCtx.font = `600 ${isMobile ? 13.5 : 13.5}px ${MONO_FONT}`;
        targetCtx.fillText(tLabel, cursorX, y + barH / 2 + 0.5);
        cursorX += targetCtx.measureText(tLabel).width + 6;
        if (it.gain !== null && Math.abs(it.gain) >= 0.05) {
          const gText = `${it.gain > 0 ? '+' : ''}${fmtNum(it.gain, 1)}%`;
          targetCtx.fillStyle = it.gain > 0 ? '#46b9ac' : '#d36566';
          targetCtx.font = `700 ${isMobile ? 13.5 : 13.5}px ${MONO_FONT}`;
          targetCtx.fillText(gText, cursorX, y + barH / 2 + 0.5);
          cursorX += targetCtx.measureText(gText).width + 6;
        }
      } else if (it.gain !== null && it.gain > 0) {
        const gText = `+${it.gain}`;
        targetCtx.fillStyle = '#46b9ac';
        targetCtx.font = `700 ${isMobile ? 14.5 : 15}px ${MONO_FONT}`;
        targetCtx.fillText(gText, cursorX, y + barH / 2 + 0.5);
        cursorX += targetCtx.measureText(gText).width + 7;
      }

      if (rankDelta !== 0) {
        const isUp = rankDelta > 0;
        const arrowText = isUp ? `▲${rankDelta}` : `▼${Math.abs(rankDelta)}`;
        targetCtx.save();
        targetCtx.globalAlpha = alpha * Math.min(1, 0.4 + 0.6 * pulse);
        targetCtx.font = `700 ${isMobile ? 13.5 : 13}px ${MONO_FONT}`;
        const aw = targetCtx.measureText(arrowText).width + 10;
        const ah = 21;
        if (cursorX + aw < W - 8) {
          const bobY = isTransitioning ? (isUp ? -2.0 : 2.0) * Math.sin(frac * Math.PI) : 0;
          targetCtx.fillStyle = isUp ? 'rgba(70, 185, 172, 0.2)' : 'rgba(211, 101, 102, 0.2)';
          targetCtx.strokeStyle = isUp ? 'rgba(70, 185, 172, 0.78)' : 'rgba(211, 101, 102, 0.78)';
          targetCtx.lineWidth = 1;
          targetCtx.beginPath();
          targetCtx.roundRect(cursorX, y + (barH - ah) / 2 + bobY, aw, ah, 3);
          targetCtx.fill();
          targetCtx.stroke();
          targetCtx.fillStyle = isUp ? '#6ee7d8' : '#f29e9e';
          targetCtx.fillText(arrowText, cursorX + 5, y + barH / 2 + 0.5 + bobY);
          cursorX += aw + 6;
        }
        targetCtx.restore();
      }

      if (enteredTop8 || exitedTop8) {
        const badgeText = enteredTop8 ? '▲ TOP 8' : '▼ TOP 8';
        targetCtx.font = `700 ${isMobile ? 12.5 : 12}px ${MONO_FONT}`;
        const bw = targetCtx.measureText(badgeText).width + 10;
        const bh = 21;
        if (cursorX + bw < W - 8) {
          targetCtx.fillStyle = enteredTop8 ? 'rgba(70, 185, 172, 0.25)' : 'rgba(211, 101, 102, 0.25)';
          targetCtx.strokeStyle = enteredTop8 ? '#46b9ac' : '#d36566';
          targetCtx.lineWidth = 1.2;
          targetCtx.beginPath();
          targetCtx.roundRect(cursorX, y + (barH - bh) / 2, bw, bh, 3);
          targetCtx.fill();
          targetCtx.stroke();
          targetCtx.fillStyle = enteredTop8 ? '#6ee7d8' : '#f29e9e';
          targetCtx.fillText(badgeText, cursorX + 5, y + barH / 2 + 0.5);
        }
      }

      targetCtx.restore();

      if (recordHitboxes) {
        lastBarHitboxes.push({
          idx: it.idx,
          x: padL,
          y: y - 2,
          w: W - padL - padR,
          h: barH + 4
        });
      }
    }

    // Large crisp white Date Watermark in bottom-right (classic video style)
    const mvp = weekMvps[activeWeekIdx];
    const wmX = W - padR;
    const wmY = isMobile ? H - 56 : bottomY - 14;

    targetCtx.save();
    targetCtx.textAlign = 'right';
    targetCtx.textBaseline = 'alphabetic';

    targetCtx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    targetCtx.shadowBlur = 8;
    targetCtx.fillStyle = '#ffffff';
    targetCtx.font = `700 ${isMobile ? 42 : 52}px ${MONO_FONT}`;
    targetCtx.fillText(dateStr, wmX, wmY - (isMobile ? 26 : 28));
    targetCtx.shadowBlur = 0;

    targetCtx.fillStyle = '#46b9ac';
    targetCtx.font = `700 ${isMobile ? 17 : 18}px ${MONO_FONT}`;
    targetCtx.fillText(`${semStr} · Torneio ${activeWeekIdx + 1}/${NUM_WEEKS}`, wmX, wmY);

    if (mvp && mvp.names.length > 0) {
      const mvpLabel = mvp.names.length <= 2
        ? mvp.names.join(' & ')
        : `${mvp.names[0]} +${mvp.names.length - 1}`;
      targetCtx.fillStyle = '#dba74e';
      targetCtx.font = `700 ${isMobile ? 15 : 15}px ${MONO_FONT}`;
      targetCtx.fillText(`★ MVP: ${mvpLabel} (+${mvp.pts} pts)`, wmX, wmY + 23);
    }
    targetCtx.restore();
    targetCtx.restore();
  }

  function renderFrame(progressVal, dtSec = 0) {
    if (dtSec === 0) resetSmoothingTo(progressVal);
    drawRaceOnContext(ctx, canvas.width, canvas.height, progressVal, true, dtSec);
    if (state.recording && recCtx && recCanvas) {
      recCtx.imageSmoothingEnabled = true;
      recCtx.imageSmoothingQuality = 'high';
      recCtx.drawImage(canvas, 0, 0, recCanvas.width, recCanvas.height);
    }
    const activeW = Math.max(0, Math.min(NUM_WEEKS - 1, Math.round(progressVal)));
    const [dateStr] = WEEKS[activeW];
    stepCounterLabel.textContent = `${activeW + 1} / ${NUM_WEEKS}`;
    updateScrubberPosition(progressVal);

    const yr = dateStr.slice(-2);
    yearPillsWrap.querySelectorAll('.year-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.year === yr);
    });
  }

  // Animation loop
  let rafId = null;
  let lastTs = null;

  function stopLoop() {
    state.playing = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastTs = null;
    setPlayButtonVisual(false);
  }

  function tick(ts) {
    if (!state.playing) return;
    if (lastTs === null) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    const nextWeekIdx = Math.min(NUM_WEEKS - 1, Math.floor(state.progress) + 1);
    const useSlowMo = (state.metric === 'pts' && isSemesterPeriod(state.period) && weekHasTop8Change[nextWeekIdx] === 1);
    const targetSlowMo = useSlowMo ? 0.50 : 1.0;
    currentSlowMo += (targetSlowMo - currentSlowMo) * (1 - Math.exp(-dt * 6.0));
    const weeksPerSec = 0.4 * SPEEDS[state.speedIdx] * currentSlowMo;
    state.progress += dt * weeksPerSec;

    if (state.progress >= NUM_WEEKS - 1) {
      state.progress = NUM_WEEKS - 1;
      renderFrame(state.progress, dt);
      stopLoop();
      if (state.recording) {
        if (recStopTimer) clearTimeout(recStopTimer);
        recStopTimer = setTimeout(() => {
          recStopTimer = null;
          stopVideoRecording();
        }, 350);
      }
      return;
    }

    renderFrame(state.progress, dt);
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (state.progress >= NUM_WEEKS - 1) {
      state.progress = 0;
      resetSmoothingTo(0);
    }
    state.playing = true;
    lastTs = null;
    setPlayButtonVisual(true);
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(tick);
  }

  // Apply active period + metric
  function applyView(periodKey = state.period, metricKey = state.metric, preserveProgress = null) {
    stopLoop();
    if (state.recording) stopVideoRecording();
    state.period = periodKey;
    state.metric = metricKey;
    periodSelect.value = periodKey;

    metricSwitch.querySelectorAll('.metric-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.metric === metricKey);
    });

    let subset;
    if (periodKey === 'ALL') {
      subset = ALL_WEEKS;
    } else if (/^\d{4}$/.test(periodKey)) {
      subset = ALL_WEEKS.filter(w => w[1].endsWith(periodKey));
    } else {
      subset = ALL_WEEKS.filter(w => w[1] === periodKey);
    }
    if (subset.length === 0) subset = ALL_WEEKS;

    const tl = (periodKey === 'ALL' && metricKey === 'pts')
      ? FULL_TL
      : buildTimeline(subset, PLAYERS, metricKey);

    ACTIVE_TL = tl;
    WEEKS = tl.weeks;
    NUM_WEEKS = tl.numWeeks;
    cumScores = tl.cumScores;
    cumActive = tl.cumActive;
    cumTourn = tl.cumTourn;
    weekRanks = tl.weekRanks;
    weekGains = tl.weekGains;
    weekTop8Cut = tl.weekTop8Cut;
    weekMaxVal = tl.weekMaxVal;
    weekHasTop8Change = tl.weekHasTop8Change;
    weekMvps = tl.weekMvps;
    yearStartIdx = tl.yearStartIdx;

    if (preserveProgress !== null && preserveProgress !== undefined) {
      state.progress = Math.max(0, Math.min(NUM_WEEKS - 1, preserveProgress));
    } else {
      state.progress = NUM_WEEKS - 1;
    }

    renderScrubberTicks();
    updateScrubberPosition(state.progress);
    lastDateBadge.textContent = `🗓️ Últ.: ${WEEKS[NUM_WEEKS - 1][0]}`;

    const { years } = getAvailablePeriods();
    const spanLabel = years.length >= 2 ? `${years[0]}–${years[years.length - 1]}` : (years[0] || '');
    headerMeta.textContent = periodKey === 'ALL'
      ? `${NUM_WEEKS} torneios · ${NUM_PLAYERS} jogadores · Acumulado ${spanLabel}`
      : `${NUM_WEEKS} torneios · Período ${periodKey}`;

    if (metricKey === 'pts') {
      stageSummary.textContent = isSemesterPeriod(periodKey)
        ? 'Top 15 · Corte Top 8 destacado'
        : 'Top 15 · Pontos acumulados';
    } else if (metricKey === 'wr') {
      stageSummary.textContent = `Top 15 Winrate · Corte fixo ${Math.round(WINRATE_MIN_PCT * 100)}% (mín. ${tl.minTournaments} torn. · ${tl.eligibleCount} elegíveis)`;
    } else {
      stageSummary.textContent = 'Top 15 · Total de presenças em torneios';
    }

    yearPillsWrap.style.display = periodKey === 'ALL' ? 'flex' : 'none';
    setPlayButtonVisual(false);
    resetSmoothingTo(state.progress);
    renderFrame(state.progress);
    syncBrowserUrl();
  }

  // Controls events
  playBtn.addEventListener('click', () => { if (state.playing) stopLoop(); else startLoop(); });
  restartBtn.addEventListener('click', () => { stopLoop(); state.progress = 0; renderFrame(0); });
  prevBtn.addEventListener('click', () => { stopLoop(); state.progress = Math.max(0, Math.floor(state.progress) - 1); renderFrame(state.progress); });
  nextBtn.addEventListener('click', () => { stopLoop(); state.progress = Math.min(NUM_WEEKS - 1, Math.floor(state.progress) + 1); renderFrame(state.progress); });

  // Interactive thin scrubber (mouse + touch drag)
  let isScrubbing = false;
  function scrubFromClientX(clientX) {
    const rect = scrubberContainer.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    state.progress = ratio * Math.max(0, NUM_WEEKS - 1);
    renderFrame(state.progress);
  }
  scrubberContainer.addEventListener('pointerdown', (e) => {
    stopLoop();
    isScrubbing = true;
    scrubberContainer.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  });
  scrubberContainer.addEventListener('pointermove', (e) => {
    if (!isScrubbing) return;
    scrubFromClientX(e.clientX);
  });
  const endScrub = (e) => {
    if (!isScrubbing) return;
    isScrubbing = false;
    try { scrubberContainer.releasePointerCapture(e.pointerId); } catch (_) {}
  };
  scrubberContainer.addEventListener('pointerup', endScrub);
  scrubberContainer.addEventListener('pointercancel', endScrub);
  window.addEventListener('resize', () => {
    if (!state.userToggledMode && !state.recording) {
      const shouldBeMobile = detectMobileViewport();
      if (shouldBeMobile !== state.mobileMode) {
        state.mobileMode = shouldBeMobile;
        updateCanvasDimensions();
      }
    }
    renderScrubberTicks();
    updateScrubberPosition(state.progress);
  });

  periodSelect.addEventListener('change', (e) => applyView(e.target.value, state.metric));
  metricSwitch.addEventListener('click', (e) => {
    const pill = e.target.closest('.metric-pill[data-metric]');
    if (!pill || pill.dataset.metric === state.metric) return;
    applyView(state.period, pill.dataset.metric);
  });

  shareBtn.addEventListener('click', () => {
    const url = buildShareUrl();
    copyTextToClipboard(url, '🔗 Link da corrida copiado!');
  });

  modeBtn.addEventListener('click', () => {
    if (state.recording) {
      showToast('Pare a gravação antes de mudar a proporção.');
      return;
    }
    state.userToggledMode = true;
    state.mobileMode = !state.mobileMode;
    updateCanvasDimensions();
  });

  speedBtn.addEventListener('click', () => {
    state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
    speedBtn.textContent = `Vel.: ${SPEEDS[state.speedIdx].toFixed(1)}x`;
  });

  // Export Race PNG (iPhone / Safari / Android / Desktop)
  pngBtn.addEventListener('click', () => {
    const expCanvas = document.createElement('canvas');
    expCanvas.width = canvas.width;
    expCanvas.height = canvas.height;
    const expCtx = expCanvas.getContext('2d');
    drawRaceOnContext(expCtx, expCanvas.width, expCanvas.height, state.progress, false);

    const activeW = Math.max(0, Math.min(NUM_WEEKS - 1, Math.round(state.progress)));
    const dateFile = WEEKS[activeW][0].replace(/\//g, '-');
    const suffix = state.mobileMode ? 'mobile' : 'wide';
    const pTag = state.period === 'ALL' ? 'historico' : state.period.toLowerCase();
    const mTag = METRIC_TO_PARAM[state.metric] || 'pontos';
    const filename = `rank_modern_${mTag}_${pTag}_${dateFile}_${suffix}.png`;
    saveCanvasAsPng(
      expCanvas,
      filename,
      `Ranking Modern Inside (${WEEKS[activeW][0]})`,
      `📷 PNG salvo (${WEEKS[activeW][0]})`
    );
  });

  // Export Video (dedicated aspect-locked canvas, exact multiples of 16, zero black side bars)
  let mediaRecorder = null;
  let recordedChunks = [];
  let recCanvas = null;
  let recCtx = null;
  let recStream = null;
  let recStopTimer = null;

  function pickSupportedVideoMime() {
    // Avoid avc1.42E01E (H.264 Level 3.0 cap) which forces downscaling / pillarboxing black side bars
    const candidates = isAppleSafari
      ? [
          'video/mp4',
          'video/mp4;codecs=avc1.640028',
          'video/mp4;codecs=avc1.4D4028',
          'video/mp4;codecs=avc1',
          'video/webm;codecs=vp9',
          'video/webm'
        ]
      : [
          'video/mp4;codecs=avc1.640028',
          'video/mp4;codecs=avc1.4D4028',
          'video/mp4;codecs=avc1.42E028',
          'video/webm;codecs=vp9',
          'video/webm;codecs=vp8',
          'video/mp4',
          'video/webm'
        ];
    return candidates.find(m => MediaRecorder.isTypeSupported(m)) || '';
  }

  function cleanupVideoRecorderResources() {
    if (recStopTimer) {
      clearTimeout(recStopTimer);
      recStopTimer = null;
    }
    if (recStream) {
      try { recStream.getTracks().forEach(t => t.stop()); } catch (_) {}
      recStream = null;
    }
    if (recCanvas && recCanvas.parentNode) {
      recCanvas.parentNode.removeChild(recCanvas);
    }
    recCanvas = null;
    recCtx = null;
  }

  function stopVideoRecording() {
    if (recStopTimer) {
      clearTimeout(recStopTimer);
      recStopTimer = null;
    }
    const rec = mediaRecorder;
    mediaRecorder = null;
    state.recording = false;
    videoBtn.classList.remove('btn-recording');
    videoBtn.textContent = '⬇ Vídeo';
    if (rec && rec.state !== 'inactive') {
      try { rec.stop(); } catch (_) { cleanupVideoRecorderResources(); }
    } else {
      cleanupVideoRecorderResources();
    }
  }

  videoBtn.addEventListener('click', () => {
    if (state.recording) { stopLoop(); stopVideoRecording(); return; }
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      showToast('Gravação de vídeo não suportada neste navegador.');
      return;
    }
    try {
      const recMobile = state.mobileMode;
      // Exact 9:16 (720x1280) or 16:9 (1280x720) — both dimensions divisible by 16 so H.264/VP9 never pads black bars
      const recW = recMobile ? 720 : 1280;
      const recH = recMobile ? 1280 : 720;

      cleanupVideoRecorderResources();
      recCanvas = document.createElement('canvas');
      recCanvas.width = recW;
      recCanvas.height = recH;
      recCanvas.style.cssText = `position:fixed;left:-99999px;top:0;width:${recW}px;height:${recH}px;pointer-events:none;opacity:0.001;z-index:-1;`;
      document.body.appendChild(recCanvas);
      recCtx = recCanvas.getContext('2d', { alpha: false });

      // Reset to start BEFORE painting frame 0 so the video opens cleanly at week 1
      if (state.progress >= NUM_WEEKS - 1) {
        state.progress = 0;
        resetSmoothingTo(0);
      }
      drawRaceOnContext(ctx, canvas.width, canvas.height, state.progress, true, 0);
      recCtx.imageSmoothingEnabled = true;
      recCtx.imageSmoothingQuality = 'high';
      recCtx.drawImage(canvas, 0, 0, recW, recH);

      recStream = recCanvas.captureStream(30);
      const mimeType = pickSupportedVideoMime();
      const recOpts = mimeType
        ? { mimeType, videoBitsPerSecond: 6000000 }
        : { videoBitsPerSecond: 6000000 };

      recordedChunks = [];
      try {
        mediaRecorder = new MediaRecorder(recStream, recOpts);
      } catch (_) {
        mediaRecorder = new MediaRecorder(recStream);
      }
      const effectiveMime = mediaRecorder.mimeType || mimeType || 'video/webm';
      const fileExt = effectiveMime.includes('mp4') ? 'mp4' : 'webm';
      const pTag = state.period === 'ALL' ? 'historico' : state.period.toLowerCase();
      const mTag = METRIC_TO_PARAM[state.metric] || 'pontos';
      const outFilename = `bar_race_modern_${mTag}_${pTag}_${recMobile ? 'mobile_9x16' : 'wide_16x9'}.${fileExt}`;

      mediaRecorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordedChunks.push(ev.data);
      };
      mediaRecorder.onstop = () => {
        const chunks = recordedChunks;
        recordedChunks = [];
        cleanupVideoRecorderResources();
        if (chunks.length > 0) {
          const blob = new Blob(chunks, { type: effectiveMime });
          saveRecordedVideoBlob(blob, outFilename, `Bar Race Modern — ${state.period}`);
        }
      };

      state.recording = true;
      videoBtn.classList.add('btn-recording');
      videoBtn.textContent = '⏹ Parar';
      mediaRecorder.start(250);
      showToast(`🎬 Gravando ${recMobile ? '9:16 (Celular)' : '16:9 (Largo)'}... clique em Parar ou aguarde o fim.`);
      startLoop();
    } catch (_) {
      cleanupVideoRecorderResources();
      state.recording = false;
      videoBtn.classList.remove('btn-recording');
      videoBtn.textContent = '⬇ Vídeo';
      showToast('Não foi possível iniciar a gravação de vídeo.');
    }
  });

  // Click bar -> Player Detail Modal
  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const logical = getLogicalSize();
    const scaleX = logical.w / rect.width;
    const scaleY = logical.h / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;
    for (const box of lastBarHitboxes) {
      if (x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
        openPlayerModal(box.idx);
        return;
      }
    }
  });

  // Search dropdown
  function renderSearchDropdown(query) {
    const q = normName(query);
    const matches = sortedPlayersFinal.filter(p => !q || normName(p.name).includes(q)).slice(0, 25);
    if (matches.length === 0) {
      searchDropdown.innerHTML = '<div class="search-item"><span class="meta">Nenhum jogador encontrado</span></div>';
    } else {
      searchDropdown.innerHTML = matches.map(p => `
        <div class="search-item" data-pidx="${p.idx}">
          <span><strong>#${p.finalRank}</strong> ${p.name}</span>
          <span class="meta">${fmtInt(p.pts)} pts · ${p.t} torn.</span>
        </div>
      `).join('');
    }
    searchDropdown.classList.add('open');
  }

  searchInput.addEventListener('focus', () => renderSearchDropdown(searchInput.value));
  searchInput.addEventListener('input', () => renderSearchDropdown(searchInput.value));
  searchDropdown.addEventListener('click', (e) => {
    const item = e.target.closest('.search-item[data-pidx]');
    if (item) {
      const idx = parseInt(item.dataset.pidx, 10);
      searchDropdown.classList.remove('open');
      searchInput.value = '';
      openPlayerModal(idx);
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-wrap')) searchDropdown.classList.remove('open');
  });

  // Body scroll lock helpers for modals
  function lockBodyScroll() {
    if (!document.body.classList.contains('modal-open')) {
      state.savedScrollY = window.scrollY || window.pageYOffset || 0;
      document.body.style.top = `-${state.savedScrollY}px`;
      document.body.classList.add('modal-open');
    }
  }
  function unlockBodyScrollIfNoModal() {
    if (!playerModal.classList.contains('open') && !compareModal.classList.contains('open') && !exportPreviewModal.classList.contains('open')) {
      if (document.body.classList.contains('modal-open')) {
        document.body.classList.remove('modal-open');
        document.body.style.top = '';
        window.scrollTo(0, state.savedScrollY || 0);
      }
    }
  }

  // Rolling 5 trend chart (single player)
  function computeGaussianTrend(roll5) {
    const n = roll5.length;
    if (n === 0) return [];
    const sigma = Math.max(8, Math.min(22, (roll5[n - 1][0] - roll5[0][0]) * 0.14));
    const trendPts = [];
    for (let i = 0; i < n; i++) {
      const xi = roll5[i][0];
      let num = 0, den = 0;
      for (let j = 0; j < n; j++) {
        const dx = (roll5[j][0] - xi) / sigma;
        const wt = Math.exp(-0.5 * dx * dx);
        num += wt * roll5[j][1];
        den += wt;
      }
      trendPts.push([xi, den > 0 ? num / den : roll5[i][1]]);
    }
    return trendPts;
  }

  function drawLast5Chart(targetCtx, W, H, roll5, xMin = 0, xMax = null, showYearLabels = true) {
    targetCtx.clearRect(0, 0, W, H);
    targetCtx.fillStyle = '#1b1d22';
    targetCtx.fillRect(0, 0, W, H);

    if (!roll5 || roll5.length === 0) {
      targetCtx.fillStyle = '#9ca3af';
      targetCtx.font = '600 12px Inter, system-ui, sans-serif';
      targetCtx.textAlign = 'center';
      targetCtx.textBaseline = 'middle';
      targetCtx.fillText('Sem torneios registrados neste período', W / 2, H / 2);
      return;
    }

    const padL = 40, padR = 16, padT = 18, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxW = (xMax !== null && xMax !== undefined) ? xMax : Math.max(1, FULL_TL.numWeeks - 1);
    const spanW = Math.max(1, maxW - xMin);
    const xFor = (wIdx) => padL + ((wIdx - xMin) / spanW) * plotW;
    const yFor = (v) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * plotH;

    [0, 50, 100].forEach(val => {
      const y = yFor(val);
      targetCtx.strokeStyle = val === 50 ? 'rgba(219, 167, 78, 0.55)' : 'rgba(255, 255, 255, 0.12)';
      targetCtx.lineWidth = val === 50 ? 1.2 : 1;
      if (val === 50) targetCtx.setLineDash([5, 4]);
      targetCtx.beginPath();
      targetCtx.moveTo(padL, y);
      targetCtx.lineTo(W - padR, y);
      targetCtx.stroke();
      targetCtx.setLineDash([]);

      targetCtx.fillStyle = val === 50 ? '#dba74e' : '#9ca3af';
      targetCtx.font = `600 10px ${MONO_FONT}`;
      targetCtx.textAlign = 'right';
      targetCtx.textBaseline = 'middle';
      targetCtx.fillText(`${val}%`, padL - 6, y);
    });

    targetCtx.fillStyle = '#9ca3af';
    targetCtx.font = `600 10px ${MONO_FONT}`;
    targetCtx.textAlign = 'center';
    targetCtx.textBaseline = 'top';
    if (showYearLabels) {
      Object.keys(FULL_TL.yearStartIdx).sort().forEach(yr => {
        const wIdx = FULL_TL.yearStartIdx[yr];
        if (wIdx < xMin || wIdx > maxW) return;
        const x = xFor(wIdx);
        targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        targetCtx.lineWidth = 1;
        targetCtx.beginPath();
        targetCtx.moveTo(x, padT);
        targetCtx.lineTo(x, H - padB);
        targetCtx.stroke();
        targetCtx.fillText(`20${yr}`, x, H - 18);
      });
    } else {
      const ticks = Math.min(5, spanW + 1);
      for (let k = 0; k < ticks; k++) {
        const wIdx = Math.round(xMin + (k / Math.max(1, ticks - 1)) * spanW);
        if (!ALL_WEEKS[wIdx]) continue;
        const x = xFor(wIdx);
        targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
        targetCtx.lineWidth = 1;
        targetCtx.beginPath();
        targetCtx.moveTo(x, padT);
        targetCtx.lineTo(x, H - padB);
        targetCtx.stroke();
        targetCtx.textAlign = k === 0 ? 'left' : (k === ticks - 1 ? 'right' : 'center');
        targetCtx.fillText(ALL_WEEKS[wIdx][0], x, H - 18);
      }
    }

    if (roll5.length >= 2) {
      targetCtx.beginPath();
      for (let i = 0; i < roll5.length; i++) {
        const x = xFor(roll5[i][0]);
        const y = yFor(roll5[i][1]);
        if (i === 0) targetCtx.moveTo(x, y);
        else targetCtx.lineTo(x, y);
      }
      targetCtx.strokeStyle = 'rgba(109, 167, 214, 0.34)';
      targetCtx.lineWidth = 1.2;
      targetCtx.lineJoin = 'round';
      targetCtx.stroke();
    }

    const trendPts = computeGaussianTrend(roll5);
    if (trendPts.length >= 2) {
      const areaGrad = targetCtx.createLinearGradient(0, padT, 0, H - padB);
      areaGrad.addColorStop(0, 'rgba(70, 185, 172, 0.24)');
      areaGrad.addColorStop(1, 'rgba(70, 185, 172, 0.01)');
      targetCtx.beginPath();
      targetCtx.moveTo(xFor(trendPts[0][0]), yFor(0));
      for (let i = 0; i < trendPts.length; i++) targetCtx.lineTo(xFor(trendPts[i][0]), yFor(trendPts[i][1]));
      targetCtx.lineTo(xFor(trendPts[trendPts.length - 1][0]), yFor(0));
      targetCtx.closePath();
      targetCtx.fillStyle = areaGrad;
      targetCtx.fill();

      targetCtx.beginPath();
      for (let i = 0; i < trendPts.length; i++) {
        const x = xFor(trendPts[i][0]);
        const y = yFor(trendPts[i][1]);
        if (i === 0) targetCtx.moveTo(x, y);
        else targetCtx.lineTo(x, y);
      }
      targetCtx.strokeStyle = '#46b9ac';
      targetCtx.lineWidth = 2.8;
      targetCtx.lineCap = 'round';
      targetCtx.lineJoin = 'round';
      targetCtx.stroke();
    }

    const n = roll5.length;
    if (n >= 4) {
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      for (let i = 0; i < n; i++) {
        const x = roll5[i][0], y = roll5[i][1];
        sx += x; sy += y; sxx += x * x; sxy += x * y;
      }
      const denom = n * sxx - sx * sx;
      if (Math.abs(denom) > 1e-6) {
        const slope = (n * sxy - sx * sy) / denom;
        const intercept = (sy - slope * sx) / n;
        const x0 = roll5[0][0], x1 = roll5[n - 1][0];
        const y0 = Math.max(0, Math.min(100, slope * x0 + intercept));
        const y1 = Math.max(0, Math.min(100, slope * x1 + intercept));
        targetCtx.save();
        targetCtx.strokeStyle = y1 >= y0 ? 'rgba(70, 185, 172, 0.7)' : 'rgba(211, 101, 102, 0.7)';
        targetCtx.lineWidth = 1.4;
        targetCtx.setLineDash([4, 4]);
        targetCtx.beginPath();
        targetCtx.moveTo(xFor(x0), yFor(y0));
        targetCtx.lineTo(xFor(x1), yFor(y1));
        targetCtx.stroke();
        targetCtx.restore();
      }
    }

    const lastT = trendPts[trendPts.length - 1];
    targetCtx.fillStyle = lastT[1] >= 50 ? '#46b9ac' : '#d36566';
    targetCtx.beginPath();
    targetCtx.arc(xFor(lastT[0]), yFor(lastT[1]), 4.5, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.strokeStyle = '#1b1d22';
    targetCtx.lineWidth = 1.5;
    targetCtx.stroke();
  }

  // Semester Top 8 Distance Chart (distance in points relative to #8 cutoff week-by-week)
  function drawTop8DistChart(targetCtx, W, H, distSeries, weekDates) {
    targetCtx.clearRect(0, 0, W, H);
    targetCtx.fillStyle = '#1b1d22';
    targetCtx.fillRect(0, 0, W, H);

    const nW = distSeries.length;
    if (nW === 0) {
      targetCtx.fillStyle = '#9ca3af';
      targetCtx.font = '600 12px Inter, system-ui, sans-serif';
      targetCtx.textAlign = 'center';
      targetCtx.textBaseline = 'middle';
      targetCtx.fillText('Sem dados neste semestre', W / 2, H / 2);
      return;
    }

    const padL = 44, padR = 16, padT = 18, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    let minV = 0, maxV = 0;
    for (let i = 0; i < nW; i++) {
      if (distSeries[i] < minV) minV = distSeries[i];
      if (distSeries[i] > maxV) maxV = distSeries[i];
    }
    const padRange = Math.max(10, Math.ceil(Math.max(Math.abs(minV), Math.abs(maxV)) * 0.18));
    const yMin = Math.min(-10, Math.floor((minV - padRange) / 10) * 10);
    const yMax = Math.max(10, Math.ceil((maxV + padRange) / 10) * 10);
    const ySpan = Math.max(1, yMax - yMin);

    const xFor = (i) => padL + (i / Math.max(1, nW - 1)) * plotW;
    const yFor = (v) => padT + (1 - (v - yMin) / ySpan) * plotH;
    const yZero = yFor(0);

    // Subtle Y grid lines (top, 0, bottom)
    const yTicks = [yMax, 0, yMin];
    yTicks.forEach(val => {
      const y = yFor(val);
      const isZero = val === 0;
      targetCtx.strokeStyle = isZero ? '#dba74e' : 'rgba(255, 255, 255, 0.12)';
      targetCtx.lineWidth = isZero ? 1.8 : 1;
      if (isZero) targetCtx.setLineDash([6, 4]);
      targetCtx.beginPath();
      targetCtx.moveTo(padL, y);
      targetCtx.lineTo(W - padR, y);
      targetCtx.stroke();
      targetCtx.setLineDash([]);

      targetCtx.fillStyle = isZero ? '#dba74e' : '#9ca3af';
      targetCtx.font = `700 10px ${MONO_FONT}`;
      targetCtx.textAlign = 'right';
      targetCtx.textBaseline = 'middle';
      targetCtx.fillText(val > 0 ? `+${val}` : String(val), padL - 6, y);
    });

    // Cutoff label on right above zero line
    targetCtx.fillStyle = '#dba74e';
    targetCtx.font = `700 9.5px ${MONO_FONT}`;
    targetCtx.textAlign = 'right';
    targetCtx.textBaseline = 'bottom';
    targetCtx.fillText('CORTE TOP 8', W - padR - 2, yZero - 3);

    // X-axis date labels
    targetCtx.fillStyle = '#9ca3af';
    targetCtx.font = `600 10px ${MONO_FONT}`;
    targetCtx.textBaseline = 'top';
    const xTickCount = Math.min(5, nW);
    for (let k = 0; k < xTickCount; k++) {
      const idx = Math.round((k / Math.max(1, xTickCount - 1)) * (nW - 1));
      const x = xFor(idx);
      targetCtx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      targetCtx.lineWidth = 1;
      targetCtx.beginPath();
      targetCtx.moveTo(x, padT);
      targetCtx.lineTo(x, H - padB);
      targetCtx.stroke();
      targetCtx.textAlign = k === 0 ? 'left' : (k === xTickCount - 1 ? 'right' : 'center');
      targetCtx.fillText(weekDates[idx], x, H - 18);
    }

    // Clipped positive fill (teal above 0)
    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.rect(padL, padT, plotW, Math.max(0, yZero - padT));
    targetCtx.clip();
    targetCtx.beginPath();
    targetCtx.moveTo(xFor(0), yZero);
    for (let i = 0; i < nW; i++) targetCtx.lineTo(xFor(i), yFor(distSeries[i]));
    targetCtx.lineTo(xFor(nW - 1), yZero);
    targetCtx.closePath();
    targetCtx.fillStyle = 'rgba(70, 185, 172, 0.24)';
    targetCtx.fill();
    targetCtx.restore();

    // Clipped negative fill (coral below 0)
    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.rect(padL, yZero, plotW, Math.max(0, H - padB - yZero));
    targetCtx.clip();
    targetCtx.beginPath();
    targetCtx.moveTo(xFor(0), yZero);
    for (let i = 0; i < nW; i++) targetCtx.lineTo(xFor(i), yFor(distSeries[i]));
    targetCtx.lineTo(xFor(nW - 1), yZero);
    targetCtx.closePath();
    targetCtx.fillStyle = 'rgba(211, 101, 102, 0.24)';
    targetCtx.fill();
    targetCtx.restore();

    // Line segments colored teal above 0, coral below 0
    for (let i = 1; i < nW; i++) {
      const x0 = xFor(i - 1), y0 = yFor(distSeries[i - 1]);
      const x1 = xFor(i), y1 = yFor(distSeries[i]);
      const v0 = distSeries[i - 1], v1 = distSeries[i];
      targetCtx.lineWidth = 2.6;
      targetCtx.lineCap = 'round';
      if ((v0 >= 0 && v1 >= 0) || (v0 < 0 && v1 < 0)) {
        targetCtx.strokeStyle = (v0 >= 0 && v1 >= 0) ? '#46b9ac' : '#d36566';
        targetCtx.beginPath();
        targetCtx.moveTo(x0, y0);
        targetCtx.lineTo(x1, y1);
        targetCtx.stroke();
      } else {
        const tCross = Math.abs(v0) / Math.max(1e-6, Math.abs(v0 - v1));
        const xm = x0 + (x1 - x0) * tCross;
        targetCtx.strokeStyle = v0 >= 0 ? '#46b9ac' : '#d36566';
        targetCtx.beginPath(); targetCtx.moveTo(x0, y0); targetCtx.lineTo(xm, yZero); targetCtx.stroke();
        targetCtx.strokeStyle = v1 >= 0 ? '#46b9ac' : '#d36566';
        targetCtx.beginPath(); targetCtx.moveTo(xm, yZero); targetCtx.lineTo(x1, y1); targetCtx.stroke();
      }
    }

    // Highlight endpoint dot
    const lastV = distSeries[nW - 1];
    targetCtx.fillStyle = lastV >= 0 ? '#46b9ac' : '#d36566';
    targetCtx.beginPath();
    targetCtx.arc(xFor(nW - 1), yFor(lastV), 4.8, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.strokeStyle = '#1b1d22';
    targetCtx.lineWidth = 1.6;
    targetCtx.stroke();
  }

  // Compute scoped player statistics for Year or Semester views
  function computePlayerScopedData(pIdx, scopeKey) {
    const isSem = isSemesterPeriod(scopeKey);
    const subsetWeeks = [];
    const globalIndices = [];
    for (let w = 0; w < ALL_WEEKS.length; w++) {
      const sem = ALL_WEEKS[w][1];
      if ((isSem && sem === scopeKey) || (!isSem && sem.endsWith(scopeKey))) {
        subsetWeeks.push(ALL_WEEKS[w]);
        globalIndices.push(w);
      }
    }
    const tl = buildTimeline(subsetWeeks, PLAYERS, 'pts');
    const nW = tl.numWeeks;
    let pts = 0, w = 0, l = 0, d = 0, t = 0, top8Weeks = 0;
    const distSeries = new Float64Array(nW);
    const weekDates = [];
    const weekLog = [];

    for (let wi = 0; wi < nW; wi++) {
      const [dtStr, , entries] = subsetWeeks[wi];
      weekDates.push(dtStr);
      const cumSc = tl.cumScores[wi][pIdx];
      const cut8 = tl.weekTop8Cut[wi];
      const wkRank = tl.weekRanks[wi][pIdx];
      distSeries[wi] = cumSc - cut8;
      if (wkRank <= 8) top8Weeks++;

      let gPts = 0, gW = 0, gL = 0, gD = 0, played = false;
      for (let i = 0; i < entries.length; i++) {
        if (entries[i][0] === pIdx) {
          played = true;
          gPts += entries[i][1] || 0;
          gW += entries[i][2] || 0;
          gL += entries[i][3] || 0;
          gD += entries[i][4] || 0;
        }
      }
      if (played) {
        pts += gPts; w += gW; l += gL; d += gD; t += 1;
        weekLog.push({
          date: dtStr,
          rank: wkRank,
          gain: gPts,
          cum: cumSc,
          w: gW, l: gL, d: gD,
          margin: cumSc - cut8
        });
      }
    }

    const m = w + l + d;
    const wl = w + l;
    let wr = 0, sd = 0;
    if (wl > 0) {
      const pHat = w / wl;
      wr = round1(100 * pHat);
      sd = round1(100 * Math.sqrt(pHat * (1 - pHat) / wl));
    }
    const avg = t > 0 ? round1(pts / t) : 0;
    const finalRank = nW > 0 ? tl.weekRanks[nW - 1][pIdx] : 999;
    const cut8Final = nW > 0 ? tl.weekTop8Cut[nW - 1] : 0;

    // Find 9th place score at final week of semester
    let ninthPts = 0;
    if (nW > 0) {
      const lastRanks = tl.weekRanks[nW - 1];
      for (let i = 0; i < PLAYERS.length; i++) {
        if (lastRanks[i] === 9) { ninthPts = tl.cumScores[nW - 1][i]; break; }
      }
    }

    const gMin = globalIndices.length > 0 ? globalIndices[0] : 0;
    const gMax = globalIndices.length > 0 ? globalIndices[globalIndices.length - 1] : 0;
    const roll5Subset = (PLAYERS[pIdx].roll5 || []).filter(pt => pt[0] >= gMin && pt[0] <= gMax);

    return {
      scopeKey, isSem, nW, pts, w, l, d, m, t, wr, sd, avg,
      rank: finalRank, top8Weeks, cut8Final, ninthPts,
      distSeries, weekDates, weekLog,
      gMin, gMax, roll5Subset
    };
  }

  function populateModalPeriodSelects(pIdx) {
    const p = PLAYERS[pIdx];
    const { years, sems } = getAvailablePeriods();
    const semTournMap = new Map((p.sems || []).map(s => [s[0], s[3]]));
    const yearTournMap = new Map();
    for (const s of (p.sems || [])) {
      const y = s[0].slice(-4);
      yearTournMap.set(y, (yearTournMap.get(y) || 0) + s[3]);
    }

    // Newest first so recent years & semesters are right at top
    modalYearSelect.innerHTML = years.slice().reverse().map(y => {
      const cnt = yearTournMap.get(y) || 0;
      return `<option value="${y}">Ano ${y}${cnt > 0 ? ` (${cnt}t)` : ' (—)'}</option>`;
    }).join('');
    if (years.includes(state.modalYearKey)) {
      modalYearSelect.value = state.modalYearKey;
    }

    modalSemSelect.innerHTML = sems.slice().reverse().map(s => {
      const cnt = semTournMap.get(s) || 0;
      return `<option value="${s}">${s}${cnt > 0 ? ` (${cnt}t)` : ' (—)'}</option>`;
    }).join('');
    if (sems.includes(state.modalSemKey)) {
      modalSemSelect.value = state.modalSemKey;
    }
  }

  function renderPlayerModal() {
    if (state.selectedPlayerIdx === null) return;
    const pIdx = state.selectedPlayerIdx;
    const p = PLAYERS[pIdx];
    const scope = state.modalScope;
    const { years } = getAvailablePeriods();
    const spanLabel = years.length >= 2 ? `${years[0]}–${years[years.length - 1]}` : (years[0] || '');

    modalPlayerName.textContent = p.name;

    // Update scope pills & dropdown values + active highlight (never rebuild select innerHTML here so dropdowns stay smooth)
    scopeBtnAll.textContent = `🌐 Geral (${spanLabel})`;
    scopeBtnAll.classList.toggle('active', scope === 'all');
    scopeGroupYear.classList.toggle('active', scope === 'year');
    scopeGroupSem.classList.toggle('active', scope === 'sem');
    if (modalYearSelect.value !== state.modalYearKey) modalYearSelect.value = state.modalYearKey;
    if (modalSemSelect.value !== state.modalSemKey) modalSemSelect.value = state.modalSemKey;

    // Reset accent classes on stat values/subs
    mPts.className = 'stat-value';
    mRecord.className = 'stat-value';
    mRank.className = 'stat-sub';
    mTop8Weeks.className = 'stat-sub';

    const dpr = window.devicePixelRatio || 1;
    const rect = distCanvas.getBoundingClientRect();
    const cw = Math.max(260, Math.round(rect.width));
    const ch = Math.max(135, Math.round(rect.height));
    distCanvas.width = cw * dpr;
    distCanvas.height = ch * dpr;
    const dCtx = distCanvas.getContext('2d');
    dCtx.scale(dpr, dpr);

    const mLast5Title = document.getElementById('mLast5Title');
    const mDistLegend = document.getElementById('mDistLegend');

    if (scope === 'all') {
      const rank = finalRanks[pIdx];
      mCard1Label.textContent = 'Pontuação Final';
      mPts.textContent = `${fmtInt(p.pts)} pts`;
      mRank.textContent = `${rank}º colocado`;

      mCampLabel.textContent = `Campanha (${p.m} partidas)`;
      mRecord.textContent = `${p.w}V - ${p.l}D - ${p.d}E`;
      mTop8Weeks.textContent = `${p.top8} de ${FULL_NUM_WEEKS} semanas no Top 8`;

      mCard3Label.textContent = 'Winrate';
      mWinrate.textContent = `${fmtNum(p.wr, 1)}% ± ${fmtNum(p.sd, 1)}%`;
      mWinrateSub.textContent = 'Desvio padrão entre jogos';

      mCard4Label.textContent = 'Torneios';
      mTournaments.textContent = `${p.t} ${p.t === 1 ? 'torneio' : 'torneios'}`;
      mAvgPts.textContent = `Média: ${fmtNum(p.avg, 1)} pts/torneio`;

      const roll5 = p.roll5 || [];
      mLast5Title.textContent = `Tendência de Winrate (${spanLabel})`;
      const curWr = roll5.length > 0 ? roll5[roll5.length - 1][1] : 0;
      mDistLegend.textContent = `Atual (últ. 5): ${fmtNum(curWr, 1)}%`;
      drawLast5Chart(dCtx, cw, ch, roll5, 0, Math.max(1, FULL_TL.numWeeks - 1), true);

      const semRows = p.sems || [];
      mHistoryTitle.textContent = 'Desempenho Semestre a Semestre';
      mHistoryCount.textContent = `${semRows.length} ${semRows.length === 1 ? 'semestre' : 'semestres'} disputados`;
      mHistoryHead.className = 'sem-table-head';
      mHistoryHead.innerHTML = `
        <span>Semestre</span>
        <span style="text-align:center;">Pos.</span>
        <span style="text-align:right;">Pontos</span>
        <span style="text-align:center;">Torneios</span>
        <span style="text-align:center;">Winrate</span>
        <span style="text-align:right;">Méd./Torn.</span>
      `;
      mHistoryList.innerHTML = semRows.map(s => {
        const [sem, sRank, sPts, sT, sTot, sWr, sSd, sAvg] = s;
        const wrStr = `${fmtNum(sWr, 1)}% (±${fmtNum(sSd, 1)}%)`;
        return `
          <div class="history-row clickable ${sRank <= 8 ? 'in-top8' : ''}" data-jump-sem="${sem}" title="Clique para ver a luta pelo Top 8 em ${sem}">
            <span class="h-sem">${sem}</span>
            <span class="h-rank ${sRank <= 8 ? 'top8' : ''}">${sRank}º</span>
            <span class="h-pts">${fmtInt(sPts)}</span>
            <span class="h-torneios">${sT}/${sTot}</span>
            <span class="h-wr">${wrStr}</span>
            <span class="h-avg">${fmtNum(sAvg, 1)}</span>
          </div>
        `;
      }).join('');
    } else if (scope === 'year') {
      const yrData = computePlayerScopedData(pIdx, state.modalYearKey);
      mCard1Label.textContent = `Pontuação em ${yrData.scopeKey}`;
      mPts.textContent = `${fmtInt(yrData.pts)} pts`;
      mRank.textContent = yrData.t > 0 ? `${yrData.rank}º colocado no ano` : 'Não jogou neste ano';

      mCampLabel.textContent = `Campanha em ${yrData.scopeKey} (${yrData.m} part.)`;
      mRecord.textContent = `${yrData.w}V - ${yrData.l}D - ${yrData.d}E`;
      mTop8Weeks.textContent = `${yrData.t} de ${yrData.nW} torneios disputados no ano`;

      mCard3Label.textContent = `Winrate (${yrData.scopeKey})`;
      mWinrate.textContent = yrData.m > 0 ? `${fmtNum(yrData.wr, 1)}% ± ${fmtNum(yrData.sd, 1)}%` : '—';
      mWinrateSub.textContent = 'Desvio padrão entre jogos no ano';

      mCard4Label.textContent = `Torneios (${yrData.scopeKey})`;
      mTournaments.textContent = `${yrData.t} ${yrData.t === 1 ? 'torneio' : 'torneios'}`;
      mAvgPts.textContent = `Média: ${fmtNum(yrData.avg, 1)} pts/torneio`;

      mLast5Title.textContent = `Tendência de Winrate (${yrData.scopeKey})`;
      const curWr = yrData.roll5Subset.length > 0 ? yrData.roll5Subset[yrData.roll5Subset.length - 1][1] : 0;
      mDistLegend.textContent = yrData.roll5Subset.length > 0 ? `Último no ano (últ. 5): ${fmtNum(curWr, 1)}%` : 'Sem registros';
      drawLast5Chart(dCtx, cw, ch, yrData.roll5Subset, yrData.gMin, yrData.gMax, false);

      const semRows = (p.sems || []).filter(s => s[0].endsWith(yrData.scopeKey));
      mHistoryTitle.textContent = `Semestres de ${yrData.scopeKey}`;
      mHistoryCount.textContent = `${semRows.length} ${semRows.length === 1 ? 'semestre' : 'semestres'}`;
      mHistoryHead.className = 'sem-table-head';
      mHistoryHead.innerHTML = `
        <span>Semestre</span>
        <span style="text-align:center;">Pos.</span>
        <span style="text-align:right;">Pontos</span>
        <span style="text-align:center;">Torneios</span>
        <span style="text-align:center;">Winrate</span>
        <span style="text-align:right;">Méd./Torn.</span>
      `;
      mHistoryList.innerHTML = semRows.length === 0
        ? '<div class="history-row"><span style="grid-column:1/-1;text-align:center;color:#9ca3af;">Nenhuma participação registrada neste ano</span></div>'
        : semRows.map(s => {
            const [sem, sRank, sPts, sT, sTot, sWr, sSd, sAvg] = s;
            const wrStr = `${fmtNum(sWr, 1)}% (±${fmtNum(sSd, 1)}%)`;
            return `
              <div class="history-row clickable ${sRank <= 8 ? 'in-top8' : ''}" data-jump-sem="${sem}" title="Clique para ver a luta pelo Top 8 em ${sem}">
                <span class="h-sem">${sem}</span>
                <span class="h-rank ${sRank <= 8 ? 'top8' : ''}">${sRank}º</span>
                <span class="h-pts">${fmtInt(sPts)}</span>
                <span class="h-torneios">${sT}/${sTot}</span>
                <span class="h-wr">${wrStr}</span>
                <span class="h-avg">${fmtNum(sAvg, 1)}</span>
              </div>
            `;
          }).join('');
    } else {
      // Semester view — focused on the Top 8 fight!
      const sData = computePlayerScopedData(pIdx, state.modalSemKey);
      const inTop8 = sData.t > 0 && sData.rank <= 8;
      const marginVs8 = sData.pts - sData.cut8Final;
      const marginVs9 = sData.pts - sData.ninthPts;

      mCard1Label.textContent = `Ranking ${sData.scopeKey}`;
      mPts.textContent = sData.t > 0 ? `${sData.rank}º · ${fmtInt(sData.pts)} pts` : '0 pts';
      if (sData.t === 0) {
        mRank.textContent = 'Não disputou este semestre';
      } else if (inTop8) {
        mRank.textContent = '✅ Na Zona do Top 8';
        mRank.classList.add('top8-in');
      } else {
        mRank.textContent = '❌ Fora do Top 8';
        mRank.classList.add('top8-out');
      }

      mCampLabel.textContent = 'Margem p/ Corte Top 8';
      if (sData.t === 0) {
        mRecord.textContent = `-${fmtInt(sData.cut8Final)} pts`;
        mRecord.classList.add('pos-down');
        mTop8Weeks.textContent = `Corte #8 atual: ${fmtInt(sData.cut8Final)} pts`;
      } else if (inTop8) {
        mRecord.textContent = `+${fmtInt(marginVs9)} pts`;
        mRecord.classList.add('pos-up');
        mTop8Weeks.textContent = `Acima do #9 (${fmtInt(sData.ninthPts)} pts) · #8 tem ${fmtInt(sData.cut8Final)} pts`;
      } else {
        mRecord.textContent = `-${fmtInt(Math.abs(marginVs8))} pts`;
        mRecord.classList.add('pos-down');
        mTop8Weeks.textContent = `Atrás do #8 (Corte Top 8: ${fmtInt(sData.cut8Final)} pts)`;
      }

      mCard3Label.textContent = `Permanência no Top 8 (${sData.scopeKey})`;
      mWinrate.textContent = `${sData.top8Weeks} de ${sData.nW} sem.`;
      mWinrateSub.textContent = `Campanha: ${sData.w}V - ${sData.l}D - ${sData.d}E (${sData.m} part.)`;

      mCard4Label.textContent = `Winrate & Presenças (${sData.scopeKey})`;
      mTournaments.textContent = sData.m > 0 ? `${fmtNum(sData.wr, 1)}% ± ${fmtNum(sData.sd, 1)}%` : '—';
      mAvgPts.textContent = `${sData.t}/${sData.nW} torn. · Média ${fmtNum(sData.avg, 1)} pts/t`;

      mLast5Title.textContent = `Luta pelo Top 8 — Distância para o Corte (${sData.scopeKey})`;
      mDistLegend.textContent = marginVs8 >= 0
        ? `Atual: +${fmtInt(marginVs8)} pts vs #8`
        : `Atual: -${fmtInt(Math.abs(marginVs8))} pts vs #8`;
      drawTop8DistChart(dCtx, cw, ch, sData.distSeries, sData.weekDates);

      mHistoryTitle.textContent = `Etapa a Etapa em ${sData.scopeKey}`;
      mHistoryCount.textContent = `${sData.weekLog.length} de ${sData.nW} etapas jogadas`;
      mHistoryHead.className = 'sem-table-head week-mode';
      mHistoryHead.innerHTML = `
        <span>Data</span>
        <span style="text-align:center;">Pos.</span>
        <span style="text-align:right;">+Pts</span>
        <span style="text-align:right;">Acum.</span>
        <span style="text-align:center;">V-D-E</span>
        <span style="text-align:right;">vs #8</span>
      `;
      const revLog = sData.weekLog.slice().reverse();
      mHistoryList.innerHTML = revLog.length === 0
        ? '<div class="history-row week-mode"><span style="grid-column:1/-1;text-align:center;color:#9ca3af;">Nenhuma etapa disputada neste semestre</span></div>'
        : revLog.map(wk => {
            const mCls = wk.margin > 0 ? 'h-margin-in' : (wk.margin === 0 ? 'h-margin-cut' : 'h-margin-out');
            const mTxt = wk.margin > 0 ? `+${wk.margin} pts` : (wk.margin === 0 ? '0 (Corte)' : `${wk.margin} pts`);
            return `
              <div class="history-row week-mode ${wk.rank <= 8 ? 'in-top8' : ''}">
                <span class="h-sem">${wk.date}</span>
                <span class="h-rank ${wk.rank <= 8 ? 'top8' : ''}">${wk.rank}º</span>
                <span class="h-avg">+${wk.gain}</span>
                <span class="h-pts">${fmtInt(wk.cum)}</span>
                <span class="h-torneios">${wk.w}-${wk.l}-${wk.d}</span>
                <span class="${mCls}">${mTxt}</span>
              </div>
            `;
          }).join('');
    }
  }

  // Player Detail Modal open/close
  function openPlayerModal(pIdx, forcedScope = null) {
    if (pIdx < 0 || pIdx >= PLAYERS.length) return;
    if (compareModal.classList.contains('open')) compareModal.classList.remove('open');
    state.selectedPlayerIdx = pIdx;
    const p = PLAYERS[pIdx];
    const { years, sems } = getAvailablePeriods();
    const latestSem = sems[sems.length - 1] || LIVE_CONFIG.semester;
    const latestYear = years[years.length - 1] || latestSem.slice(-4);
    const pSems = p.sems || [];
    const pLastSem = pSems.length > 0 ? pSems[pSems.length - 1][0] : latestSem;

    if (isSemesterPeriod(state.period)) {
      state.modalSemKey = state.period;
      state.modalYearKey = state.period.slice(-4);
      state.modalScope = forcedScope || 'sem';
    } else if (/^\d{4}$/.test(state.period)) {
      state.modalYearKey = state.period;
      const semInYear = pSems.filter(s => s[0].endsWith(state.period));
      const anySemInYear = sems.filter(s => s.endsWith(state.period));
      state.modalSemKey = semInYear.length > 0
        ? semInYear[semInYear.length - 1][0]
        : (anySemInYear[anySemInYear.length - 1] || latestSem);
      state.modalScope = forcedScope || 'year';
    } else {
      state.modalSemKey = pLastSem;
      state.modalYearKey = pLastSem.slice(-4) || latestYear;
      state.modalScope = forcedScope || 'all';
    }

    closeModalPlayerSearch();
    populateModalPeriodSelects(pIdx);
    lockBodyScroll();
    playerModal.classList.add('open');
    const modalBodyEl = playerModal.querySelector('.modal-body');
    if (modalBodyEl) modalBodyEl.scrollTop = 0;

    renderPlayerModal();
    syncBrowserUrl();
  }

  scopeBtnAll.addEventListener('click', () => {
    if (state.modalScope === 'all') return;
    state.modalScope = 'all';
    renderPlayerModal();
  });
  scopeBtnYear.addEventListener('click', () => {
    state.modalScope = 'year';
    renderPlayerModal();
  });
  scopeBtnSem.addEventListener('click', () => {
    state.modalScope = 'sem';
    renderPlayerModal();
  });
  scopeGroupYear.addEventListener('click', (e) => {
    if (e.target === modalYearSelect) return;
    if (state.modalScope !== 'year') {
      state.modalScope = 'year';
      renderPlayerModal();
    }
  });
  scopeGroupSem.addEventListener('click', (e) => {
    if (e.target === modalSemSelect) return;
    if (state.modalScope !== 'sem') {
      state.modalScope = 'sem';
      renderPlayerModal();
    }
  });
  modalYearSelect.addEventListener('focus', () => {
    if (state.modalScope !== 'year') {
      state.modalScope = 'year';
      renderPlayerModal();
    }
  });
  modalSemSelect.addEventListener('focus', () => {
    if (state.modalScope !== 'sem') {
      state.modalScope = 'sem';
      renderPlayerModal();
    }
  });
  modalYearSelect.addEventListener('change', (e) => {
    state.modalYearKey = e.target.value;
    state.modalScope = 'year';
    renderPlayerModal();
  });
  modalSemSelect.addEventListener('change', (e) => {
    state.modalSemKey = e.target.value;
    state.modalYearKey = state.modalSemKey.slice(-4);
    state.modalScope = 'sem';
    renderPlayerModal();
  });

  mHistoryList.addEventListener('click', (e) => {
    const row = e.target.closest('.history-row[data-jump-sem]');
    if (!row) return;
    const sem = row.dataset.jumpSem;
    if (isSemesterPeriod(sem)) {
      state.modalSemKey = sem;
      state.modalYearKey = sem.slice(-4);
      state.modalScope = 'sem';
      renderPlayerModal();
    }
  });

  // Click player name inside Player Modal -> inline search to switch players
  function renderModalSearchDropdown(query) {
    const q = normName(query);
    const matches = sortedPlayersFinal.filter(p => !q || normName(p.name).includes(q)).slice(0, 25);
    if (matches.length === 0) {
      modalSearchDropdown.innerHTML = '<div class="search-item"><span class="meta">Nenhum jogador encontrado</span></div>';
    } else {
      modalSearchDropdown.innerHTML = matches.map(p => `
        <div class="search-item" data-mpidx="${p.idx}">
          <span><strong>#${p.finalRank}</strong> ${p.name}</span>
          <span class="meta">${fmtInt(p.pts)} pts · ${p.t} torn.</span>
        </div>
      `).join('');
    }
    modalSearchDropdown.classList.add('open');
  }

  function openModalPlayerSearch() {
    modalTitleSwitcher.classList.add('searching');
    modalPlayerSearch.value = '';
    renderModalSearchDropdown('');
    modalPlayerSearch.focus();
  }

  function closeModalPlayerSearch() {
    modalTitleSwitcher.classList.remove('searching');
    modalSearchDropdown.classList.remove('open');
    modalPlayerSearch.value = '';
  }

  function switchModalToPlayer(newIdx) {
    closeModalPlayerSearch();
    if (newIdx < 0 || newIdx >= PLAYERS.length) return;
    // Preserve active scope (Geral / Ano / Semestre) and chosen year/semester keys!
    state.selectedPlayerIdx = newIdx;
    populateModalPeriodSelects(newIdx);
    const modalBodyEl = playerModal.querySelector('.modal-body');
    if (modalBodyEl) modalBodyEl.scrollTop = 0;
    renderPlayerModal();
    syncBrowserUrl();
  }

  modalPlayerTrigger.addEventListener('click', openModalPlayerSearch);
  modalPlayerSearch.addEventListener('input', () => renderModalSearchDropdown(modalPlayerSearch.value));
  modalPlayerSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeModalPlayerSearch();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const first = modalSearchDropdown.querySelector('.search-item[data-mpidx]');
      if (first) switchModalToPlayer(parseInt(first.dataset.mpidx, 10));
    }
  });
  modalSearchDropdown.addEventListener('click', (e) => {
    const item = e.target.closest('.search-item[data-mpidx]');
    if (item) switchModalToPlayer(parseInt(item.dataset.mpidx, 10));
  });
  document.addEventListener('click', (e) => {
    if (modalTitleSwitcher.classList.contains('searching') && !e.target.closest('#modalTitleSwitcher')) {
      closeModalPlayerSearch();
    }
  });

  function closePlayerModal() {
    closeModalPlayerSearch();
    playerModal.classList.remove('open');
    state.selectedPlayerIdx = null;
    unlockBodyScrollIfNoModal();
    syncBrowserUrl();
  }

  modalCloseBtn.addEventListener('click', closePlayerModal);
  playerModal.addEventListener('click', (e) => { if (e.target === playerModal) closePlayerModal(); });
  modalShareBtn.addEventListener('click', () => {
    if (state.selectedPlayerIdx === null) return;
    const p = PLAYERS[state.selectedPlayerIdx];
    copyTextToClipboard(buildShareUrl({ jogador: p.name }), `🔗 Link da ficha de ${p.name} copiado!`);
  });
  modalCompareBtn.addEventListener('click', () => {
    if (state.selectedPlayerIdx === null) return;
    const idxA = state.selectedPlayerIdx;
    const other = sortedPlayersFinal.find(x => x.idx !== idxA);
    const idxB = other ? other.idx : idxA;
    openCompareModal(idxA, idxB);
  });

  // Export Player Card PNG
  modalPngBtn.addEventListener('click', () => {
    if (state.selectedPlayerIdx === null) return;
    const pIdx = state.selectedPlayerIdx;
    const p = PLAYERS[pIdx];
    const rank = finalRanks[pIdx];
    const semRows = p.sems || [];
    const { years } = getAvailablePeriods();
    const spanLabel = years.length >= 2 ? `${years[0]}–${years[years.length - 1]}` : (years[0] || '');

    const W = 900;
    const headerH = 74;
    const cardsH = 210;
    const chartH = 230;
    const tableHeaderH = 66;
    const rowH = 30;
    const H = headerH + cardsH + chartH + tableHeaderH + semRows.length * rowH + 36;

    const c = document.createElement('canvas');
    c.width = W * 2;
    c.height = H * 2;
    const g = c.getContext('2d');
    g.scale(2, 2);

    g.fillStyle = '#1e2025';
    g.fillRect(0, 0, W, H);

    g.fillStyle = '#25262b';
    g.fillRect(0, 0, W, headerH);
    g.fillStyle = '#ffffff';
    g.font = '800 28px Inter, system-ui, sans-serif';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(p.name, 28, headerH / 2);

    g.fillStyle = '#94a3b8';
    g.font = '600 13px Inter, system-ui, sans-serif';
    g.textAlign = 'right';
    g.fillText(`Ranking Modern Inside · ${spanLabel} (${RAW_DATA.meta.lastDate})`, W - 28, headerH / 2);

    const cards = [
      { label: 'PONTUAÇÃO FINAL', val: `${fmtInt(p.pts)} pts`, sub: `${rank}º colocado` },
      { label: `CAMPANHA (${p.m} PARTIDAS)`, val: `${p.w}V - ${p.l}D - ${p.d}E`, sub: `${p.top8} de ${FULL_NUM_WEEKS} semanas no Top 8` },
      {
        label: 'WINRATE',
        val: p.sd !== null ? `${fmtNum(p.wr, 1)}% ± ${fmtNum(p.sd, 1)}%` : `${fmtNum(p.wr, 1)}%`,
        sub: p.sd !== null ? 'Desvio padrão entre jogos' : 'Apenas 1 torneio registrado'
      },
      { label: 'TORNEIOS', val: `${p.t} ${p.t === 1 ? 'torneio' : 'torneios'}`, sub: `Média: ${fmtNum(p.avg, 1)} pts/torneio` }
    ];

    const cw = (W - 56 - 16) / 2;
    const ch = 88;
    cards.forEach((cd, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 28 + col * (cw + 16);
      const y = headerH + 18 + row * (ch + 14);

      g.fillStyle = '#25262b';
      g.strokeStyle = '#383b45';
      g.lineWidth = 1;
      g.beginPath();
      g.roundRect(x, y, cw, ch, 12);
      g.fill();
      g.stroke();

      g.fillStyle = '#94a3b8';
      g.font = '700 11px Inter, system-ui, sans-serif';
      g.textAlign = 'left';
      g.fillText(cd.label, x + 16, y + 22);

      g.fillStyle = '#ffffff';
      g.font = '800 24px Inter, system-ui, sans-serif';
      g.fillText(cd.val, x + 16, y + 50);

      g.fillStyle = '#93c5fd';
      g.font = '600 13px Inter, system-ui, sans-serif';
      g.fillText(cd.sub, x + 16, y + 73);
    });

    const roll5 = p.roll5 || [];
    const chartTop = headerH + cardsH + 14;
    g.fillStyle = '#cbd5e1';
    g.font = '700 14px Inter, system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(`Tendência de Winrate (${spanLabel})`, 28, chartTop + 8);

    const offChart = document.createElement('canvas');
    offChart.width = (W - 56) * 2;
    offChart.height = 180 * 2;
    const oc = offChart.getContext('2d');
    oc.scale(2, 2);
    drawLast5Chart(oc, W - 56, 180, roll5);
    g.drawImage(offChart, 28, chartTop + 24, W - 56, 180);

    const histTop = chartTop + chartH;
    g.fillStyle = '#cbd5e1';
    g.font = '700 14px Inter, system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(`Desempenho Semestre a Semestre (${semRows.length} ${semRows.length === 1 ? 'semestre' : 'semestres'})`, 28, histTop + 14);

    const colY = histTop + 42;
    g.fillStyle = '#94a3b8';
    g.font = '700 11px Inter, system-ui, sans-serif';
    g.textAlign = 'left'; g.fillText('SEMESTRE', 36, colY);
    g.textAlign = 'center'; g.fillText('POSIÇÃO', 180, colY);
    g.textAlign = 'right'; g.fillText('PONTOS', 310, colY);
    g.textAlign = 'center'; g.fillText('TORNEIOS', 430, colY);
    g.fillText('WINRATE', 625, colY);
    g.textAlign = 'right'; g.fillText('MÉD./TORNEIO', W - 36, colY);

    g.strokeStyle = '#24324d';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(28, colY + 12);
    g.lineTo(W - 28, colY + 12);
    g.stroke();

    semRows.forEach((s, idx) => {
      const [sem, sRank, sPts, sT, sTot, sWr, sSd, sAvg] = s;
      const ry = histTop + tableHeaderH + idx * rowH;
      if (sRank <= 8) {
        g.fillStyle = 'rgba(245, 158, 11, 0.08)';
        g.fillRect(28, ry - 12, W - 56, rowH - 2);
      }
      g.font = '700 13px Inter, system-ui, sans-serif';
      g.fillStyle = '#e2e8f0'; g.textAlign = 'left'; g.fillText(sem, 36, ry + 3);
      g.fillStyle = sRank <= 8 ? '#fbbf24' : '#94a3b8'; g.font = '800 13px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(`${sRank}º`, 180, ry + 3);
      g.fillStyle = '#f8fafc'; g.font = '700 13px Inter, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText(fmtInt(sPts), 310, ry + 3);
      g.fillStyle = '#cbd5e1'; g.font = '600 13px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(`${sT}/${sTot}`, 430, ry + 3);
      g.fillStyle = '#93c5fd';
      const wrStr = sSd !== null && sSd !== undefined ? `${fmtNum(sWr, 1)}% (±${fmtNum(sSd, 1)}%)` : `${fmtNum(sWr, 1)}%`;
      g.fillText(wrStr, 625, ry + 3);
      g.fillStyle = '#2dd4bf'; g.font = '700 13px Inter, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText(fmtNum(sAvg, 1), W - 36, ry + 3);
    });

    const safeName = normName(p.name).replace(/[^a-z0-9]+/g, '_');
    saveCanvasAsPng(
      c,
      `ficha_${safeName}.png`,
      `Ficha Modern — ${p.name}`,
      `📷 Ficha de ${p.name} salva!`
    );
  });

  // =========================================================================
  // Compare 2 Players (1v1) Modal
  // =========================================================================
  function populateCompareSelects() {
    const htmlOpts = sortedPlayersFinal.map(p =>
      `<option value="${p.idx}">#${p.finalRank} ${p.name} (${fmtInt(p.pts)} pts)</option>`
    ).join('');
    compareSelectA.innerHTML = htmlOpts;
    compareSelectB.innerHTML = htmlOpts;
    if (sortedPlayersFinal.length >= 2) {
      if (state.compareAIdx === null || state.compareAIdx < 0 || state.compareAIdx >= PLAYERS.length) state.compareAIdx = sortedPlayersFinal[0].idx;
      if (state.compareBIdx === null || state.compareBIdx < 0 || state.compareBIdx >= PLAYERS.length || state.compareBIdx === state.compareAIdx) {
        const alt = sortedPlayersFinal.find(x => x.idx !== state.compareAIdx);
        state.compareBIdx = alt ? alt.idx : state.compareAIdx;
      }
      compareSelectA.value = String(state.compareAIdx);
      compareSelectB.value = String(state.compareBIdx);
    }
  }

  function drawCompareChart(targetCtx, W, H, pAIdx, pBIdx, mode) {
    targetCtx.clearRect(0, 0, W, H);
    targetCtx.fillStyle = '#1b1d22';
    targetCtx.fillRect(0, 0, W, H);

    const pA = PLAYERS[pAIdx];
    const pB = PLAYERS[pBIdx];
    const padL = 48, padR = 16, padT = 18, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const nW = FULL_TL.numWeeks;
    const xFor = (wIdx) => padL + (wIdx / Math.max(1, nW - 1)) * plotW;

    const colorA = '#46b9ac';
    const colorB = '#dba74e';

    // Year markers
    targetCtx.fillStyle = '#64748b';
    targetCtx.font = '600 10px Inter, system-ui, sans-serif';
    targetCtx.textAlign = 'center';
    targetCtx.textBaseline = 'top';
    Object.keys(FULL_TL.yearStartIdx).sort().forEach(yr => {
      const x = xFor(FULL_TL.yearStartIdx[yr]);
      targetCtx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
      targetCtx.lineWidth = 1;
      targetCtx.beginPath();
      targetCtx.moveTo(x, padT);
      targetCtx.lineTo(x, H - padB);
      targetCtx.stroke();
      targetCtx.fillText(`20${yr}`, x, H - 18);
    });

    if (mode === 'pts') {
      const maxPts = Math.max(10, pA.pts, pB.pts);
      const yStep = maxPts <= 100 ? 25 : maxPts <= 400 ? 100 : maxPts <= 1000 ? 200 : 500;
      const yMax = Math.ceil(maxPts / yStep) * yStep;
      const yFor = (v) => padT + (1 - Math.max(0, Math.min(yMax, v)) / yMax) * plotH;

      for (let tick = 0; tick <= yMax; tick += yStep) {
        const y = yFor(tick);
        targetCtx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        targetCtx.lineWidth = 1;
        targetCtx.beginPath();
        targetCtx.moveTo(padL, y);
        targetCtx.lineTo(W - padR, y);
        targetCtx.stroke();
        targetCtx.fillStyle = '#64748b';
        targetCtx.font = '600 10px Inter, system-ui, sans-serif';
        targetCtx.textAlign = 'right';
        targetCtx.textBaseline = 'middle';
        targetCtx.fillText(fmtInt(tick), padL - 6, y);
      }

      const drawSeries = (pIdx, strokeColor) => {
        targetCtx.beginPath();
        for (let w = 0; w < nW; w++) {
          const x = xFor(w);
          const y = yFor(FULL_TL.cumScores[w][pIdx]);
          if (w === 0) targetCtx.moveTo(x, y);
          else targetCtx.lineTo(x, y);
        }
        targetCtx.strokeStyle = strokeColor;
        targetCtx.lineWidth = 2.6;
        targetCtx.lineJoin = 'round';
        targetCtx.stroke();

        const lx = xFor(nW - 1);
        const ly = yFor(FULL_TL.cumScores[nW - 1][pIdx]);
        targetCtx.fillStyle = strokeColor;
        targetCtx.beginPath();
        targetCtx.arc(lx, ly, 4, 0, Math.PI * 2);
        targetCtx.fill();
      };

      drawSeries(pBIdx, colorB);
      drawSeries(pAIdx, colorA);
    } else {
      const yFor = (v) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * plotH;
      [0, 50, 100].forEach(val => {
        const y = yFor(val);
        targetCtx.strokeStyle = val === 50 ? 'rgba(245, 158, 11, 0.45)' : 'rgba(148, 163, 184, 0.14)';
        targetCtx.lineWidth = val === 50 ? 1.2 : 1;
        if (val === 50) targetCtx.setLineDash([5, 4]);
        targetCtx.beginPath();
        targetCtx.moveTo(padL, y);
        targetCtx.lineTo(W - padR, y);
        targetCtx.stroke();
        targetCtx.setLineDash([]);
        targetCtx.fillStyle = val === 50 ? '#fbbf24' : '#64748b';
        targetCtx.font = '600 10px Inter, system-ui, sans-serif';
        targetCtx.textAlign = 'right';
        targetCtx.textBaseline = 'middle';
        targetCtx.fillText(`${val}%`, padL - 6, y);
      });

      const drawTrend = (roll5, strokeColor) => {
        const pts = computeGaussianTrend(roll5 || []);
        if (pts.length === 0) return;
        if (pts.length >= 2) {
          targetCtx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const x = xFor(pts[i][0]);
            const y = yFor(pts[i][1]);
            if (i === 0) targetCtx.moveTo(x, y);
            else targetCtx.lineTo(x, y);
          }
          targetCtx.strokeStyle = strokeColor;
          targetCtx.lineWidth = 2.6;
          targetCtx.lineCap = 'round';
          targetCtx.lineJoin = 'round';
          targetCtx.stroke();
        }
        const last = pts[pts.length - 1];
        targetCtx.fillStyle = strokeColor;
        targetCtx.beginPath();
        targetCtx.arc(xFor(last[0]), yFor(last[1]), 4.2, 0, Math.PI * 2);
        targetCtx.fill();
      };

      drawTrend(pB.roll5, colorB);
      drawTrend(pA.roll5, colorA);
    }
  }

  function renderCompareModal() {
    const pA = PLAYERS[state.compareAIdx];
    const pB = PLAYERS[state.compareBIdx];
    if (!pA || !pB) return;

    const rA = finalRanks[state.compareAIdx];
    const rB = finalRanks[state.compareBIdx];

    compareHeaderNames.innerHTML = `<span class="dot-a">● ${pA.name}</span><span class="dot-b">● ${pB.name}</span>`;
    compareSemHeadA.textContent = pA.name;
    compareSemHeadB.textContent = pB.name;

    const rows = [
      { label: 'Pontuação', aText: `${fmtInt(pA.pts)} pts`, bText: `${fmtInt(pB.pts)} pts`, cmp: pA.pts - pB.pts },
      { label: 'Posição Geral', aText: `${rA}º`, bText: `${rB}º`, cmp: rB - rA },
      { label: 'Winrate', aText: `${fmtNum(pA.wr, 1)}% ± ${fmtNum(pA.sd, 1)}%`, bText: `${fmtNum(pB.wr, 1)}% ± ${fmtNum(pB.sd, 1)}%`, cmp: pA.wr - pB.wr },
      { label: 'Campanha', aText: `${pA.w}V-${pA.l}D-${pA.d}E`, bText: `${pB.w}V-${pB.l}D-${pB.d}E`, cmp: pA.w - pB.w },
      { label: 'Torneios', aText: `${pA.t} (${fmtNum(pA.avg, 1)}/t)`, bText: `${pB.t} (${fmtNum(pB.avg, 1)}/t)`, cmp: pA.t - pB.t },
      { label: 'Semanas Top 8', aText: `${pA.top8} / ${FULL_NUM_WEEKS}`, bText: `${pB.top8} / ${FULL_NUM_WEEKS}`, cmp: pA.top8 - pB.top8 }
    ];

    compareStatsList.innerHTML = rows.map(r => {
      const clsA = r.cmp > 0 ? 'win-a' : '';
      const clsB = r.cmp < 0 ? 'win-b' : '';
      return `
        <div class="compare-stat-row">
          <span class="cs-val left ${clsA}">${r.aText}</span>
          <span class="cs-label">${r.label}</span>
          <span class="cs-val right ${clsB}">${r.bText}</span>
        </div>
      `;
    }).join('');

    // Dual chart
    compareChartTitle.textContent = state.compareChartMode === 'pts'
      ? 'Evolução de Pontos Acumulados'
      : 'Tendência de Winrate (Últimos 5 Torneios)';
    compareChartTabs.querySelectorAll('.compare-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.chart === state.compareChartMode);
    });

    const dpr = window.devicePixelRatio || 1;
    const rect = compareCanvas.getBoundingClientRect();
    const cw = Math.max(260, Math.round(rect.width));
    const ch = Math.max(165, Math.round(rect.height));
    compareCanvas.width = cw * dpr;
    compareCanvas.height = ch * dpr;
    const cCtx = compareCanvas.getContext('2d');
    cCtx.scale(dpr, dpr);
    drawCompareChart(cCtx, cw, ch, state.compareAIdx, state.compareBIdx, state.compareChartMode);

    // Semester-by-semester side-by-side
    const mapA = new Map((pA.sems || []).map(s => [s[0], s]));
    const mapB = new Map((pB.sems || []).map(s => [s[0], s]));
    const { sems } = getAvailablePeriods();
    const activeSems = sems.filter(sem => mapA.has(sem) || mapB.has(sem));

    compareSemCount.textContent = `${activeSems.length} ${activeSems.length === 1 ? 'semestre' : 'semestres'}`;
    compareSemList.innerHTML = activeSems.map(sem => {
      const sA = mapA.get(sem);
      const sB = mapB.get(sem);
      const ptsA = sA ? sA[2] : -1;
      const ptsB = sB ? sB[2] : -1;
      const clsA = !sA ? 'empty' : (sB && ptsA > ptsB ? 'lead-a' : '');
      const clsB = !sB ? 'empty' : (sA && ptsB > ptsA ? 'lead-b' : '');
      const txtA = sA ? `${sA[1]}º · ${fmtInt(sA[2])} pts · ${fmtNum(sA[5], 1)}% (${sA[3]}t)` : '—';
      const txtB = sB ? `${sB[1]}º · ${fmtInt(sB[2])} pts · ${fmtNum(sB[5], 1)}% (${sB[3]}t)` : '—';
      return `
        <div class="compare-sem-row">
          <span class="h-sem">${sem}</span>
          <span class="compare-sem-cell ${clsA}">${txtA}</span>
          <span class="compare-sem-cell ${clsB}">${txtB}</span>
        </div>
      `;
    }).join('');
  }

  function openCompareModal(idxA = null, idxB = null) {
    if (playerModal.classList.contains('open')) {
      playerModal.classList.remove('open');
      state.selectedPlayerIdx = null;
    }
    if (idxA !== null && idxA >= 0 && idxA < PLAYERS.length) state.compareAIdx = idxA;
    if (idxB !== null && idxB >= 0 && idxB < PLAYERS.length) state.compareBIdx = idxB;
    populateCompareSelects();
    lockBodyScroll();
    compareModal.classList.add('open');
    const bodyEl = compareModal.querySelector('.modal-body');
    if (bodyEl) bodyEl.scrollTop = 0;
    renderCompareModal();
    syncBrowserUrl();
  }

  function closeCompareModal() {
    compareModal.classList.remove('open');
    unlockBodyScrollIfNoModal();
    syncBrowserUrl();
  }

  compareBtn.addEventListener('click', () => {
    const defA = sortedPlayersFinal[0] ? sortedPlayersFinal[0].idx : 0;
    const defB = sortedPlayersFinal[1] ? sortedPlayersFinal[1].idx : 0;
    const hasPrev = state.compareAIdx !== null && state.compareBIdx !== null && state.compareAIdx !== state.compareBIdx;
    openCompareModal(hasPrev ? state.compareAIdx : defA, hasPrev ? state.compareBIdx : defB);
  });
  compareCloseBtn.addEventListener('click', closeCompareModal);
  compareModal.addEventListener('click', (e) => { if (e.target === compareModal) closeCompareModal(); });
  compareSelectA.addEventListener('change', (e) => {
    state.compareAIdx = parseInt(e.target.value, 10);
    renderCompareModal();
    syncBrowserUrl();
  });
  compareSelectB.addEventListener('change', (e) => {
    state.compareBIdx = parseInt(e.target.value, 10);
    renderCompareModal();
    syncBrowserUrl();
  });
  compareSwapBtn.addEventListener('click', () => {
    const tmp = state.compareAIdx;
    state.compareAIdx = state.compareBIdx;
    state.compareBIdx = tmp;
    compareSelectA.value = String(state.compareAIdx);
    compareSelectB.value = String(state.compareBIdx);
    renderCompareModal();
    syncBrowserUrl();
  });
  compareChartTabs.addEventListener('click', (e) => {
    const tab = e.target.closest('.compare-tab[data-chart]');
    if (!tab || tab.dataset.chart === state.compareChartMode) return;
    state.compareChartMode = tab.dataset.chart;
    renderCompareModal();
  });
  compareShareBtn.addEventListener('click', () => {
    const pA = PLAYERS[state.compareAIdx];
    const pB = PLAYERS[state.compareBIdx];
    if (!pA || !pB) return;
    copyTextToClipboard(
      buildShareUrl({ comparar: `${pA.name},${pB.name}` }),
      `🔗 Link da comparação ${pA.name} × ${pB.name} copiado!`
    );
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (exportPreviewModal.classList.contains('open')) closeExportPreviewModal();
      else if (playerModal.classList.contains('open')) closePlayerModal();
      else if (compareModal.classList.contains('open')) closeCompareModal();
    }
  });

  // =========================================================================
  // Live Google Sheets JSONP Sync
  // =========================================================================
  let isSyncingLive = false;
  let gvizReqSeq = 0;

  function fetchSheetJsonp(source) {
    return new Promise((resolve, reject) => {
      const cbName = '__insideGvizCb_' + (++gvizReqSeq) + '_' + Math.floor(Math.random() * 1e6);
      const script = document.createElement('script');
      let settled = false;
      let timer = null;

      function cleanup() {
        if (timer) { clearTimeout(timer); timer = null; }
        try { delete window[cbName]; } catch (_) { window[cbName] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
      }

      window[cbName] = function (resp) {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          const rows = parseGvizTable(resp);
          resolve({ source, rows });
        } catch (err) {
          reject(err);
        }
      };

      script.onerror = function () {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Falha ao carregar ' + source.name));
      };

      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Tempo esgotado em ' + source.name));
      }, LIVE_CONFIG.timeoutMs);

      const url =
        'https://docs.google.com/spreadsheets/d/' + source.sheetId +
        '/gviz/tq?tqx=' + encodeURIComponent('out:json;responseHandler:' + cbName) +
        '&sheet=' + encodeURIComponent(source.sheetName) +
        '&tq=' + encodeURIComponent(source.query) +
        '&_ts=' + Date.now();
      script.src = url;
      script.async = true;
      document.head.appendChild(script);
    });
  }

  function applyDataset(newData) {
    const prevNumWeeks = NUM_WEEKS;
    const wasAtEnd = state.progress >= Math.max(0, prevNumWeeks - 1) - 0.01;
    const openPlayerName = (playerModal.classList.contains('open') && state.selectedPlayerIdx !== null && PLAYERS[state.selectedPlayerIdx])
      ? PLAYERS[state.selectedPlayerIdx].name : null;
    const openCompareNames = compareModal.classList.contains('open') && PLAYERS[state.compareAIdx] && PLAYERS[state.compareBIdx]
      ? [PLAYERS[state.compareAIdx].name, PLAYERS[state.compareBIdx].name] : null;

    RAW_DATA = newData;
    PLAYERS = RAW_DATA.players;
    ALL_WEEKS = RAW_DATA.weeks;
    NUM_PLAYERS = PLAYERS.length;
    FULL_NUM_WEEKS = ALL_WEEKS.length;
    PLAYER_COLORS = PLAYERS.map(p => PALETTE[hashName(p.name) % PALETTE.length]);
    FULL_TL = RAW_DATA.fullTl;
    finalRanks = FULL_TL.weekRanks[FULL_TL.numWeeks - 1];
    sortedPlayersFinal = PLAYERS.map((p, i) => ({ ...p, idx: i, finalRank: finalRanks[i] }))
      .sort((a, b) => a.finalRank - b.finalRank);

    smoothRank = new Float64Array(NUM_PLAYERS);
    smoothRank.fill(TOP_N + 2);
    smoothingInitialized = false;

    populatePeriodControls();
    applyView(state.period, state.metric, wasAtEnd ? null : state.progress);

    if (openPlayerName) {
      const newIdx = PLAYERS.findIndex(p => p.name === openPlayerName);
      if (newIdx >= 0) openPlayerModal(newIdx, state.modalScope);
    } else if (openCompareNames) {
      const newA = PLAYERS.findIndex(p => p.name === openCompareNames[0]);
      const newB = PLAYERS.findIndex(p => p.name === openCompareNames[1]);
      if (newA >= 0 && newB >= 0) openCompareModal(newA, newB);
    }
  }

  async function syncLive2S2026(isManual = false) {
    if (isSyncingLive) return;
    isSyncingLive = true;
    syncBtn.classList.remove('live', 'offline');
    syncBtn.classList.add('loading');
    syncBtn.textContent = '⏳ Sincronizando...';

    const prevDates = RAW_DATA.meta.totalDates;
    const prevEntries = RAW_DATA.meta.totalEntries;
    let lastErr = null;

    for (const src of LIVE_CONFIG.sources) {
      try {
        const { rows } = await fetchSheetJsonp(src);
        const newData = buildDataset(CLOSED_BASE, rows);
        applyDataset(newData);

        const now = new Date();
        const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
        syncBtn.classList.remove('loading', 'offline');
        syncBtn.classList.add('live');
        syncBtn.textContent = '🟢 Ao vivo · ↻';
        syncBtn.title = `Sincronizado via ${src.name} às ${hhmm} (${newData.meta.live2S2026Dates} etapas no ${LIVE_CONFIG.semester}). Clique para atualizar.`;

        const addedDates = newData.meta.totalDates - prevDates;
        if (addedDates > 0) {
          showToast(`✅ Atualizado ao vivo até ${newData.meta.lastDate} (+${addedDates} ${addedDates === 1 ? 'torneio' : 'torneios'})`);
        } else if (newData.meta.totalEntries !== prevEntries || isManual) {
          showToast(`✅ Planilha sincronizada (${newData.meta.lastDate} · ${newData.meta.totalDates} torneios)`);
        }
        isSyncingLive = false;
        return;
      } catch (err) {
        lastErr = err;
      }
    }

    syncBtn.classList.remove('loading', 'live');
    syncBtn.classList.add('offline');
    syncBtn.textContent = '⚪ Offline · ↻';
    syncBtn.title = `Sem conexão com o Google Sheets (${lastErr ? lastErr.message : 'erro'}). Exibindo base embutida até ${RAW_DATA.meta.lastDate}. Clique para tentar novamente.`;
    if (isManual) showToast('⚠️ Não foi possível sincronizar agora. Usando dados salvos.');
    isSyncingLive = false;
  }

  syncBtn.addEventListener('click', () => syncLive2S2026(true));

  // Initial bootstrap
  populatePeriodControls();
  const { jParam, cParam } = readInitialUrlParams();
  updateCanvasDimensions();
  applyView(state.period, state.metric);

  if (cParam) {
    const parts = cParam.split(',').map(s => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const iA = findPlayerByNameQuery(parts[0]);
      const iB = findPlayerByNameQuery(parts[1]);
      if (iA >= 0 && iB >= 0) openCompareModal(iA, iB);
    }
  } else if (jParam) {
    const idx = findPlayerByNameQuery(jParam);
    if (idx >= 0) openPlayerModal(idx);
  }

  syncLive2S2026(false);
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (!state.playing) renderFrame(state.progress);
    });
  }
})();
