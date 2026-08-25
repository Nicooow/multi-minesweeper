(() => {
  'use strict';

  const $ = (sel) => document.querySelector(sel);

  const ui = {
    home: $('#home'),
    game: $('#game'),
    btnCreate: $('#btn-create'),
    inputCode: $('#input-code'),
    btnJoin: $('#btn-join'),
    roomCode: $('#room-code'),
    roomLock: $('#room-lock'),
    btnCopy: $('#btn-copy'),
    btnQuit: $('#btn-quit'),
    board: $('#board'),
    boardScroll: $('#board-scroll'),
    banner: $('#banner'),
    bannerTitle: $('#banner-title'),
    bannerSub: $('#banner-sub'),
    minesLeft: $('#mines-left'),
    timer: $('#timer'),
    phaseBadge: $('#phase-badge'),
    players: $('#players'),
    selDiff: $('#set-diff'),
    inW: $('#set-w'),
    inH: $('#set-h'),
    inM: $('#set-m'),
    rowCustom: $('#row-custom'),
    btnSettings: $('#btn-settings'),
    setNote: $('#set-note'),
    chatLog: $('#chat-log'),
    chatForm: $('#chat-form'),
    chatInput: $('#chat-input'),
    cursors: $('#cursors'),
    toast: $('#toast'),
    lobbyList: $('#lobby-list'),
    lobbyEmpty: $('#lobby-empty'),
    btnRefresh: $('#btn-refresh'),
    modal: $('#modal'),
    modalTitle: $('#modal-title'),
    modalNameRow: $('#modal-name-row'),
    modalInput: $('#modal-input'),
    modalPassRow: $('#modal-pass-row'),
    modalPassLabel: $('#modal-pass-label'),
    modalPassword: $('#modal-password'),
    modalOk: $('#modal-ok'),
    modalCancel: $('#modal-cancel'),
    modalRand: $('#modal-rand'),
  };

  let socket = null;
  let myId = null;
  let state = null;
  let wantGame = false;
  let session = null;
  let everConnected = false;
  const pendingOpen = [];

  const GAP = 2;
  let builtDims = null;
  let prevHtml = null;
  let suppressClickUntil = 0;
  const cursorEls = new Map();
  let lastCursorSent = 0;

  function send(event, data) {
    if (socket && socket.connected) socket.emit(event, data || {});
  }

  let toastTimer = null;
  function toast(msg) {
    ui.toast.textContent = msg;
    ui.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 2800);
  }

  function connect() {
    return new Promise((resolve) => {
      if (!socket) {
        // Socket.IO négocie en HTTP long-polling puis bascule en WebSocket
        // quand c'est possible ; si le WebSocket est bloqué (VPN…), le
        // long-polling reste utilisé, sans configuration côté client.
        socket = io();
        socket.on('connect', () => {
          const reconnected = everConnected;
          everConnected = true;
          pendingOpen.splice(0).forEach((fn) => fn());
          if (reconnected) onReconnected();
        });
        socket.on('disconnect', () => {
          if (wantGame) toast(I18N.t('connLost'));
        });
        // Les événements serveur portent le nom du message : on reconstruit
        // l'enveloppe { type, ... } pour la table de dispatch existante.
        socket.onAny((event, data) =>
          handleMessage(Object.assign({ type: event }, data)));
      }
      if (socket.connected) resolve();
      else pendingOpen.push(resolve);
    });
  }

  // Après une coupure réseau : Socket.IO a déjà reconnecté, il faut
  // réintégrer le lobby (ou rafraîchir la liste des salons).
  function onReconnected() {
    if (wantGame && session) {
      if (session.code) send('join', { code: session.code, name: session.name, password: session.password });
      else send('create', { name: session.name, password: session.password });
    } else {
      requestLobbyList();
    }
  }

  function handleMessage(msg) {
    switch (msg.type) {
      case 'init':
        myId = msg.youId;
        applyState(msg.state);
        enterGame();
        break;
      case 'sync':
        applyState(msg.state);
        break;
      case 'chat':
        addChatLine(msg);
        break;
      case 'cursor':
        onRemoteCursor(msg);
        break;
      case 'lobbyList':
        renderLobbyList(msg.lobbies || []);
        break;
      case 'error':
        onError(msg);
        break;
      default:
        break;
    }
  }

  function onError(msg) {
    toast('⚠️ ' + I18N.t('err_' + msg.code, msg.params));
    if ((msg.code === 'lobbyNotFound' || msg.code === 'lobbyFull') && wantGame) resetToHome();
    // Salon protégé : (re)demander le mot de passe, nom présaisi.
    if ((msg.code === 'passwordRequired' || msg.code === 'wrongPassword')
      && wantGame && session && session.code) {
      askModal({
        title: I18N.t('joinTitle', { code: session.code }),
        withName: true,
        name: session.name,
        passMode: 'required',
        onSubmit: (name, password) => {
          session = { code: session.code, name, password };
          send('join', { code: session.code, name, password });
        },
      });
    }
  }

  function applyState(st) {
    const dimsChanged =
      !state ||
      state.settings.width !== st.settings.width ||
      state.settings.height !== st.settings.height;
    state = st;
    if (session) session.code = st.code;
    renderHeader();
    renderPlayers();
    renderStatus();
    renderSettingsPanel();
    renderBanner();
    if (dimsChanged || !builtDims) buildBoard();
    updateBoard();
  }

  function enterGame() {
    ui.home.classList.add('hidden');
    ui.game.classList.remove('hidden');
    document.body.classList.add('in-game');
    requestAnimationFrame(layoutBoard);
  }

  function resetToHome() {
    wantGame = false;
    session = null;
    state = null;
    myId = null;
    ui.game.classList.add('hidden');
    ui.home.classList.remove('hidden');
    document.body.classList.remove('in-game');
    ui.board.innerHTML = '';
    builtDims = null;
    prevHtml = null;
    ui.chatLog.innerHTML = '';
    for (const [, entry] of cursorEls) entry.wrap.remove();
    cursorEls.clear();
    history.replaceState(null, '', '/');
    document.title = I18N.t('appTitle');
    requestLobbyList();
  }

  function savedName() {
    return localStorage.getItem('dm-name') || '';
  }

  function saveName(name) {
    try { localStorage.setItem('dm-name', name); } catch {}
  }

  const ADJ = ['Rapide', 'Astucieux', 'Furtif', 'Brave', 'Turbo', 'Cosmique', 'Sauvage', 'Adroit'];
  const NOUN = ['Panda', 'Renard', 'Koala', 'Lynx', 'Taupe', 'Hibou', 'Castor', 'Furet'];
  function randomName() {
    return NOUN[Math.floor(Math.random() * NOUN.length)] + ADJ[Math.floor(Math.random() * ADJ.length)];
  }

  let askCb = null;
  // opts : { title, withName, name, passMode } — passMode : false | 'optional' | 'required'
  function askModal(opts) {
    ui.modalTitle.textContent = opts.title;
    ui.modalNameRow.classList.toggle('hidden', !opts.withName);
    if (opts.withName) ui.modalInput.value = opts.name || savedName() || randomName();
    const passOn = !!opts.passMode;
    ui.modalPassRow.classList.toggle('hidden', !passOn);
    if (passOn) {
      ui.modalPassLabel.textContent =
        I18N.t(opts.passMode === 'required' ? 'passwordRequiredLabel' : 'passwordOptional');
      ui.modalPassword.value = '';
    }
    ui.modal.classList.remove('hidden');
    setTimeout(() => (opts.withName ? ui.modalInput : ui.modalPassword).focus(), 30);
    askCb = opts.onSubmit;
  }

  function confirmModal() {
    let name = ui.modalInput.value.trim().slice(0, 16);
    if (!name) name = randomName();
    saveName(name);
    const password = ui.modalPassword.value;
    ui.modal.classList.add('hidden');
    const cb = askCb;
    askCb = null;
    if (cb) cb(name, password);
  }

  ui.modalOk.addEventListener('click', confirmModal);
  ui.modalCancel.addEventListener('click', () => {
    ui.modal.classList.add('hidden');
    askCb = null;
    resetToHome();
  });
  ui.modalRand.addEventListener('click', () => { ui.modalInput.value = randomName(); });
  [ui.modalInput, ui.modalPassword].forEach((el) =>
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); confirmModal(); }
    }));

  ui.btnCreate.addEventListener('click', async () => {
    await connect();
    askModal({
      title: I18N.t('createLobby'),
      withName: true,
      passMode: 'optional',
      onSubmit: (name, password) => {
        wantGame = true;
        session = { code: null, name, password };
        send('create', { name, password });
      },
    });
  });

  async function startJoin(code) {
    await connect();
    askModal({
      title: I18N.t('joinTitle', { code }),
      withName: true,
      passMode: false,
      onSubmit: (name) => {
        wantGame = true;
        session = { code, name };
        send('join', { code, name });
      },
    });
  }

  ui.btnJoin.addEventListener('click', () => {
    const code = ui.inputCode.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 5) {
      toast(I18N.t('codeLength'));
      return;
    }
    startJoin(code);
  });

  ui.inputCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') ui.btnJoin.click();
  });

  const lobbyParam = new URLSearchParams(location.search).get('lobby');
  if (lobbyParam) {
    ui.inputCode.value = lobbyParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  }

  // ---- Liste publique des salons (accueil) ----

  let lastLobbies = null;
  function settingsLabel(s) {
    const preset = { debutant: 'diffDebutant', intermediaire: 'diffIntermediaire', expert: 'diffExpert' }[s.difficulty];
    return preset
      ? I18N.t(preset)
      : `${s.width}×${s.height} · ${s.mines} ${I18N.t('minesWord')}`;
  }

  function requestLobbyList() {
    if (!wantGame && socket && socket.connected) send('list');
  }

  function renderLobbyList(list) {
    lastLobbies = list;
    ui.lobbyList.innerHTML = '';
    ui.lobbyEmpty.classList.toggle('hidden', list.length > 0);
    for (const L of list) {
      const full = L.playerCount >= L.maxPlayers;
      const row = document.createElement('div');
      row.className = 'lobby-row' + (full ? ' full' : '');
      if (L.hasPassword) {
        const lock = document.createElement('span');
        lock.className = 'lock';
        lock.title = I18N.t('lockTitle');
        lock.textContent = '🔒';
        row.appendChild(lock);
      }
      const codeEl = document.createElement('b');
      codeEl.className = 'code';
      codeEl.textContent = L.code;
      row.appendChild(codeEl);
      const cnt = document.createElement('span');
      cnt.className = 'cnt';
      cnt.textContent = `👥 ${L.playerCount}/${L.maxPlayers}`;
      row.appendChild(cnt);
      const cfg = document.createElement('span');
      cfg.className = 'cfg';
      cfg.title = settingsLabel(L.settings);
      cfg.textContent = settingsLabel(L.settings);
      row.appendChild(cfg);
      const btn = document.createElement('button');
      btn.className = 'mini';
      btn.disabled = full;
      btn.textContent = I18N.t('join');
      btn.addEventListener('click', () => startJoin(L.code));
      row.appendChild(btn);
      ui.lobbyList.appendChild(row);
    }
  }

  ui.btnRefresh.addEventListener('click', requestLobbyList);
  setInterval(requestLobbyList, 4000);

  // Connexion dès l'accueil pour alimenter la liste des salons.
  connect().then(requestLobbyList);

  ui.btnQuit.addEventListener('click', () => {
    send('leave');
    resetToHome();
  });

  ui.btnCopy.addEventListener('click', async () => {
    if (!state) return;
    const url = `${location.origin}/?lobby=${state.code}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(I18N.t('linkCopied'));
    } catch {
      window.prompt(I18N.t('copyPrompt'), url);
    }
  });

  function flagSvg(color) {
    return `<svg class="ic" viewBox="0 0 24 24"><path d="M6 21V3" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/><path d="M6 4h11.5l-3.4 3.8L17.5 11.5H6z" fill="${color}"/></svg>`;
  }

  function mineSvg() {
    return `<svg class="ic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5.2" fill="#0d1322"/><g stroke="#0d1322" stroke-width="2" stroke-linecap="round"><line x1="12" y1="3" x2="12" y2="6.4"/><line x1="12" y1="17.6" x2="12" y2="21"/><line x1="3" y1="12" x2="6.4" y2="12"/><line x1="17.6" y1="12" x2="21" y2="12"/><line x1="5.6" y1="5.6" x2="8" y2="8"/><line x1="16" y1="16" x2="18.4" y2="18.4"/><line x1="18.4" y1="5.6" x2="16" y2="8"/><line x1="8" y1="16" x2="5.6" y2="18.4"/></g><circle cx="10.4" cy="10.4" r="1.5" fill="#e8edf7"/></svg>`;
  }

  function ownerColor(id) {
    if (!id || !state) return '#94a3b8';
    const p = state.players.find((p) => p.id === id);
    return p ? p.color : '#94a3b8';
  }

  function buildBoard() {
    const w = state.settings.width;
    const h = state.settings.height;
    ui.board.innerHTML = '';
    ui.board.style.gridTemplateColumns = `repeat(${w}, var(--cell))`;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < w * h; i++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.i = i;
      frag.appendChild(cell);
    }
    ui.board.appendChild(frag);
    builtDims = [w, h];
    prevHtml = null;
    layoutBoard();
  }

  function layoutBoard() {
    if (!builtDims) return;
    const [w, h] = builtDims;
    const rect = ui.boardScroll.getBoundingClientRect();
    const availW = rect.width - 24;
    const availH = rect.height - 24;
    const size = Math.floor(Math.min(
      40,
      (availW - (w - 1) * GAP) / w,
      (availH - (h - 1) * GAP) / h
    ));
    ui.board.style.setProperty('--cell', Math.max(16, size) + 'px');
  }

  window.addEventListener('resize', layoutBoard);

  function updateBoard() {
    if (!builtDims || !state) return;
    const kids = ui.board.children;
    const cells = state.cells;
    const nums = state.nums;
    const flags = state.flags;
    const ended = state.phase === 'ended';
    for (let i = 0; i < kids.length; i++) {
      let html = '';
      let cls = 'cell';
      const c = cells[i];
      if (c === 1) {
        cls += ' open';
        const nv = nums ? nums[i] : 0;
        if (nv === -1) {
          html = mineSvg();
          if (i === state.culpritIndex) cls += ' boom';
        } else if (nv > 0) {
          html = `<span class="num n${nv}">${nv}</span>`;
        }
      } else if (c === 2) {
        cls += ' flagged';
        html = flagSvg(ownerColor(flags[i]));
        if (ended && state.wrongFlags.includes(i)) cls += ' wrong';
      }
      const sig = cls + '\u0000' + html;
      if (prevHtml && prevHtml[i] === sig) continue;
      kids[i].className = cls;
      kids[i].innerHTML = html;
      if (!prevHtml) prevHtml = [];
      prevHtml[i] = sig;
    }
  }

  ui.board.addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell || Date.now() < suppressClickUntil) return;
    if (!state || state.phase === 'ended') return;
    const i = +cell.dataset.i;
    const c = state.cells[i];
    if (c === 0) {
      send('reveal', { index: i });
    } else if (c === 1 && state.nums && state.nums[i] > 0) {
      send('chord', { index: i });
    }
  });

  ui.board.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const cell = e.target.closest('.cell');
    if (!cell || !state || state.phase === 'ended') return;
    send('flag', { index: +cell.dataset.i });
  });

  ui.board.addEventListener('auxclick', (e) => {
    if (e.button !== 1) return;
    e.preventDefault();
    const cell = e.target.closest('.cell');
    if (cell && state && state.phase !== 'ended' && state.cells[+cell.dataset.i] === 1) {
      send('chord', { index: +cell.dataset.i });
    }
  });

  let lpTimer = null;
  ui.board.addEventListener('touchstart', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    lpTimer = setTimeout(() => {
      suppressClickUntil = Date.now() + 700;
      if (navigator.vibrate) navigator.vibrate(25);
      if (state && state.phase !== 'ended') send('flag', { index: +cell.dataset.i });
    }, 420);
  }, { passive: true });

  ['touchend', 'touchcancel', 'touchmove'].forEach((ev) =>
    ui.board.addEventListener(ev, () => clearTimeout(lpTimer), { passive: true })
  );

  function sendCursor(x, y) {
    if (!wantGame) return;
    const now = performance.now();
    if (now - lastCursorSent < 60) return;
    lastCursorSent = now;
    send('cursor', { x, y });
  }

  window.addEventListener('mousemove', (e) =>
    sendCursor(e.clientX / innerWidth, e.clientY / innerHeight)
  );

  window.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (t) sendCursor(t.clientX / innerWidth, t.clientY / innerHeight);
  }, { passive: true });

  function onRemoteCursor(msg) {
    if (!state) return;
    let entry = cursorEls.get(msg.id);
    if (!entry) {
      const wrap = document.createElement('div');
      wrap.className = 'cursor';
      wrap.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 2l16 8.6-7.2 1.5-3.3 6.7z"/></svg><span class="tag"></span>';
      ui.cursors.appendChild(wrap);
      entry = { wrap, tag: wrap.querySelector('.tag'), timer: null };
      cursorEls.set(msg.id, entry);
    }
    const p = state.players.find((p) => p.id === msg.id);
    if (!p) {
      entry.wrap.remove();
      cursorEls.delete(msg.id);
      return;
    }
    entry.wrap.style.setProperty('--c', p.color);
    entry.tag.textContent = p.name;
    entry.wrap.style.left = msg.x * 100 + '%';
    entry.wrap.style.top = msg.y * 100 + '%';
    entry.wrap.classList.add('live');
    clearTimeout(entry.timer);
    entry.timer = setTimeout(() => entry.wrap.classList.remove('live'), 2600);
  }

  function addChatLine(m) {
    const nearBottom = ui.chatLog.scrollHeight - ui.chatLog.scrollTop - ui.chatLog.clientHeight < 60;
    const line = document.createElement('div');
    if (m.system) {
      line.className = 'line sys';
      const params = Object.assign({}, m.params);
      if (!params.name) params.name = I18N.t('someone');
      line.textContent = m.key ? I18N.t(m.key, params) : m.text;
    } else {
      line.className = 'line';
      const b = document.createElement('b');
      b.style.color = m.color;
      b.textContent = m.name + ' : ';
      line.appendChild(b);
      line.appendChild(document.createTextNode(m.text));
    }
    ui.chatLog.appendChild(line);
    while (ui.chatLog.children.length > 200) ui.chatLog.firstChild.remove();
    if (nearBottom) ui.chatLog.scrollTop = ui.chatLog.scrollHeight;
  }

  ui.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = ui.chatInput.value.trim().slice(0, 300);
    if (!text) return;
    send('chat', { text });
    ui.chatInput.value = '';
  });

  function renderHeader() {
    ui.roomCode.textContent = state.code;
    ui.roomLock.classList.toggle('hidden', !state.hasPassword);
    document.title = `${state.code} · ${I18N.t('appTitle')}`;
  }

  function renderPlayers() {
    ui.players.innerHTML = '';
    for (const p of state.players) {
      const li = document.createElement('li');
      const dot = document.createElement('span');
      dot.className = 'dot';
      dot.style.background = p.color;
      dot.style.color = p.color;
      li.appendChild(dot);
      const name = document.createElement('span');
      name.className = 'pname';
      name.textContent = p.name + (p.id === myId ? ' ' + I18N.t('you') : '');
      li.appendChild(name);
      if (p.isOwner) {
        const crown = document.createElement('span');
        crown.className = 'crown';
        crown.title = I18N.t('hostTitle');
        crown.textContent = '👑';
        li.appendChild(crown);
      }
      const wins = document.createElement('span');
      wins.className = 'wins';
      wins.title = I18N.t('winsTitle');
      wins.textContent = '🏆 ' + p.wins;
      li.appendChild(wins);
      ui.players.appendChild(li);
    }
    const ids = new Set(state.players.map((p) => p.id));
    for (const [id, entry] of cursorEls) {
      if (!ids.has(id)) {
        entry.wrap.remove();
        cursorEls.delete(id);
      }
    }
  }

  function setVal(el, v) {
    if (document.activeElement !== el) el.value = v;
  }

  function renderSettingsPanel() {
    const s = state.settings;
    setVal(ui.selDiff, s.difficulty);
    setVal(ui.inW, s.width);
    setVal(ui.inH, s.height);
    setVal(ui.inM, s.mines);
    ui.rowCustom.classList.toggle('hidden', s.difficulty !== 'personnalise');
    const isOwner = state.owner === myId;
    const locked = state.phase === 'playing';
    const can = isOwner && !locked;
    [ui.selDiff, ui.inW, ui.inH, ui.inM, ui.btnSettings].forEach((el) => (el.disabled = !can));
    ui.setNote.textContent = !isOwner
      ? I18N.t('noteNotHost')
      : locked
        ? I18N.t('noteLocked')
        : '';
  }

  ui.selDiff.addEventListener('change', () => {
    ui.rowCustom.classList.toggle('hidden', ui.selDiff.value !== 'personnalise');
  });

  ui.btnSettings.addEventListener('click', () => {
    send('settings', {
      difficulty: ui.selDiff.value,
      width: +ui.inW.value || 9,
      height: +ui.inH.value || 9,
      mines: +ui.inM.value || 10,
    });
  });

  function fmt(ms) {
    const s = Math.floor(ms / 1000);
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  function renderStatus() {
    const flagN = state.flags.reduce((a, f) => a + (f ? 1 : 0), 0);
    ui.minesLeft.textContent = '🚩 ' + Math.max(0, state.settings.mines - flagN);
    ui.phaseBadge.textContent =
      state.phase === 'waiting' ? I18N.t('phaseWaiting')
        : state.phase === 'playing' ? I18N.t('phasePlaying') : I18N.t('phaseEnded');
    ui.phaseBadge.className = 'badge ' + state.phase;
    tick();
  }

  function tick() {
    if (!state) return;
    let ms = 0;
    if (state.phase === 'playing' && state.startedAt) ms = Date.now() - state.startedAt;
    else if (state.phase === 'ended' && state.lastResult) ms = state.lastResult.timeMs;
    ui.timer.textContent = '⏱ ' + fmt(ms);
    if (state.phase === 'ended' && state.lastResult) {
      const remain = Math.max(0, state.lastResult.endsAt - Date.now());
      ui.bannerSub.textContent = I18N.t('nextGrid', { sec: Math.ceil(remain / 1000) });
    }
  }

  setInterval(tick, 500);

  function renderBanner() {
    if (state.phase !== 'ended' || !state.lastResult) {
      ui.banner.classList.add('hidden');
      return;
    }
    const r = state.lastResult;
    ui.banner.classList.remove('hidden');
    ui.banner.classList.toggle('win', r.win);
    ui.banner.classList.toggle('lose', !r.win);
    ui.bannerTitle.textContent = r.win
      ? I18N.t('bannerWin', { time: (r.timeMs / 1000).toFixed(1) })
      : I18N.t('bannerLose', { name: r.culpritName || I18N.t('someone') });
  }

  // Re-render des textes dynamiques quand la langue change.
  window.addEventListener('langchange', () => {
    if (!state) return;
    renderHeader();
    renderPlayers();
    renderStatus();
    renderSettingsPanel();
    renderBanner();
    if (lastLobbies) renderLobbyList(lastLobbies);
  });
})();
