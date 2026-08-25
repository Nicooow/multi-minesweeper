'use strict';

const assert = require('assert');
const { io } = require('socket.io-client');
const { start, server } = require('../server.js');

const PORT = 3107;
const delay = (ms) => new Promise((r) => setTimeout(r, ms));

// opts.transports permet d'épingler un client sur le long-polling pour
// vérifier le repli quand le WebSocket est indisponible.
function makeClient(label, opts = {}) {
  const socket = io(`http://127.0.0.1:${PORT}`, opts);
  const seen = [];
  const waiters = [];
  // Les événements Socket.IO portent le type du message : on reconstruit
  // l'enveloppe { type, ... } utilisée par les assertions.
  socket.onAny((event, data) => {
    const msg = Object.assign({ type: event }, data);
    seen.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      const w = waiters[i];
      if (w.types.includes(msg.type) && (!w.pred || w.pred(msg, seen))) {
        waiters.splice(i, 1);
        clearTimeout(w.to);
        w.resolve(msg);
      }
    }
  });
  return {
    socket,
    seen,
    label,
    opened: new Promise((res, rej) => {
      socket.on('connect', res);
      socket.on('connect_error', rej);
    }),
    send: (o) => {
      const { type, ...data } = o;
      socket.emit(type, data);
    },
    wait(types, pred, ms = 5000) {
      const typeArr = Array.isArray(types) ? types : [types];
      return new Promise((resolve, reject) => {
        const found = seen.find((m) => typeArr.includes(m.type) && (!pred || pred(m, seen)));
        if (found) return resolve(found);
        const w = {
          types: typeArr,
          pred,
          resolve,
          to: setTimeout(() => {
            const idx = waiters.indexOf(w);
            if (idx >= 0) waiters.splice(idx, 1);
            reject(new Error(`${label} : timeout en attendant ${typeArr.join('/')}`));
          }, ms),
        };
        waiters.push(w);
      });
    },
    latest(type) {
      for (let i = seen.length - 1; i >= 0; i--) if (seen[i].type === type) return seen[i];
      return null;
    },
    close: () => new Promise((r) => {
      if (!socket.connected) return r();
      socket.on('disconnect', r);
      socket.disconnect();
    }),
  };
}

