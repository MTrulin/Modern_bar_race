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
  const WINRATE_MIN_PCT = 0.20;
  const TOP_N = 15;

  const METRIC_TO_PARAM = { pts: 'pontos', wr: 'winrate', t: 'presencas' };
  const PARAM_TO_METRIC = {
    pontos: 'pts', pts: 'pts',
    winrate: 'wr', wr: 'wr',
    presencas: 't', t: 't', torneios: 't'
  };

  const PALETTE = [
    '#38bdf8', '#f59e0b', '#34d399', '#a78bfa', '#fb7185',
    '#60a5fa', '#fbbf24', '#2dd4bf', '#c084fc', '#f472b6',
    '#22d3ee', '#fb923c', '#4ade80', '#818cf8', '#f87171',
    '#0ea5e9', '#eab308', '#10b981', '#8b5cf6', '#ec4899'
  ];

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

  // Timeline builder supporting all 3 metrics: 'pts' (Pontos), 'wr' (Winrate w/ fixed 20% final cutoff), 't' (Presenças)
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
          // Winrate metric: fixed eligibility by finalT >= ceil(20% * nW)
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
        weekEntries.push([pIdx, row.pts, row.w, row.l]);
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

  const SPEEDS = [0.5, 1.0, 1.5, 2.0, 3.0];
  let state = {
    period: 'ALL',
    metric: 'pts', // 'pts' | 'wr' | 't'
    progress: NUM_WEEKS - 1,
    playing: false,
    speedIdx: 1,
    mobileMode: window.innerWidth <= 640,
    recording: false,
    selectedPlayerIdx: null,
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
  const timelineSlider = document.getElementById('timelineSlider');
  const currentDateLabel = document.getElementById('currentDateLabel');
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
  const modalPlayerName = document.getElementById('modalPlayerName');
  const modalCompareBtn = document.getElementById('modalCompareBtn');
  const modalShareBtn = document.getElementById('modalShareBtn');
  const modalPngBtn = document.getElementById('modalPngBtn');
  const modalCloseBtn = document.getElementById('modalCloseBtn');
  const mPts = document.getElementById('mPts');
  const mRank = document.getElementById('mRank');
  const mCampLabel = document.getElementById('mCampLabel');
  const mRecord = document.getElementById('mRecord');
  const mTop8Weeks = document.getElementById('mTop8Weeks');
  const mWinrate = document.getElementById('mWinrate');
  const mWinrateSub = document.getElementById('mWinrateSub');
  const mTournaments = document.getElementById('mTournaments');
  const mAvgPts = document.getElementById('mAvgPts');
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

  // Toast helper
  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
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

    const isMobile = H > W;
    const padL = isMobile ? 16 : 28;
    const padR = isMobile ? 22 : 34;
    const topY = isMobile ? 92 : 76;
    const bottomY = isMobile ? H - 115 : H - 46;
    const nameColW = isMobile ? 165 : 225;
    const barStartX = padL + nameColW + 10;
    const barAreaW = W - barStartX - padR - (isMobile ? 156 : 220);

    // Background
    const bgGrad = targetCtx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#0f172a');
    bgGrad.addColorStop(1, '#090e1c');
    targetCtx.fillStyle = bgGrad;
    targetCtx.fillRect(0, 0, W, H);

    // Canvas Header
    targetCtx.fillStyle = '#f8fafc';
    targetCtx.font = `800 26px Inter, system-ui, sans-serif`;
    targetCtx.textAlign = 'left';
    targetCtx.textBaseline = 'middle';
    const { years } = getAvailablePeriods();
    const spanLabel = years.length >= 2 ? `${years[0]}-${years[years.length - 1]}` : (years[0] || '');
    const periodTitle = state.period === 'ALL' ? spanLabel : state.period;
    const metricTitle = isPts ? 'Ranking Modern Inside' : isWr ? 'Winrate Modern Inside' : 'Presenças Modern Inside';
    targetCtx.fillText(`${metricTitle}: ${periodTitle}`, padL, isMobile ? 34 : 32);

    targetCtx.fillStyle = '#94a3b8';
    targetCtx.font = `600 ${isMobile ? 15 : 14}px Inter, system-ui, sans-serif`;
    let subLine;
    if (isPts) {
      subLine = `Pontos acumulados · Torneio ${activeWeekIdx + 1}/${NUM_WEEKS} (${semStr})`;
    } else if (isWr) {
      subLine = `Winrate acumulado · Mín. ${ACTIVE_TL.minTournaments} torn. (20%) · ${ACTIVE_TL.eligibleCount} elegíveis · Torneio ${activeWeekIdx + 1}/${NUM_WEEKS} (${semStr})`;
    } else {
      subLine = `Participações em torneios · Torneio ${activeWeekIdx + 1}/${NUM_WEEKS} (${semStr})`;
    }
    targetCtx.fillText(subLine, padL, isMobile ? 64 : 56);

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

    // Vertical grid lines
    const rowH = (bottomY - topY) / TOP_N;
    const barH = Math.max(18, rowH * 0.72);
    let niceStep;
    if (isWr) {
      niceStep = 20;
    } else if (isT) {
      niceStep = maxVal <= 15 ? 2 : maxVal <= 40 ? 5 : maxVal <= 100 ? 10 : 25;
    } else {
      niceStep = maxVal <= 50 ? 10 : maxVal <= 200 ? 50 : maxVal <= 600 ? 100 : maxVal <= 1200 ? 200 : 400;
    }

    targetCtx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    targetCtx.lineWidth = 1;
    targetCtx.font = `600 12px Inter, system-ui, sans-serif`;
    targetCtx.fillStyle = 'rgba(148, 163, 184, 0.55)';
    targetCtx.textAlign = 'center';
    for (let tick = niceStep; tick <= maxVal + 0.001; tick += niceStep) {
      const x = barStartX + (tick / maxVal) * barAreaW;
      targetCtx.beginPath();
      targetCtx.moveTo(x, topY - 6);
      targetCtx.lineTo(x, bottomY);
      targetCtx.stroke();
      targetCtx.fillText(isWr ? `${Math.round(tick)}%` : fmtInt(tick), x, topY - 14);
    }

    // 50% reference line for Winrate OR Top 8 cut line for Pontos
    if (isPts) {
      const cutY = topY + 8 * rowH - (rowH - barH) * 0.5;
      targetCtx.save();
      targetCtx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
      targetCtx.lineWidth = 2;
      targetCtx.setLineDash([7, 6]);
      targetCtx.beginPath();
      targetCtx.moveTo(padL, cutY);
      targetCtx.lineTo(W - padR, cutY);
      targetCtx.stroke();
      targetCtx.setLineDash([]);
      targetCtx.fillStyle = '#fbbf24';
      targetCtx.font = `700 ${isMobile ? 12 : 11}px Inter, system-ui, sans-serif`;
      targetCtx.textAlign = 'right';
      targetCtx.fillText('CORTE TOP 8 ▲', W - padR, cutY - 7);
      targetCtx.restore();
    } else if (isWr && maxVal >= 50) {
      const x50 = barStartX + (50 / maxVal) * barAreaW;
      targetCtx.save();
      targetCtx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      targetCtx.lineWidth = 1.6;
      targetCtx.setLineDash([6, 5]);
      targetCtx.beginPath();
      targetCtx.moveTo(x50, topY - 6);
      targetCtx.lineTo(x50, bottomY);
      targetCtx.stroke();
      targetCtx.setLineDash([]);
      targetCtx.fillStyle = '#fbbf24';
      targetCtx.font = `700 11px Inter, system-ui, sans-serif`;
      targetCtx.textAlign = 'center';
      targetCtx.fillText('50%', x50, topY - 14);
      targetCtx.restore();
    }

    // Draw bars
    items.sort((a, b) => b.interpRank - a.interpRank);
    if (recordHitboxes) lastBarHitboxes = [];

    for (const it of items) {
      const y = topY + (it.interpRank - 1) * rowH;
      if (y > bottomY + 10) continue;
      const alpha = it.interpRank > TOP_N ? Math.max(0, 1 - (it.interpRank - TOP_N)) : 1;
      targetCtx.save();
      targetCtx.globalAlpha = alpha;

      const barW = Math.max(4, Math.min(barAreaW, (it.val / maxVal) * barAreaW));
      const radius = Math.min(7, barH / 2);

      const enteredTop8 = isPts && activeWeekIdx > 0 && it.prevRank > 8 && it.currRank <= 8;
      const exitedTop8 = isPts && activeWeekIdx > 0 && it.prevRank <= 8 && it.currRank > 8 && it.prevRank < 900;
      const rankDelta = (activeWeekIdx > 0 && it.prevRank < 900 && it.currRank < 900) ? (it.prevRank - it.currRank) : 0;
      const pulse = isTransitioning ? (0.55 + 0.45 * Math.sin(frac * Math.PI)) : 1;

      const isHighlightedRank = isPts ? (it.displayRank <= 8) : (it.displayRank <= 3);
      targetCtx.fillStyle = isHighlightedRank ? '#fbbf24' : '#64748b';
      targetCtx.font = `800 ${isMobile ? 15 : 14}px Inter, system-ui, sans-serif`;
      targetCtx.textAlign = 'right';
      targetCtx.textBaseline = 'middle';
      targetCtx.fillText(`#${it.displayRank}`, padL + 34, y + barH / 2);

      targetCtx.fillStyle = isHighlightedRank ? '#f8fafc' : '#cbd5e1';
      targetCtx.font = `${isHighlightedRank ? '700' : '600'} ${isMobile ? 15 : 14}px Inter, system-ui, sans-serif`;
      targetCtx.textAlign = 'left';
      let displayName = it.name;
      const maxNameW = nameColW - 44;
      while (targetCtx.measureText(displayName).width > maxNameW && displayName.length > 4) {
        displayName = displayName.slice(0, -2) + '…';
      }
      targetCtx.fillText(displayName, padL + 42, y + barH / 2);

      if (enteredTop8 || exitedTop8) {
        targetCtx.save();
        targetCtx.shadowColor = enteredTop8 ? '#2dd4bf' : '#fb7185';
        targetCtx.shadowBlur = 14 * pulse;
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
        targetCtx.strokeStyle = enteredTop8 ? '#5eead4' : '#fda4af';
        targetCtx.lineWidth = 2;
        targetCtx.stroke();
      }

      const gloss = targetCtx.createLinearGradient(0, y, 0, y + barH);
      gloss.addColorStop(0, 'rgba(255,255,255,0.22)');
      gloss.addColorStop(0.5, 'rgba(255,255,255,0.03)');
      gloss.addColorStop(1, 'rgba(0,0,0,0.16)');
      targetCtx.fillStyle = gloss;
      targetCtx.fill();

      // Value + weekly delta + rank movement
      let cursorX = barStartX + barW + 8;
      const valText = isWr ? `${fmtNum(it.val, 1)}%` : fmtInt(it.val);
      targetCtx.fillStyle = '#f8fafc';
      targetCtx.font = `800 ${isMobile ? 16 : 15}px Inter, system-ui, sans-serif`;
      targetCtx.textAlign = 'left';
      targetCtx.fillText(valText, cursorX, y + barH / 2);
      cursorX += targetCtx.measureText(valText).width + 7;

      if (isWr) {
        const tLabel = `(${it.tourn}t)`;
        targetCtx.fillStyle = '#94a3b8';
        targetCtx.font = `600 ${isMobile ? 12 : 11}px Inter, system-ui, sans-serif`;
        targetCtx.fillText(tLabel, cursorX, y + barH / 2);
        cursorX += targetCtx.measureText(tLabel).width + 6;
        if (it.gain !== null && Math.abs(it.gain) >= 0.05) {
          const gText = `${it.gain > 0 ? '+' : ''}${fmtNum(it.gain, 1)}%`;
          targetCtx.fillStyle = it.gain > 0 ? '#34d399' : '#fb7185';
          targetCtx.font = `700 ${isMobile ? 12 : 11}px Inter, system-ui, sans-serif`;
          targetCtx.fillText(gText, cursorX, y + barH / 2);
          cursorX += targetCtx.measureText(gText).width + 6;
        }
      } else if (it.gain !== null && it.gain > 0) {
        const gText = `+${it.gain}`;
        targetCtx.fillStyle = '#34d399';
        targetCtx.font = `700 ${isMobile ? 13 : 12}px Inter, system-ui, sans-serif`;
        targetCtx.fillText(gText, cursorX, y + barH / 2);
        cursorX += targetCtx.measureText(gText).width + 7;
      }

      if (rankDelta !== 0) {
        const isUp = rankDelta > 0;
        const arrowText = isUp ? `▲${rankDelta}` : `▼${Math.abs(rankDelta)}`;
        targetCtx.save();
        targetCtx.globalAlpha = alpha * Math.min(1, 0.35 + 0.65 * pulse);
        targetCtx.font = `800 ${isMobile ? 12 : 11}px Inter, system-ui, sans-serif`;
        const aw = targetCtx.measureText(arrowText).width + 10;
        const ah = 18;
        if (cursorX + aw < W - 8) {
          const bobY = isTransitioning ? (isUp ? -2.2 : 2.2) * Math.sin(frac * Math.PI) : 0;
          targetCtx.fillStyle = isUp ? 'rgba(45, 212, 191, 0.18)' : 'rgba(251, 113, 133, 0.18)';
          targetCtx.strokeStyle = isUp ? 'rgba(45, 212, 191, 0.75)' : 'rgba(251, 113, 133, 0.75)';
          targetCtx.lineWidth = 1;
          targetCtx.beginPath();
          targetCtx.roundRect(cursorX, y + (barH - ah) / 2 + bobY, aw, ah, 5);
          targetCtx.fill();
          targetCtx.stroke();
          targetCtx.fillStyle = isUp ? '#5eead4' : '#fda4af';
          targetCtx.fillText(arrowText, cursorX + 5, y + barH / 2 + 0.5 + bobY);
          cursorX += aw + 6;
        }
        targetCtx.restore();
      }

      if (enteredTop8 || exitedTop8) {
        const badgeText = enteredTop8 ? '▲ TOP 8' : '▼ TOP 8';
        targetCtx.font = `800 ${isMobile ? 11 : 10}px Inter, system-ui, sans-serif`;
        const bw = targetCtx.measureText(badgeText).width + 10;
        const bh = 18;
        if (cursorX + bw < W - 8) {
          targetCtx.fillStyle = enteredTop8 ? 'rgba(45, 212, 191, 0.24)' : 'rgba(251, 113, 133, 0.24)';
          targetCtx.strokeStyle = enteredTop8 ? '#2dd4bf' : '#fb7185';
          targetCtx.lineWidth = 1.2;
          targetCtx.beginPath();
          targetCtx.roundRect(cursorX, y + (barH - bh) / 2, bw, bh, 4);
          targetCtx.fill();
          targetCtx.stroke();
          targetCtx.fillStyle = enteredTop8 ? '#5eead4' : '#fda4af';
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

    // Watermark
    const mvp = weekMvps[activeWeekIdx];
    const wmX = W - padR;
    const wmY = isMobile ? H - 56 : bottomY - 12;

    targetCtx.save();
    targetCtx.textAlign = 'right';
    targetCtx.textBaseline = 'alphabetic';

    targetCtx.fillStyle = 'rgba(248, 250, 252, 0.16)';
    targetCtx.font = `900 ${isMobile ? 54 : 64}px Inter, system-ui, sans-serif`;
    targetCtx.fillText(dateStr, wmX, wmY - (isMobile ? 22 : 24));

    targetCtx.fillStyle = '#38bdf8';
    targetCtx.font = `800 ${isMobile ? 17 : 18}px Inter, system-ui, sans-serif`;
    targetCtx.fillText(`${semStr} · Torneio ${activeWeekIdx + 1}/${NUM_WEEKS}`, wmX, wmY);

    if (mvp && mvp.names.length > 0) {
      const mvpLabel = mvp.names.length <= 2
        ? mvp.names.join(' & ')
        : `${mvp.names[0]} +${mvp.names.length - 1}`;
      targetCtx.fillStyle = '#fbbf24';
      targetCtx.font = `700 ${isMobile ? 14 : 13}px Inter, system-ui, sans-serif`;
      targetCtx.fillText(`⭐ MVP do torneio: ${mvpLabel} (+${mvp.pts} pts)`, wmX, wmY + 21);
    }
    targetCtx.restore();
    targetCtx.restore();
  }

  function renderFrame(progressVal, dtSec = 0) {
    if (dtSec === 0) resetSmoothingTo(progressVal);
    drawRaceOnContext(ctx, canvas.width, canvas.height, progressVal, true, dtSec);
    const activeW = Math.max(0, Math.min(NUM_WEEKS - 1, Math.round(progressVal)));
    const [dateStr] = WEEKS[activeW];
    currentDateLabel.textContent = dateStr;
    stepCounterLabel.textContent = `${activeW + 1} / ${NUM_WEEKS}`;
    timelineSlider.value = String(progressVal);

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
    playBtn.textContent = state.progress >= NUM_WEEKS - 1 ? '▶ Iniciar Corrida' : '▶ Continuar';
  }

  function tick(ts) {
    if (!state.playing) return;
    if (lastTs === null) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    const nextWeekIdx = Math.min(NUM_WEEKS - 1, Math.floor(state.progress) + 1);
    const targetSlowMo = weekHasTop8Change[nextWeekIdx] === 1 ? 0.35 : 1.0;
    currentSlowMo += (targetSlowMo - currentSlowMo) * (1 - Math.exp(-dt * 6.0));
    const weeksPerSec = 0.8 * SPEEDS[state.speedIdx] * currentSlowMo;
    state.progress += dt * weeksPerSec;

    if (state.progress >= NUM_WEEKS - 1) {
      state.progress = NUM_WEEKS - 1;
      renderFrame(state.progress, dt);
      stopLoop();
      if (state.recording) stopVideoRecording();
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
    playBtn.textContent = '⏸ Pausar';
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

    timelineSlider.max = String(Math.max(0, NUM_WEEKS - 1));
    timelineSlider.value = String(state.progress);
    lastDateBadge.textContent = `🗓️ Últ.: ${WEEKS[NUM_WEEKS - 1][0]}`;

    const { years } = getAvailablePeriods();
    const spanLabel = years.length >= 2 ? `${years[0]}–${years[years.length - 1]}` : (years[0] || '');
    headerMeta.textContent = periodKey === 'ALL'
      ? `${NUM_WEEKS} torneios · ${NUM_PLAYERS} jogadores · Acumulado ${spanLabel}`
      : `${NUM_WEEKS} torneios · Período ${periodKey}`;

    if (metricKey === 'pts') {
      stageSummary.textContent = 'Top 15 · Corte Top 8 destacado';
    } else if (metricKey === 'wr') {
      stageSummary.textContent = `Top 15 Winrate · Corte fixo 20% (mín. ${tl.minTournaments} torn. · ${tl.eligibleCount} elegíveis)`;
    } else {
      stageSummary.textContent = 'Top 15 · Total de presenças em torneios';
    }

    yearPillsWrap.style.display = periodKey === 'ALL' ? 'flex' : 'none';
    playBtn.textContent = state.progress >= NUM_WEEKS - 1 ? '▶ Iniciar Corrida' : '▶ Continuar';
    resetSmoothingTo(state.progress);
    renderFrame(state.progress);
    syncBrowserUrl();
  }

  // Controls events
  playBtn.addEventListener('click', () => { if (state.playing) stopLoop(); else startLoop(); });
  restartBtn.addEventListener('click', () => { stopLoop(); state.progress = 0; renderFrame(0); });
  prevBtn.addEventListener('click', () => { stopLoop(); state.progress = Math.max(0, Math.floor(state.progress) - 1); renderFrame(state.progress); });
  nextBtn.addEventListener('click', () => { stopLoop(); state.progress = Math.min(NUM_WEEKS - 1, Math.floor(state.progress) + 1); renderFrame(state.progress); });
  timelineSlider.addEventListener('input', (e) => { stopLoop(); state.progress = parseFloat(e.target.value); renderFrame(state.progress); });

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
    state.mobileMode = !state.mobileMode;
    updateCanvasDimensions();
  });

  speedBtn.addEventListener('click', () => {
    state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
    speedBtn.textContent = `Vel.: ${SPEEDS[state.speedIdx].toFixed(1)}x`;
  });

  // Export Race PNG
  pngBtn.addEventListener('click', () => {
    const expCanvas = document.createElement('canvas');
    expCanvas.width = canvas.width;
    expCanvas.height = canvas.height;
    const expCtx = expCanvas.getContext('2d');
    drawRaceOnContext(expCtx, expCanvas.width, expCanvas.height, state.progress, false);

    const activeW = Math.max(0, Math.min(NUM_WEEKS - 1, Math.round(state.progress)));
    const dateFile = WEEKS[activeW][0].replace(/\//g, '-');
    const suffix = state.mobileMode ? 'mobile' : 'wide';
    const link = document.createElement('a');
    const pTag = state.period === 'ALL' ? 'historico' : state.period.toLowerCase();
    const mTag = METRIC_TO_PARAM[state.metric] || 'pontos';
    link.download = `rank_modern_${mTag}_${pTag}_${dateFile}_${suffix}.png`;
    link.href = expCanvas.toDataURL('image/png');
    link.click();
    showToast(`📷 PNG salvo (${WEEKS[activeW][0]})`);
  });

  // Export Video
  let mediaRecorder = null;
  let recordedChunks = [];

  function stopVideoRecording() {
    if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
    state.recording = false;
    videoBtn.classList.remove('btn-recording');
    videoBtn.textContent = '⬇ Vídeo';
  }

  videoBtn.addEventListener('click', () => {
    if (state.recording) { stopLoop(); stopVideoRecording(); return; }
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      showToast('Gravação de vídeo não suportada neste navegador.');
      return;
    }
    try {
      const stream = canvas.captureStream(60);
      const preferredMimes = [
        'video/mp4;codecs=avc1.42E01E',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm'
      ];
      const mimeType = preferredMimes.find(m => MediaRecorder.isTypeSupported(m)) || 'video/webm';
      const fileExt = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
      recordedChunks = [];
      mediaRecorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12000000 });
      mediaRecorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) recordedChunks.push(ev.data); };
      mediaRecorder.onstop = () => {
        if (recordedChunks.length > 0) {
          const blob = new Blob(recordedChunks, { type: mimeType });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          const pTag = state.period === 'ALL' ? 'historico' : state.period.toLowerCase();
          const mTag = METRIC_TO_PARAM[state.metric] || 'pontos';
          a.download = `bar_race_modern_${mTag}_${pTag}_${state.mobileMode ? 'mobile_9x16' : 'wide_16x9'}.${fileExt}`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          showToast('🎬 Vídeo salvo com sucesso!');
        }
      };
      state.recording = true;
      videoBtn.classList.add('btn-recording');
      videoBtn.textContent = '⏹ Parar';
      mediaRecorder.start(200);
      showToast('🎬 Gravando corrida... clique em Parar ou aguarde o fim.');
      startLoop();
    } catch (_) {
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
    if (!playerModal.classList.contains('open') && !compareModal.classList.contains('open')) {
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

  function drawLast5Chart(targetCtx, W, H, roll5) {
    targetCtx.clearRect(0, 0, W, H);
    targetCtx.fillStyle = '#0d1526';
    targetCtx.fillRect(0, 0, W, H);

    if (!roll5 || roll5.length === 0) {
      targetCtx.fillStyle = '#94a3b8';
      targetCtx.font = '600 12px Inter, system-ui, sans-serif';
      targetCtx.textAlign = 'center';
      targetCtx.textBaseline = 'middle';
      targetCtx.fillText('Sem torneios registrados', W / 2, H / 2);
      return;
    }

    const padL = 40, padR = 16, padT = 18, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xFor = (wIdx) => padL + (wIdx / Math.max(1, FULL_TL.numWeeks - 1)) * plotW;
    const yFor = (v) => padT + (1 - Math.max(0, Math.min(100, v)) / 100) * plotH;

    [0, 50, 100].forEach(val => {
      const y = yFor(val);
      targetCtx.strokeStyle = val === 50 ? 'rgba(245, 158, 11, 0.55)' : 'rgba(148, 163, 184, 0.14)';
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

    if (roll5.length >= 2) {
      targetCtx.beginPath();
      for (let i = 0; i < roll5.length; i++) {
        const x = xFor(roll5[i][0]);
        const y = yFor(roll5[i][1]);
        if (i === 0) targetCtx.moveTo(x, y);
        else targetCtx.lineTo(x, y);
      }
      targetCtx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      targetCtx.lineWidth = 1.2;
      targetCtx.lineJoin = 'round';
      targetCtx.stroke();
    }

    const trendPts = computeGaussianTrend(roll5);
    if (trendPts.length >= 2) {
      const areaGrad = targetCtx.createLinearGradient(0, padT, 0, H - padB);
      areaGrad.addColorStop(0, 'rgba(45, 212, 191, 0.22)');
      areaGrad.addColorStop(1, 'rgba(45, 212, 191, 0.01)');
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
      targetCtx.strokeStyle = '#2dd4bf';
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
        targetCtx.strokeStyle = y1 >= y0 ? 'rgba(56, 189, 248, 0.7)' : 'rgba(251, 113, 133, 0.7)';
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
    targetCtx.fillStyle = lastT[1] >= 50 ? '#2dd4bf' : '#fb7185';
    targetCtx.beginPath();
    targetCtx.arc(xFor(lastT[0]), yFor(lastT[1]), 4.5, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.strokeStyle = '#0d1526';
    targetCtx.lineWidth = 1.5;
    targetCtx.stroke();
  }

  // Player Detail Modal
  function openPlayerModal(pIdx) {
    if (pIdx < 0 || pIdx >= PLAYERS.length) return;
    if (compareModal.classList.contains('open')) compareModal.classList.remove('open');
    state.selectedPlayerIdx = pIdx;
    const p = PLAYERS[pIdx];
    const rank = finalRanks[pIdx];

    modalPlayerName.textContent = p.name;
    mPts.textContent = `${fmtInt(p.pts)} pts`;
    mRank.textContent = `${rank}º colocado`;

    mCampLabel.textContent = `Campanha (${p.m} partidas)`;
    mRecord.textContent = `${p.w}V - ${p.d}E - ${p.l}D`;
    mTop8Weeks.textContent = `${p.top8} de ${FULL_NUM_WEEKS} semanas no Top 8`;

    if (p.sd !== null && p.sd !== undefined) {
      mWinrate.textContent = `${fmtNum(p.wr, 1)}% ± ${fmtNum(p.sd, 1)}%`;
      mWinrateSub.textContent = 'Desvio padrão entre jogos';
    } else {
      mWinrate.textContent = `${fmtNum(p.wr, 1)}%`;
      mWinrateSub.textContent = 'Apenas 1 torneio registrado';
    }

    mTournaments.textContent = `${p.t} ${p.t === 1 ? 'torneio' : 'torneios'}`;
    mAvgPts.textContent = `Média: ${fmtNum(p.avg, 1)} pts/torneio`;

    const semRows = p.sems || [];
    mHistoryCount.textContent = `${semRows.length} ${semRows.length === 1 ? 'semestre' : 'semestres'} disputados`;
    mHistoryList.innerHTML = semRows.map(s => {
      const [sem, sRank, sPts, sT, sTot, sWr, sSd, sAvg] = s;
      const wrStr = sSd !== null && sSd !== undefined ? `${fmtNum(sWr, 1)}% (±${fmtNum(sSd, 1)}%)` : `${fmtNum(sWr, 1)}%`;
      return `
        <div class="history-row ${sRank <= 8 ? 'in-top8' : ''}">
          <span class="h-sem">${sem}</span>
          <span class="h-rank ${sRank <= 8 ? 'top8' : ''}">${sRank}º</span>
          <span class="h-pts">${fmtInt(sPts)}</span>
          <span class="h-torneios">${sT}/${sTot}</span>
          <span class="h-wr">${wrStr}</span>
          <span class="h-avg">${fmtNum(sAvg, 1)}</span>
        </div>
      `;
    }).join('');

    lockBodyScroll();
    playerModal.classList.add('open');
    const modalBodyEl = playerModal.querySelector('.modal-body');
    if (modalBodyEl) modalBodyEl.scrollTop = 0;

    const dpr = window.devicePixelRatio || 1;
    const rect = distCanvas.getBoundingClientRect();
    const cw = Math.max(260, Math.round(rect.width));
    const ch = Math.max(135, Math.round(rect.height));
    distCanvas.width = cw * dpr;
    distCanvas.height = ch * dpr;
    const dCtx = distCanvas.getContext('2d');
    dCtx.scale(dpr, dpr);

    const roll5 = p.roll5 || [];
    const { years } = getAvailablePeriods();
    const spanLabel = years.length >= 2 ? `${years[0]}–${years[years.length - 1]}` : (years[0] || '');
    const mLast5Title = document.getElementById('mLast5Title');
    const mDistLegend = document.getElementById('mDistLegend');
    if (mLast5Title) mLast5Title.textContent = `Tendência de Winrate (${spanLabel})`;
    if (mDistLegend) {
      const curWr = roll5.length > 0 ? roll5[roll5.length - 1][1] : 0;
      mDistLegend.textContent = `Atual (últ. 5): ${fmtNum(curWr, 1)}%`;
    }
    drawLast5Chart(dCtx, cw, ch, roll5);
    syncBrowserUrl();
  }

  function closePlayerModal() {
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

    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, W, H);

    g.fillStyle = '#131d33';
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
      { label: `CAMPANHA (${p.m} PARTIDAS)`, val: `${p.w}V - ${p.d}E - ${p.l}D`, sub: `${p.top8} de ${FULL_NUM_WEEKS} semanas no Top 8` },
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

      g.fillStyle = '#152036';
      g.strokeStyle = '#24324d';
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
    const link = document.createElement('a');
    link.download = `ficha_${safeName}.png`;
    link.href = c.toDataURL('image/png');
    link.click();
    showToast(`📷 Ficha de ${p.name} salva!`);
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
    targetCtx.fillStyle = '#0d1526';
    targetCtx.fillRect(0, 0, W, H);

    const pA = PLAYERS[pAIdx];
    const pB = PLAYERS[pBIdx];
    const padL = 48, padR = 16, padT = 18, padB = 26;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const nW = FULL_TL.numWeeks;
    const xFor = (wIdx) => padL + (wIdx / Math.max(1, nW - 1)) * plotW;

    const colorA = '#38bdf8';
    const colorB = '#f59e0b';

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
      { label: 'Campanha', aText: `${pA.w}V-${pA.d}E-${pA.l}D`, bText: `${pB.w}V-${pB.d}E-${pB.l}D`, cmp: pA.w - pB.w },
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
      if (playerModal.classList.contains('open')) closePlayerModal();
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
      if (newIdx >= 0) openPlayerModal(newIdx);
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
})();
