'use strict';

const http = require('http');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');

const DEFAULT_PORT = 3000;
const CODE_LEN = 5;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 8;
const MAX_LOBBIES = 200;
const END_DELAY_MS = 6000;
const EMPTY_TTL_MS = 120000;

const COLORS = [
  '#ef4444', '#f97316', '#eab308', '#22c55e', '#10b981', '#06b6d4',
  '#3b82f6', '#8b5cf6', '#ec4899', '#84cc16', '#f43f5e', '#a855f7',
];

const PRESETS = {
  debutant: { width: 9, height: 9, mines: 10 },
  intermediaire: { width: 16, height: 16, mines: 40 },
  expert: { width: 30, height: 16, mines: 99 },
};

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const lobbies = new Map();

const rand = (n) => Math.floor(Math.random() * n);

function clampInt(v, min, max, fallback) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function cleanText(raw, maxLen) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, maxLen);
}

const PASSWORD_MAX = 32;

function hashPassword(password, salt) {
  return crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');
}

// Erreur destinée au client : traduite côté client à partir du code.
class ApiError extends Error {
  constructor(code, params) {
    super(code);
    this.code = code;
    this.params = params;
  }
}

function makeCode() {
  let code;
  do {
    code = '';
    for (let i = 0; i < CODE_LEN; i++) code += CODE_CHARS[rand(CODE_CHARS.length)];
  } while (lobbies.has(code));
  return code;
}

function neighbors(i, w, h) {
  const out = [];
  const x = i % w;
  const y = (i / w) | 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h) out.push(ny * w + nx);
    }
  }
  return out;
}

class Lobby {
  constructor() {
    this.code = makeCode();
    this.players = new Map();
    this.socks = new Map();
    this.owner = null;
    this.emptySince = null;
    this.endTimer = null;
    this.applySettings({ difficulty: 'debutant' });
  }

  applySettings(patch) {
    const diff = PRESETS[patch.difficulty] ? patch.difficulty : 'personnalise';
    let w;
    let h;
    let m;
    if (PRESETS[diff]) {
      ({ width: w, height: h, mines: m } = PRESETS[diff]);
    } else {
      w = clampInt(patch.width, 5, 30, 9);
      h = clampInt(patch.height, 5, 24, 9);
      m = clampInt(patch.mines, 1, w * h - 10, 10);
    }
    this.settings = { difficulty: diff, width: w, height: h, mines: m };
    this.newRound();
  }

  newRound() {
    if (this.endTimer) {
      clearTimeout(this.endTimer);
      this.endTimer = null;
    }
    const n = this.settings.width * this.settings.height;
    this.phase = 'waiting';
    this.cells = new Uint8Array(n);
    this.flags = new Array(n).fill(null);
    this.nums = null;
    this.mineSet = null;
    this.revealedCount = 0;
    this.startedAt = null;
    this.lastResult = null;
    this.culpritIndex = -1;
    this.wrongFlags = [];
  }

  setPassword(raw) {
    const pw = cleanText(raw, PASSWORD_MAX);
    if (!pw) {
      this.passwordSalt = null;
      this.passwordHash = null;
      return;
    }
    this.passwordSalt = crypto.randomBytes(8).toString('hex');
    this.passwordHash = hashPassword(pw, this.passwordSalt);
  }

  checkPassword(raw) {
    if (!this.passwordHash) return true;
    const pw = cleanText(raw, PASSWORD_MAX);
    if (!pw) return false;
    const candidate = Buffer.from(hashPassword(pw, this.passwordSalt), 'hex');
    const expected = Buffer.from(this.passwordHash, 'hex');
    return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
  }

  get hasPassword() {
    return !!this.passwordHash;
  }

  // Entrée pour la liste publique des salons : jamais le mot de passe lui-même.
  listEntry() {
    return {
      code: this.code,
      playerCount: this.players.size,
      maxPlayers: MAX_PLAYERS,
      hasPassword: this.hasPassword,
      phase: this.phase,
      settings: this.settings,
    };
  }