async function main() {
  await start(PORT);

  const alice = makeClient('alice');
  const bob = makeClient('bob');
  await Promise.all([alice.opened, bob.opened]);

  alice.send({ type: 'create', name: 'Alice', password: 's3cret' });
  const init = await alice.wait('init');
  const code = init.state.code;
  const aliceId = init.youId;
  assert.strictEqual(init.state.hasPassword, true);
  console.log('✓ lobby créé avec mot de passe :', code);

  bob.send({ type: 'join', code, name: 'Bob' });
  await bob.wait('error', (m) => m.code === 'passwordRequired');
  console.log('✓ accès refusé sans mot de passe');

  bob.send({ type: 'join', code, name: 'Bob', password: 'mauvais' });
  await bob.wait('error', (m) => m.code === 'wrongPassword');
  console.log('✓ accès refusé avec un mauvais mot de passe');

  bob.send({ type: 'join', code, name: 'Bob', password: 's3cret' });
  const bobInit = await bob.wait('init');
  const bobId = bobInit.youId;
  await bob.wait('sync', (m) => m.state.players.length === 2);
  assert.notStrictEqual(aliceId, bobId);
  const joined = await alice.wait('chat', (m) => m.system
    && m.key === 'sysJoined' && m.params.name === 'Bob');
  assert.ok(joined);
  console.log('✓ Bob a rejoint (2 joueurs, message système à clé)');

  // Client resté en long-polling pur : prouve que le repli fonctionne.
  const watcher = makeClient('watcher', { transports: ['polling'] });
  await watcher.opened;
  watcher.send({ type: 'list' });
  const wl = await watcher.wait('lobbyList', (m) => m.lobbies.some((l) => l.code === code));
  const entry = wl.lobbies.find((l) => l.code === code);
  assert.strictEqual(entry.playerCount, 2);
  assert.strictEqual(entry.maxPlayers, 8);
  assert.strictEqual(entry.hasPassword, true);
  assert.strictEqual(entry.settings.width, 9);
  assert.strictEqual(entry.phase, 'waiting');
  console.log('✓ liste publique des salons visible depuis l\'accueil');

  alice.send({ type: 'chat', text: 'salut !' });
  const chat = await bob.wait('chat', (m) => m.text === 'salut !');
  assert.strictEqual(chat.from, aliceId);
  assert.strictEqual(chat.name, 'Alice');
  console.log('✓ chat relayé avec couleur/nom');

  alice.send({ type: 'cursor', x: 0.4, y: 0.6 });
  const cur = await bob.wait('cursor', (m) => m.id === aliceId);
  assert.strictEqual(cur.x, 0.4);
  await delay(150);
  assert.ok(!alice.seen.some((m) => m.type === 'cursor'), "écho du curseur reçu par l'émetteur");
  console.log("✓ curseurs synchronisés sans écho");

  alice.send({ type: 'flag', index: 0 });
  const fs = await bob.wait('sync', (m) => m.state.flags[0] === aliceId);
  assert.strictEqual(fs.state.flags[0], aliceId);
  assert.strictEqual(fs.state.cells[0], 2);
  console.log('✓ drapeau attribué à son joueur');

  alice.send({ type: 'flag', index: 0 });
  const fu = await bob.wait('sync', (m, s) => s.indexOf(m) > s.indexOf(fs)
    && m.state.flags[0] === null && m.state.cells[0] === 0);
  assert.ok(fu);
  console.log('✓ drapeau retiré');

  alice.send({ type: 'settings', difficulty: 'personnalise', width: 5, height: 5, mines: 1 });
  const st = await bob.wait('sync', (m) => m.state.settings.width === 5 && m.state.settings.mines === 1);
  assert.strictEqual(st.state.phase, 'waiting');
  console.log('✓ paramètres appliqués (grille 5×5, 1 mine)');

  alice.send({ type: 'reveal', index: 12 });
  // Sur une petite grille, le premier flood peut atteindre le seuil de victoire
  // d'un coup : la partie passe alors directement de « waiting » à « ended ».
  const first = await alice.wait('sync', (m) => m.state.phase === 'playing' || m.state.phase === 'ended');
  console.log(first.state.phase === 'ended'
    ? '✓ premier clic suffisant, grille terminée d\u2019entrée'
    : '✓ première case sûre, manche lancée');

  let end = null;
  if (first.state.phase === 'ended') end = first;
  for (let k = 0; k < 40 && !end; k++) {
    const snap = alice.latest('sync');
    if (snap.state.phase === 'ended') { end = snap; break; }
    const idx = snap.state.cells.findIndex((c) => c === 0);
    assert.ok(idx >= 0, 'cases cachées restantes mais partie non terminée');
    const before = snap.state.revealedCount;
    alice.send({ type: 'reveal', index: idx });
    await alice.wait('sync', (m) => m.state.phase === 'ended' || m.state.revealedCount > before, 4000);
  }
  assert.ok(end, 'la partie aurait dû se terminer');
  assert.ok(end.state.lastResult, 'résultat absent');
  console.log(`✓ partie terminée (${end.state.lastResult.win ? 'gagnée' : 'perdue'})`);

  const afterEnd = await alice.wait('sync', (m) => m.state.phase === 'waiting', 9000);
  assert.strictEqual(afterEnd.state.nums, null);
  console.log('✓ nouvelle grille générée automatiquement');

  await Promise.all([alice.close(), bob.close(), watcher.close()]);
  await delay(120);
  server.close();
  console.log('\nTous les tests sont passés ✔');
  process.exit(0);
}

main().catch((err) => {
  console.error('✗ Échec :', err.message);
  process.exit(1);
});
