(function () {
  'use strict';
  const LIMIT = 5;
  const BADGE_KEY = 'ckq.hq.game-lounge.title.v3';
  const OLD_TITLE_KEY = 'ckq.hq.game-lounge.title.v2';
  const titles = {
    regular: { name: '라운지 단골', rule: '누적 3라운드 완료' },
    natural: { name: '첫 패의 21', rule: '처음 받은 두 장으로 21' },
    rival: { name: '딜러의 라이벌', rule: '한 세트(5라운드)에서 3승' }
  };
  const LEGACY_BADGE = 'ckq.hq.game-lounge.regular.v1';
  const BADGE_GOAL = 3;
  const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const suits = ['♠', '♥', '♦', '♣'];
  const suitNames = ['스페이드', '하트', '다이아몬드', '클로버'];

  function makeDeck(random = Math.random) {
    const deck = suits.flatMap((suit, i) => ranks.map(rank => ({ rank, suit, i })));
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    return deck;
  }

  function score(cards) {
    let total = 0, aces = 0;
    for (const { rank } of cards) {
      if (rank === 'A') { total++; aces++; }
      else total += ranks.indexOf(rank) >= 10 ? 10 : Number(rank);
    }
    return aces && total + 10 <= 21 ? total + 10 : total;
  }

  function createGame(deckForRound = makeDeck) {
    let rounds = 0, wins = 0, ties = 0, player = [], dealer = [], deck, phase = 'idle', result = '', reason = '';
    function finish(r, why) {
      phase = 'finished';
      result = r;
      reason = why;
      rounds++;
      if (r === 'win') wins++;
      if (r === 'tie') ties++;
    }
    function stand() {
      if (phase !== 'playing') return;
      while (score(dealer) < 17 && deck.length) dealer.push(deck.pop());
      const p = score(player), d = score(dealer);
      if (d > 21) finish('win', '딜러가 21을 넘었습니다.');
      else if (p > d) finish('win', '내 점수가 더 높습니다.');
      else if (p < d) finish('loss', '딜러의 점수가 더 높습니다.');
      else finish('tie', '두 점수가 같습니다.');
    }
    function next() {
      if (phase === 'playing') return;
      if (rounds === LIMIT) { rounds = wins = ties = 0; }
      deck = deckForRound().slice();
      player = [deck.pop(), deck.pop()];
      dealer = [deck.pop(), deck.pop()];
      phase = 'playing';
      result = reason = '';
      if (score(player) === 21) stand();
    }
    function hit() {
      if (phase !== 'playing' || !deck.length) return;
      player.push(deck.pop());
      const p = score(player);
      if (p > 21) finish('loss', '내 점수가 21을 넘었습니다.');
      else if (p === 21) stand();
    }
    function view() {
      const visibleDealer = phase === 'playing' ? [dealer[0], null] : dealer.slice();
      return { rounds, wins, ties, player: player.slice(), dealer: visibleDealer, phase, result, reason };
    }
    return { hit, stand, next, view };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { makeDeck, score, createGame };

  if (typeof document === 'undefined') return;
  const byId = id => document.getElementById(id);
  const SESSION = 'ckq.hq.game-lounge.play-scope.v1';
  const BINDING = 'ckq.game.device-character.v1';
  function read(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { return null; }
  }
  function scopeStillApplies(scope) {
    try {
      const slot = localStorage.getItem('ckq.hq.slot') || 'main';
      if (/^local:c[a-z0-9]+$/.test(scope)) {
        const slots = read('ckq.hq.slots');
        return scope === 'local:' + slot && Array.isArray(slots) && slots.some(s => s && s.id === slot);
      }
      if (slot !== 'main') return false;
      if (scope === 'chair:main') return localStorage.getItem('ckq.adm.known') === '1';
      return /^device:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(scope)
        && scope === 'device:' + localStorage.getItem(BINDING);
    } catch (_) { return false; }
  }
  function currentHqScope() {
    try {
      const slot = localStorage.getItem('ckq.hq.slot') || 'main';
      if (slot !== 'main') return scopeStillApplies('local:' + slot) ? 'local:' + slot : '';
      if (scopeStillApplies('chair:main')) return 'chair:main';
      const wallet = window.ckqDeviceWallet?.getVerifiedBalances();
      const scope = 'device:' + (wallet?.character_id || '');
      return scopeStillApplies(scope) ? scope : '';
    } catch (_) { return ''; }
  }
  function enabled(key, state) {
    return !!state && (key === 'regular' ? Number.isInteger(state.progress) && state.progress >= BADGE_GOAL
      : (key === 'natural' || key === 'rival') && state[key] === true);
  }
  function keyOf(scope) { return scope ? BADGE_KEY + ':' + scope : BADGE_KEY; }
  const launch = document.querySelector('[data-dealer-lounge]');
  if (launch) {
    const badge = document.querySelector('[data-dealer-profile-title]');
    function paint() {
      if (!badge) return;
      const scope = currentHqScope();
      const state = scope ? read(keyOf(scope)) : null;
      const key = state?.equipped;
      const name = enabled(key, state) ? titles[key].name : '';
      badge.textContent = name ? '♠ ' + name : '';
      badge.hidden = !name;
    }
    function launchAsCharacter(event) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      try {
        const scope = currentHqScope();
        if (!scope) { sessionStorage.removeItem(SESSION); return; }
        sessionStorage.setItem(SESSION, scope);
        const href = new URL(launch.href);
        href.searchParams.set('profile', '1');
        event.preventDefault();
        location.assign(href.href);
      } catch (_) {}
    }
    launch.addEventListener('click', launchAsCharacter);
    window.addEventListener('ckq-device-wallet-updated', paint);
    window.addEventListener('pageshow', paint);
    window.addEventListener('storage', evt => { if (!evt.key || evt.key === BINDING || evt.key === 'ckq.hq.slot' || evt.key.startsWith(BADGE_KEY)) paint(); });
    paint();
    return;
  }
  if (!byId('deal')) return;
  let playScope = '';
  try {
    const scope = sessionStorage.getItem(SESSION);
    if (new URLSearchParams(location.search).get('profile') === '1' && scopeStillApplies(scope)) playScope = scope;
  } catch (_) {}
  byId('loungeTitleScope').textContent = playScope
    ? '이 캐릭터로 해금하고 장착한 칭호는 같은 브라우저의 게스트룸에 표시됩니다.'
    : '이 브라우저의 라운지에만 저장됩니다. 캐릭터 칭호는 게스트룸에서 라운지에 들어가 획득하세요.';
  const game = createGame();
  let title = { progress: 0, natural: false, rival: false, equipped: '' };
  let countedRounds = 0;
  function unlocked(key) {
    return enabled(key, title);
  }
  try {
    const saved = read(keyOf(playScope));
    const old = saved || playScope ? null : read(OLD_TITLE_KEY);
    if (saved && Number.isInteger(saved.progress)) {
      title.progress = Math.min(BADGE_GOAL, Math.max(0, saved.progress));
      title.natural = saved.natural === true;
      title.rival = saved.rival === true;
      if (unlocked(saved.equipped)) title.equipped = saved.equipped;
    } else if (old && Number.isInteger(old.progress)) {
      title.progress = Math.min(BADGE_GOAL, Math.max(0, old.progress));
      if (old.visible === true && unlocked('regular')) title.equipped = 'regular';
    } else if (!playScope && localStorage.getItem(LEGACY_BADGE) === '1') {
      title.progress = BADGE_GOAL;
      title.equipped = 'regular';
    }
  } catch (_) {}
  function saveTitle() {
    try { if (!playScope || scopeStillApplies(playScope)) localStorage.setItem(keyOf(playScope), JSON.stringify(title)); } catch (_) {}
  }
  function renderTitle() {
    for (const [key, def] of Object.entries(titles)) {
      const button = byId('equip-' + key), active = title.equipped === key;
      button.disabled = !unlocked(key);
      button.setAttribute('aria-pressed', String(active));
      button.textContent = active ? '장착 해제' : unlocked(key) ? '장착' : '잠김';
      byId('rule-' + key).textContent = def.rule + (unlocked(key) ? ' · 해금' : key === 'regular' ? ' · ' + title.progress + ' / 3' : '');
    }
    const badge = byId('badge'), key = title.equipped;
    if (badge.dataset.active === key) return;
    badge.dataset.active = key;
    badge.hidden = !key;
    badge.open = false;
    byId('badgeIcon').replaceChildren();
    if (key) {
      byId('badgeIcon').append(byId('icon-' + key).content.cloneNode(true));
      byId('badgeIcon').setAttribute('aria-label', titles[key].name + ' 칭호');
      byId('badgeName').textContent = titles[key].name;
    }
  }
  for (const key of Object.keys(titles)) {
    byId('equip-' + key).addEventListener('click', () => {
      if (!unlocked(key)) return;
      title.equipped = title.equipped === key ? '' : key;
      saveTitle();
      renderTitle();
    });
  }

  function renderCards(el, cards) {
    if (!cards.length) {
      const placeholder = document.createElement('li');
      placeholder.className = 'empty';
      placeholder.textContent = '아직 받은 카드가 없습니다.';
      el.replaceChildren(placeholder);
      return;
    }
    const elements = cards.map(card => {
      const li = document.createElement('li');
      if (!card) {
        li.className = 'card backcard';
        li.innerHTML = '<span aria-hidden="true">✦</span><span class="sr">공개 전</span>';
      } else {
        li.className = 'card' + (card.i === 1 || card.i === 2 ? ' red' : '');
        const mark = document.createElement('span');
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = card.rank + card.suit;
        const label = document.createElement('span');
        label.className = 'sr';
        label.textContent = suitNames[card.i] + ' ' + card.rank;
        li.append(mark, label);
      }
      return li;
    });
    el.replaceChildren(...elements);
  }

  function render(action) {
    const s = game.view(), active = s.phase === 'playing', complete = s.rounds === LIMIT;
    const newBadges = [];
    const extra = Math.max(0, s.rounds - countedRounds);
    if (extra && s.phase === 'finished') {
      const previous = Object.keys(titles).filter(unlocked);
      title.progress = Math.min(BADGE_GOAL, title.progress + extra);
      if (s.player.length === 2 && score(s.player) === 21) title.natural = true;
      if (complete && s.wins >= 3) title.rival = true;
      for (const key of Object.keys(titles)) {
        if (unlocked(key) && !previous.includes(key)) newBadges.push(titles[key].name);
      }
      saveTitle();
    }
    countedRounds = s.rounds;
    renderTitle();
    byId('round').textContent = s.rounds + ' / ' + LIMIT;
    byId('wins').textContent = s.wins;
    byId('ties').textContent = s.ties;
    renderCards(byId('dealer'), s.dealer);
    renderCards(byId('player'), s.player);
    byId('dealerTotal').textContent = !s.dealer.length ? '' : active ? '한 장 비공개' : score(s.dealer) + '점';
    byId('playerTotal').textContent = s.player.length ? score(s.player) + '점' : '';
    const msg = byId('message');
    msg.dataset.tone = s.result;
    if (active) msg.textContent = (s.rounds + 1) + '라운드 · 내 점수 ' + score(s.player) + '점';
    else if (s.phase === 'finished') {
      const prefix = { win: '승리!', loss: '패배.', tie: '무승부.' }[s.result];
      msg.textContent = prefix + ' ' + s.reason
        + (complete ? ' 세션 완료: ' + s.wins + '승, ' + (LIMIT - s.wins - s.ties) + '패, ' + s.ties + '무.' : '')
        + (newBadges.length ? ' 칭호 해금: ' + newBadges.join(' · ') : '');
    }
    const deal = byId('deal'), hit = byId('hit'), stand = byId('stand');
    hit.hidden = stand.hidden = !active;
    deal.hidden = active;
    deal.textContent = complete ? '새 세션 시작' : s.rounds ? '다음 라운드' : '게임 시작';
    if (action && (!active || action === 'deal')) (active ? hit : deal).focus();
  }
  for (const [id, fn] of [['deal', game.next], ['hit', game.hit], ['stand', game.stand]]) {
    byId(id).addEventListener('click', () => {
      if (id === 'deal' && game.view().rounds === LIMIT) countedRounds = 0;
      fn();
      render(id);
    });
  }
  render();
}());