  addPlayer(ws, rawName) {
    if (this.players.size >= MAX_PLAYERS) throw new ApiError('lobbyFull');
    const used = new Set([...this.players.values()].map((p) => p.color));
    const free = COLORS.filter((c) => !used.has(c));
    const color = free.length ? free[rand(free.length)] : COLORS[rand(COLORS.length)];
    const player = {
      id: 'p_' + Math.random().toString(36).slice(2, 10),
      name: cleanText(rawName, 16) || 'Joueur',
      color,
      wins: 0,
    };
    this.players.set(player.id, player);
    this.socks.set(ws, player);
    if (!this.owner) this.owner = player.id;
    return player;
  }

  removePlayer(ws) {
    const player = this.socks.get(ws);
    if (!player) return;
    this.socks.delete(ws);
    this.players.delete(player.id);
    if (this.owner === player.id) {
      this.owner = this.players.keys().next().value ?? null;
    }
    if (this.players.size === 0) {
      this.emptySince = Date.now();
    } else {
      this.system('sysLeft', { name: player.name });
      this.broadcastState();
    }
  }

  playerByWs(ws) {
    return this.socks.get(ws);
  }

  changeSettings(player, patch) {
    if (player.id !== this.owner) throw new ApiError('hostOnly');
    if (this.phase === 'playing') throw new ApiError('duringGame');
    this.applySettings(patch);
    this.system('sysSettings');
    this.broadcastState();
  }

