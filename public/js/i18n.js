(() => {
  'use strict';

  const DICTS = {
    fr: {
      appTitle: 'Démineur Multijoueur',

      // Écran d'accueil
      brandHome: 'Démineur',
      multiplayer: 'Multijoueur',
      tagline: 'Le jeu classique, à plusieurs sur la même grille en temps réel. Drapeaux colorés, curseurs partagés et discussion intégrée.',
      createLobby: 'Créer un lobby',
      join: 'Rejoindre',
      hint: 'Créez un lobby puis partagez le lien ou le code à vos amis.',
      joinTitle: 'Rejoindre {code}',

      // Liste des salons
      openLobbies: 'Salons ouverts',
      noLobbies: 'Aucun salon ouvert pour le moment.',
      refreshTitle: 'Rafraîchir la liste',
      minesWord: 'mines',

      // En-tête
      brand: '💣 Démineur',
      lobbyLabel: 'Lobby',
      copyLink: '🔗 Copier le lien',
      copyLinkTitle: 'Copier le lien d’invitation',
      themeToggle: 'Basculer thème clair/sombre',
      quit: 'Quitter',

      // Statut
      phaseWaiting: 'En attente',
      phasePlaying: 'En jeu',
      phaseEnded: 'Terminé',

      // Panneaux
      players: 'Joueurs',
      lobbySettings: 'Paramètres du lobby',
      difficulty: 'Difficulté',
      diffDebutant: 'Débutant · 9×9 · 10 mines',
      diffIntermediaire: 'Intermédiaire · 16×16 · 40 mines',
      diffExpert: 'Expert · 30×16 · 99 mines',
      diffCustom: 'Personnalisée…',
      width: 'Largeur',
      height: 'Hauteur',
      mines: 'Mines',
      applySettings: 'Appliquer et recommencer',
      chat: 'Discussion',
      chatPlaceholder: 'Écrire un message…',

      // Modale
      yourName: 'Votre nom',
      nicknamePlaceholder: 'Pseudonyme',
      randomNameTitle: 'Nom aléatoire',
      letsGo: 'C’est parti !',
      cancel: 'Annuler',
      passwordOptional: 'Mot de passe (optionnel)',
      passwordRequiredLabel: 'Mot de passe requis',
      passwordPlaceholder: 'Mot de passe',

      // Salon protégé
      lockTitle: 'Salon protégé par mot de passe',

      // Dynamique
      you: '(vous)',
      hostTitle: 'Hôte du lobby',
      winsTitle: 'Manches gagnées',
      connLost: '⚠️ Connexion perdue, reconnexion…',
      codeLength: 'Le code du lobby contient 5 caractères.',
      linkCopied: '🔗 Lien copié ! Partagez-le pour rejoindre le lobby.',
      copyPrompt: 'Copiez ce lien :',
      bannerWin: '🎉 Grille réussie en {time} s !',
      bannerLose: '💥 {name} a touché une mine…',
      someone: 'Quelqu’un',
      nextGrid: 'Nouvelle grille dans {sec} s…',
      noteNotHost: "Seul l'hôte peut modifier les paramètres.",
      noteLocked: 'Partie en cours — modifiable entre les manches.',

      // Erreurs serveur (codes)
      err_notInLobby: 'Vous n’êtes pas dans un lobby.',
      err_lobbyFull: 'Lobby complet (8 joueurs maximum).',
      err_saturated: 'Serveur saturé, réessayez dans un instant.',
      err_lobbyNotFound: 'Lobby introuvable. Vérifiez le code.',
      err_alreadyInLobby: 'Vous êtes déjà dans un lobby.',
      err_hostOnly: "Seul l'hôte peut modifier les paramètres.",
      err_duringGame: 'Impossible pendant une partie.',
      err_passwordRequired: 'Ce salon est protégé par un mot de passe.',
      err_wrongPassword: 'Mot de passe incorrect.',
      err_unknown: 'Une erreur est survenue.',

      // Messages système (codes)
      sysJoined: '👋 {name} a rejoint le lobby.',
      sysLeft: '⛔ {name} est parti.',
      sysSettings: '⚙️ Paramètres mis à jour.',
      sysWin: '🎉 Grille réussie en {time} s !',
      sysLoss: '💥 {name} a touché une mine.',
    },

    en: {
      appTitle: 'Multiplayer Minesweeper',

      // Home screen
      brandHome: 'Minesweeper',
      multiplayer: 'Multiplayer',
      tagline: 'The classic game, together on the same board in real time. Colored flags, shared cursors and built-in chat.',
      createLobby: 'Create a lobby',
      join: 'Join',
      hint: 'Create a lobby then share the link or code with your friends.',
      joinTitle: 'Join {code}',

      // Lobby list
      openLobbies: 'Open lobbies',
      noLobbies: 'No open lobbies right now.',
      refreshTitle: 'Refresh the list',
      minesWord: 'mines',

      // Header
      brand: '💣 Minesweeper',
      lobbyLabel: 'Lobby',
      copyLink: '🔗 Copy link',
      copyLinkTitle: 'Copy the invite link',
      themeToggle: 'Toggle light/dark theme',
      quit: 'Leave',

      // Status
      phaseWaiting: 'Waiting',
      phasePlaying: 'In game',
      phaseEnded: 'Finished',

      // Panels
      players: 'Players',
      lobbySettings: 'Lobby settings',
      difficulty: 'Difficulty',
      diffDebutant: 'Beginner · 9×9 · 10 mines',
      diffIntermediaire: 'Intermediate · 16×16 · 40 mines',
      diffExpert: 'Expert · 30×16 · 99 mines',
      diffCustom: 'Custom…',
      width: 'Width',
      height: 'Height',
      mines: 'Mines',
      applySettings: 'Apply and restart',
      chat: 'Chat',
      chatPlaceholder: 'Type a message…',

      // Modal
      yourName: 'Your name',
      nicknamePlaceholder: 'Nickname',
      randomNameTitle: 'Random name',
      letsGo: 'Let’s go!',
      cancel: 'Cancel',
      passwordOptional: 'Password (optional)',
      passwordRequiredLabel: 'Password required',
      passwordPlaceholder: 'Password',

      // Protected lobby
      lockTitle: 'Password-protected lobby',

      // Dynamic
      you: '(you)',
      hostTitle: 'Lobby host',
      winsTitle: 'Rounds won',
      connLost: '⚠️ Connection lost, reconnecting…',
      codeLength: 'The lobby code has 5 characters.',
      linkCopied: '🔗 Link copied! Share it to join the lobby.',
      copyPrompt: 'Copy this link:',
      bannerWin: '🎉 Board cleared in {time} s!',
      bannerLose: '💥 {name} hit a mine…',
      someone: 'Someone',
      nextGrid: 'New board in {sec} s…',
      noteNotHost: 'Only the host can change the settings.',
      noteLocked: 'Game in progress — editable between rounds.',

      // Server errors (codes)
      err_notInLobby: 'You are not in a lobby.',
      err_lobbyFull: 'Lobby full (8 players max).',
      err_saturated: 'Server busy, please try again shortly.',
      err_lobbyNotFound: 'Lobby not found. Check the code.',
      err_alreadyInLobby: 'You are already in a lobby.',
      err_hostOnly: 'Only the host can change the settings.',
      err_duringGame: 'Not allowed during a game.',
      err_passwordRequired: 'This lobby is protected by a password.',
      err_wrongPassword: 'Wrong password.',
      err_unknown: 'Something went wrong.',

      // System messages (codes)
      sysJoined: '👋 {name} joined the lobby.',
      sysLeft: '⛔ {name} left.',
      sysSettings: '⚙️ Settings updated.',
      sysWin: '🎉 Board cleared in {time} s!',
      sysLoss: '💥 {name} hit a mine.',
    },
  };

  let lang = null;

  function detect() {
    try {
      const saved = localStorage.getItem('dm-lang');
      if (saved && DICTS[saved]) return saved;
    } catch {}
    const nav = (navigator.languages && navigator.languages[0]) || navigator.language || '';
    return /^fr(\b|[-_])/i.test(nav) ? 'fr' : 'en';
  }

  function interpolate(str, params) {
    if (!params) return str;
    return str.replace(/\{(\w+)\}/g, (m, k) =>
      Object.prototype.hasOwnProperty.call(params, k) ? String(params[k]) : m);
  }

  function t(key, params) {
    const dict = DICTS[lang] || DICTS.en;
    const raw = dict[key] ?? DICTS.en[key] ?? key;
    return interpolate(raw, params);
  }

  function applyStatic() {
    document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
    document.documentElement.lang = lang;
  }

  function refreshSwitch() {
    document.querySelectorAll('[data-lang]').forEach((b) =>
      b.classList.toggle('active', b.dataset.lang === lang));
  }

  function setLang(next) {
    if (!DICTS[next] || next === lang) return;
    lang = next;
    try { localStorage.setItem('dm-lang', lang); } catch {}
    applyStatic();
    refreshSwitch();
    window.dispatchEvent(new CustomEvent('langchange', { detail: lang }));
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]');
    if (b) setLang(b.dataset.lang);
  });

  window.I18N = { t, setLang, get lang() { return lang; } };
  setLang(detect());
})();