  generate(first) {
    const { width: w, height: h, mines } = this.settings;
    const n = w * h;
    const banned = new Set([first, ...neighbors(first, w, h)]);
    let pool = [];
    for (let i = 0; i < n; i++) if (!banned.has(i)) pool.push(i);
    if (pool.length < mines) {
      pool = [];
      for (let i = 0; i < n; i++) if (i !== first) pool.push(i);
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = rand(i + 1);
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    this.mineSet = new Set(pool.slice(0, mines));
    const nums = new Int8Array(n);
    for (const mi of this.mineSet) nums[mi] = -1;
    for (let i = 0; i < n; i++) {
      if (nums[i] === -1) continue;
      let c = 0;
      for (const nb of neighbors(i, w, h)) if (nums[nb] === -1) c++;
      nums[i] = c;
    }
    this.nums = nums;
    this.phase = 'playing';
    this.startedAt = Date.now();
  }

  flood(start) {
    const { width: w, height: h } = this.settings;
    const stack = [start];
    while (stack.length) {
      const i = stack.pop();
      if (this.cells[i] !== 0) continue;
      this.cells[i] = 1;
      this.revealedCount++;
      if (this.nums[i] === 0) {
        for (const nb of neighbors(i, w, h)) {
          if (this.cells[nb] === 0 && this.nums[nb] !== -1) stack.push(nb);
        }
      }
    }
  }

  reveal(player, index) {
    if (this.phase === 'ended') return;
    if (!Number.isInteger(index) || index < 0 || index >= this.cells.length) return;
    if (this.cells[index] !== 0) return;
    if (this.phase === 'waiting') this.generate(index);
    if (this.mineSet.has(index)) {
      this.explode(player, index);
      return;
    }
    this.flood(index);
    this.checkEnd();
    this.broadcastState();
  }

  toggleFlag(player, index) {
    if (this.phase === 'ended') return;
    if (!Number.isInteger(index) || index < 0 || index >= this.cells.length) return;
    if (this.cells[index] === 1) return;
    if (this.flags[index]) {
      this.flags[index] = null;
      this.cells[index] = 0;
    } else {
      this.flags[index] = player.id;
      this.cells[index] = 2;
    }
    this.broadcastState();
  }

  chord(player, index) {
    if (this.phase !== 'playing') return;
    if (!Number.isInteger(index) || index < 0 || index >= this.cells.length) return;
    if (this.cells[index] !== 1 || this.nums[index] <= 0) return;
    const nbs = neighbors(index, this.settings.width, this.settings.height);
    const flagCount = nbs.filter((i) => this.cells[i] === 2).length;
    if (flagCount !== this.nums[index]) return;
    const targets = nbs.filter((i) => this.cells[i] === 0);
    for (const t of targets) {
      if (this.mineSet.has(t)) {
        this.explode(player, t);
        return;
      }
    }
    for (const t of targets) this.flood(t);
    this.checkEnd();
    this.broadcastState();
  }

  checkEnd() {
    const n = this.settings.width * this.settings.height;
    if (this.revealedCount >= n - this.settings.mines) this.finish(true, null, -1);
  }

  explode(player, index) {
    for (const mi of this.mineSet) {
      if (this.cells[mi] !== 2) this.cells[mi] = 1;
    }
    const n = this.settings.width * this.settings.height;
    this.wrongFlags = [];
    for (let i = 0; i < n; i++) {
      if (this.cells[i] === 2 && !this.mineSet.has(i)) this.wrongFlags.push(i);
    }
    this.finish(false, player, index);
  }

  finish(win, culprit, culpritIndex) {
    const timeMs = this.startedAt ? Date.now() - this.startedAt : 0;
    if (win) {
      for (const mi of this.mineSet) {
        if (this.cells[mi] !== 2) {
          this.cells[mi] = 2;
          this.flags[mi] = null;
        }
      }
      for (const p of this.players.values()) p.wins++;
      this.system('sysWin', { time: (timeMs / 1000).toFixed(1) });
    } else {
      this.system('sysLoss', { name: culprit ? culprit.name : null });
    }
    this.phase = 'ended';
    this.culpritIndex = culpritIndex;
    this.lastResult = {
      win,
      timeMs,
      culpritName: culprit ? culprit.name : null,
      endsAt: Date.now() + END_DELAY_MS,
    };
    this.endTimer = setTimeout(() => {
      this.endTimer = null;
      this.newRound();
      this.broadcastState();
    }, END_DELAY_MS);
    this.broadcastState();
  }

  system(key, params) {
    this.broadcast('chat', { system: true, key, params, ts: Date.now() });
  }

  relayChat(player, text) {
    this.broadcast('chat', {
      from: player.id,
      name: player.name,
      color: player.color,
      text,
      ts: Date.now(),
    });
  }

  serialize() {
    return {
      code: this.code,
      owner: this.owner,
      phase: this.phase,
      hasPassword: this.hasPassword,
      settings: this.settings,
      startedAt: this.startedAt,
      lastResult: this.lastResult,
      culpritIndex: this.culpritIndex,
      wrongFlags: this.wrongFlags,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        wins: p.wins,
        isOwner: p.id === this.owner,
      })),
      cells: Array.from(this.cells),
      nums: this.nums ? Array.from(this.nums) : null,
      flags: this.flags,
    };
  }

  broadcastState() {
    const raw = JSON.stringify({ type: 'sync', state: this.serialize() });
    for (const ws of this.socks.keys()) {
      if (ws.readyState === ws.OPEN) ws.send(raw);
    }
  }

  broadcast(type, data) {
    const raw = JSON.stringify({ type, ...data });
    for (const ws of this.socks.keys()) {
      if (ws.readyState === ws.OPEN) ws.send(raw);
    }
  }

  broadcastExcept(senderWs, type, data) {
    const raw = JSON.stringify({ type, ...data });
    for (const [ws] of this.socks) {
      if (ws !== senderWs && ws.readyState === ws.OPEN) ws.send(raw);
    }
  }
}

function sendTo(ws, type, data) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type, ...data }));
}

function mustJoined(ws) {
  const lobby = ws._lobby;
  const player = lobby && lobby.playerByWs(ws);
  if (!player) throw new ApiError('notInLobby');
  return { lobby, player };
}

function publicLobbies() {
  const entries = [];
  for (const lobby of lobbies.values()) {
    if (lobby.players.size > 0) entries.push(lobby.listEntry());
  }
  // Complet en dernier, puis les plus peuplés d'abord.
  entries.sort((a, b) => {
    const fa = a.playerCount >= a.maxPlayers ? 1 : 0;
    const fb = b.playerCount >= b.maxPlayers ? 1 : 0;
    return fa - fb || b.playerCount - a.playerCount;
  });
  return entries;
}

function handle(ws, msg) {
  switch (msg.type) {
    case 'create':
    case 'join': {
      if (ws._lobby) throw new ApiError('alreadyInLobby');
      if (msg.type === 'create' && lobbies.size >= MAX_LOBBIES) {
        throw new ApiError('saturated');
      }
      let target;
      if (msg.type === 'create') {
        target = new Lobby();
        target.setPassword(msg.password);
        lobbies.set(target.code, target);
      } else {
        const code = String(msg.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);
        target = lobbies.get(code);
        if (!target) throw new ApiError('lobbyNotFound');
        if (target.hasPassword) {
          if (!cleanText(msg.password, PASSWORD_MAX)) throw new ApiError('passwordRequired');
          if (!target.checkPassword(msg.password)) throw new ApiError('wrongPassword');
        }
      }
      const player = target.addPlayer(ws, msg.name);
      ws._lobby = target;
      sendTo(ws, 'init', { youId: player.id, state: target.serialize() });
      target.system('sysJoined', { name: player.name });
      target.broadcastState();
      break;
    }
    case 'list': {
      sendTo(ws, 'lobbyList', { lobbies: publicLobbies() });
      break;
    }
    case 'reveal': {
      const { lobby, player } = mustJoined(ws);
      lobby.reveal(player, msg.index);
      break;
    }
    case 'flag': {
      const { lobby, player } = mustJoined(ws);
      lobby.toggleFlag(player, msg.index);
      break;
    }
    case 'chord': {
      const { lobby, player } = mustJoined(ws);
      lobby.chord(player, msg.index);
      break;
    }
    case 'settings': {
      const { lobby, player } = mustJoined(ws);
      lobby.changeSettings(player, msg);
      break;
    }
    case 'chat': {
      const { lobby, player } = mustJoined(ws);
      const text = cleanText(msg.text, 300);
      if (text) lobby.relayChat(player, text);
      break;
    }
    case 'cursor': {
      const { lobby, player } = mustJoined(ws);
      const x = Number(msg.x);
      const y = Number(msg.y);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        lobby.broadcastExcept(ws, 'cursor', {
          id: player.id,
          x: Math.min(1, Math.max(0, x)),
          y: Math.min(1, Math.max(0, y)),
        });
      }
      break;
    }
    case 'rename': {
      const { lobby, player } = mustJoined(ws);
      player.name = cleanText(msg.name, 16) || player.name;
      lobby.broadcastState();
      break;
    }
    case 'leave': {
      const lobby = ws._lobby;
      if (lobby) {
        lobby.removePlayer(ws);
        ws._lobby = null;
        sendTo(ws, 'left', {});
      }
      break;
    }
    default:
      break;
  }
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => {
    ws.isAlive = true;
  });
  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;
    try {
      handle(ws, msg);
    } catch (err) {
      sendTo(ws, 'error', err instanceof ApiError
        ? { code: err.code, params: err.params }
        : { code: 'unknown' });
    }
  });
  ws.on('close', () => {
    if (ws._lobby) ws._lobby.removePlayer(ws);
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping(() => {});
  }
}, 30000);

setInterval(() => {
  const now = Date.now();
  for (const [code, lobby] of lobbies) {
    if (lobby.socks.size > 0) {
      lobby.emptySince = null;
      continue;
    }
    if (lobby.emptySince == null) {
      lobby.emptySince = now;
    } else if (now - lobby.emptySince > EMPTY_TTL_MS) {
      if (lobby.endTimer) clearTimeout(lobby.endTimer);
      lobbies.delete(code);
    }
  }
}, 30000);

function start(port = DEFAULT_PORT) {
  return new Promise((resolve) => {
    server.listen(port, () => {
      const urls = [`http://localhost:${port}`];
      for (const infos of Object.values(os.networkInterfaces())) {
        for (const info of infos || []) {
          if (info.family === 'IPv4' && !info.internal) urls.push(`http://${info.address}:${port}`);
        }
      }
      console.log('💣 Démineur multijoueur démarré :');
      for (const u of urls) console.log('   ' + u);
      resolve(server);
    });
  });
}

if (require.main === module) {
  start(Number(process.env.PORT) || DEFAULT_PORT);
}

module.exports = { start, server, wss, lobbies, Lobby };
