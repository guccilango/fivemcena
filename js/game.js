// Controlador da intro cinematografica e da arena interativa Tier List Termo
(function () {
  'use strict';

  var INTRO_PHRASES = [
    { text: 'Você já jogou FiveM?', ms: 2050, finale: false },
    { text: 'Agora já trocou um tiro bolado?', ms: 2150, finale: false },
    { text: 'Conheceu os melhores da cena?', ms: 2150, finale: false },
    { text: 'Prove seu valor os reconhecendo agora!', ms: 2450, finale: true }
  ];

  var ADMIN_DRAFT_KEY = 'fivem_tierlist_admin_draft_v1';
  var PROGRESS_KEY_PREFIX = 'fivem_tierlist_progress_v1_';

  var baseData = window.TIERLIST_DATA;
  if (!baseData || !Array.isArray(baseData.items)) {
    return;
  }

  var params = new URLSearchParams(window.location.search);
  var useDraft = params.get('draft') === '1';
  var skipIntroParam = params.get('skip') === '1';

  var activeItems = loadActiveItems();
  var tiers = baseData.tiers;
  var photoDir = baseData.photoDir || 'bosta';
  var progressKey = PROGRESS_KEY_PREFIX + computeDataHash(activeItems);

  var engine = window.createGameEngine(activeItems);
  restoreProgress();

  // UI state
  var armedNameId = null;
  var dragNameId = null;
  var dragFromSlotId = null;
  var currentFilter = 'all';
  var searchQuery = '';
  var isAnimatingRound = false;
  var transientFlashes = Object.create(null); // slotId -> { status, label }
  var poolOrder = shuffleIds(activeItems.map(function (it) { return it.id; }));

  // DOM refs
  var introStage = document.getElementById('introStage');
  var introWall = document.getElementById('introWall');
  var introPhrase = document.getElementById('introPhrase');
  var introBeats = Array.prototype.slice.call(document.querySelectorAll('.intro-beat'));
  var btnSkipIntro = document.getElementById('btnSkipIntro');

  var statSolved = document.getElementById('statSolved');
  var statRound = document.getElementById('statRound');
  var tierBoard = document.getElementById('tierBoard');
  var stagedList = document.getElementById('stagedList');
  var dockCounter = document.getElementById('dockCounter');
  var verifyBtn = document.getElementById('verifyBtn');
  var mobileRoundBar = document.getElementById('mobileRoundBar');
  var mobileRoundText = document.getElementById('mobileRoundText');
  var mobileVerifyBtn = document.getElementById('mobileVerifyBtn');
  var armedBanner = document.getElementById('armedBanner');
  var armedLabel = document.getElementById('armedLabel');
  var btnCancelArm = document.getElementById('btnCancelArm');
  var poolSearch = document.getElementById('poolSearch');
  var poolEl = document.getElementById('namePool');
  var poolCountEl = document.getElementById('poolCount');
  var filterBtns = Array.prototype.slice.call(document.querySelectorAll('.filter-btn'));
  var draftBanner = document.getElementById('draftBanner');
  var toastBar = document.getElementById('toastBar');

  var resultModal = document.getElementById('resultModal');
  var modalTitle = document.getElementById('modalTitle');
  var modalSummary = document.getElementById('modalSummary');
  var modalStats = document.getElementById('modalStats');
  var sharePreview = document.getElementById('sharePreview');

  // ---------- Helpers ----------
  function loadActiveItems() {
    if (useDraft) {
      try {
        var raw = localStorage.getItem(ADMIN_DRAFT_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      } catch (_) {}
    }
    return baseData.items.slice();
  }

  function computeDataHash(list) {
    var s = list.map(function (it) { return it.id + ':' + it.tier + ':' + it.name; }).join('|');
    var h = 0;
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    }
    return Math.abs(h).toString(36);
  }

  function shuffleIds(ids) {
    // Ordem alfabetica limpa para facilitar localizar os 52 nomes no banco sem dar dica de tier!
    return ids.slice().sort(function (a, b) {
      var na = engine.byId[a].name.toLowerCase();
      var nb = engine.byId[b].name.toLowerCase();
      return na.localeCompare(nb, 'pt-BR');
    });
  }

  function photoSrc(file) {
    return photoDir + '/' + encodeURIComponent(file);
  }

  function saveProgress() {
    try {
      localStorage.setItem(progressKey, engine.serialize());
    } catch (_) {}
  }

  function restoreProgress() {
    try {
      var saved = localStorage.getItem(progressKey);
      if (saved) engine.restore(saved);
    } catch (_) {}
  }

  function showToast(msg) {
    toastBar.textContent = msg;
    toastBar.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(function () {
      toastBar.classList.remove('show');
    }, 2400);
  }

  // ---------- Intro Sequence ----------
  var introTimer = null;
  var introLeaveTimer = null;
  var introIndex = -1;
  var introRunning = false;

  function buildIntroWall() {
    if (!introWall || introWall.childElementCount > 0) return;
    var count = 48;
    for (var i = 0; i < count; i++) {
      var it = activeItems[i % activeItems.length];
      var img = document.createElement('img');
      img.src = photoSrc(it.file);
      img.alt = '';
      img.decoding = 'async';
      introWall.appendChild(img);
    }
  }

  function renderIntroPhrase(beat) {
    introPhrase.classList.remove('is-leaving', 'is-finale');
    if (beat.finale) introPhrase.classList.add('is-finale');
    introPhrase.innerHTML = '';

    var words = beat.text.split(' ');
    words.forEach(function (word, idx) {
      var mask = document.createElement('span');
      mask.className = 'intro-word-mask';
      var span = document.createElement('span');
      span.className = 'intro-word';
      span.style.setProperty('--d', (idx * 65) + 'ms');
      span.style.setProperty('--d-out', (idx * 25) + 'ms');
      span.textContent = word;
      mask.appendChild(span);
      introPhrase.appendChild(mask);
    });
  }

  function setBeatIndicator(activeIdx, durationMs) {
    introBeats.forEach(function (el, i) {
      el.classList.remove('is-active', 'is-done');
      el.style.removeProperty('--beat-ms');
      // Force reflow so fill bar restarts cleanly on replay
      void el.offsetWidth;
      if (i < activeIdx) {
        el.classList.add('is-done');
      } else if (i === activeIdx) {
        el.style.setProperty('--beat-ms', durationMs + 'ms');
        el.classList.add('is-active');
      }
    });
  }

  function showIntroBeat(idx) {
    clearTimeout(introTimer);
    clearTimeout(introLeaveTimer);

    if (idx >= INTRO_PHRASES.length) {
      finishIntro();
      return;
    }

    introIndex = idx;
    var beat = INTRO_PHRASES[idx];
    renderIntroPhrase(beat);
    setBeatIndicator(idx, beat.ms);

    var leaveLead = Math.max(400, beat.ms - 360);
    introLeaveTimer = setTimeout(function () {
      if (introRunning && introIndex === idx) {
        introPhrase.classList.add('is-leaving');
      }
    }, leaveLead);

    introTimer = setTimeout(function () {
      if (introRunning && introIndex === idx) {
        showIntroBeat(idx + 1);
      }
    }, beat.ms);
  }

  function startIntro() {
    buildIntroWall();
    introRunning = true;
    introStage.classList.remove('is-hidden', 'is-exiting');
    document.body.classList.add('intro-locked');
    showIntroBeat(0);
  }

  function finishIntro() {
    if (!introRunning) return;
    introRunning = false;
    clearTimeout(introTimer);
    clearTimeout(introLeaveTimer);
    document.body.classList.remove('intro-locked');
    introStage.classList.add('is-exiting');
    setTimeout(function () {
      introStage.classList.add('is-hidden');
      revealVisibleElements();
    }, 780);
  }

  function advanceIntro() {
    if (!introRunning) return;
    if (introIndex < INTRO_PHRASES.length - 1) {
      showIntroBeat(introIndex + 1);
    } else {
      finishIntro();
    }
  }

  introStage.addEventListener('click', function (e) {
    if (e.target.closest('#btnSkipIntro')) return;
    advanceIntro();
  });

  btnSkipIntro.addEventListener('click', function (e) {
    e.stopPropagation();
    finishIntro();
  });

  document.addEventListener('keydown', function (e) {
    if (introRunning) {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishIntro();
      } else if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') {
        e.preventDefault();
        advanceIntro();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (resultModal.classList.contains('open')) {
        closeResultModal();
      } else if (armedNameId) {
        armedNameId = null;
        renderAll();
      }
    }
  });

  // ---------- Rendering: Header & Stats ----------
  function renderStats() {
    var stats = engine.getStats();
    statSolved.textContent = stats.solved + ' / ' + stats.total;
    statRound.textContent = String(stats.rounds + (stats.isComplete || stats.gaveUp ? 0 : 1));
  }

  // ---------- Rendering: Tier Board ----------
  function getTierItems(tierId) {
    return activeItems
      .filter(function (it) { return it.tier === tierId; })
      .sort(function (a, b) { return a.order - b.order; });
  }

  var firstBoardPaint = true;

  function renderBoard() {
    tierBoard.innerHTML = '';

    tiers.forEach(function (tier, tierIdx) {
      var items = getTierItems(tier.id);
      var solvedInTier = items.filter(function (it) { return Boolean(engine.state.solved[it.id]); }).length;

      var row = document.createElement('div');
      row.className = 'tier-row';
      row.dataset.tier = tier.id;
      if (firstBoardPaint) {
        row.setAttribute('data-reveal', '');
        row.style.setProperty('--reveal-delay', (tierIdx * 65) + 'ms');
      }

      var band = document.createElement('div');
      band.className = 'tier-band';
      band.style.background = tier.color;
      band.style.color = tier.ink;
      band.innerHTML =
        '<span class="tier-letter">' + tier.label + '</span>' +
        '<span class="tier-progress">' + solvedInTier + '/' + items.length + '</span>';

      var slotsWrap = document.createElement('div');
      slotsWrap.className = 'tier-slots';

      items.forEach(function (item) {
        var isSolved = Boolean(engine.state.solved[item.id]);
        var isRevealed = engine.state.gaveUp && !isSolved;
        var stagedNameId = engine.state.staged[item.id] || null;
        var flash = transientFlashes[item.id] || null;
        var testedIds = engine.state.slotTested[item.id] || [];

        var slot = document.createElement('button');
        slot.type = 'button';
        slot.className = 'photo-slot';
        slot.dataset.slotId = item.id;
        slot.dataset.tier = tier.id;

        if (isSolved) slot.classList.add('is-solved');
        else if (isRevealed) slot.classList.add('is-revealed');
        else if (stagedNameId) slot.classList.add('is-staged');

        if (armedNameId && !isSolved && !isRevealed) {
          slot.classList.add('is-arm-target');
        }

        if (flash) {
          slot.classList.add('flash-' + flash.status);
        }

        var ariaDesc = 'Foto do Tier ' + tier.label;
        if (isSolved) ariaDesc += ': confirmado ' + item.name;
        else if (isRevealed) ariaDesc += ': revelado ' + item.name;
        else if (stagedNameId) ariaDesc += ': palpite ' + engine.byId[stagedNameId].name;
        else if (testedIds.length) {
          var testedNames = testedIds.map(function (nid) { return engine.byId[nid].name; }).join(', ');
          ariaDesc += ', ja testado sem acerto: ' + testedNames;
          slot.title = 'Ja testado nesta foto: ' + testedNames;
        }
        slot.setAttribute('aria-label', ariaDesc);

        var img = document.createElement('img');
        img.src = photoSrc(item.file);
        img.alt = isSolved || isRevealed ? item.name : ('Jogador misterioso do Tier ' + tier.label);
        img.loading = tierIdx < 2 ? 'eager' : 'lazy';
        img.decoding = 'async';
        slot.appendChild(img);

        if (!isSolved && !isRevealed && testedIds.length > 0 && !stagedNameId && !flash) {
          var testedMark = document.createElement('span');
          testedMark.className = 'slot-tested-mark';
          testedMark.textContent = testedIds.length + 'x';
          slot.appendChild(testedMark);
        }

        // Bottom nameplate
        if (flash && !isSolved) {
          var flashPlate = document.createElement('span');
          flashPlate.className = 'slot-plate is-' + flash.status;
          flashPlate.textContent = flash.label;
          slot.appendChild(flashPlate);
        } else if (isSolved) {
          var greenPlate = document.createElement('span');
          greenPlate.className = 'slot-plate is-solved';
          greenPlate.textContent = item.name;
          slot.appendChild(greenPlate);
        } else if (isRevealed) {
          var revPlate = document.createElement('span');
          revPlate.className = 'slot-plate is-revealed';
          revPlate.textContent = item.name;
          slot.appendChild(revPlate);
        } else if (stagedNameId) {
          var stagedPlate = document.createElement('span');
          stagedPlate.className = 'slot-plate is-staged';
          stagedPlate.innerHTML =
            '<span>' + escapeHtml(engine.byId[stagedNameId].name) + '</span>' +
            '<span class="slot-remove" aria-hidden="true">×</span>';
          slot.appendChild(stagedPlate);
        }

        // Drag from staged slot to another slot
        if (stagedNameId && !isSolved && !isRevealed && !isAnimatingRound) {
          slot.draggable = true;
          slot.addEventListener('dragstart', function (e) {
            dragNameId = stagedNameId;
            dragFromSlotId = item.id;
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', stagedNameId);
          });
          slot.addEventListener('dragend', function () {
            dragNameId = null;
            dragFromSlotId = null;
            clearDragHighlights();
          });
        }

        // Drop target handlers
        slot.addEventListener('dragover', function (e) {
          if (isSolved || isRevealed || isAnimatingRound) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          slot.classList.add('is-drag-over');
        });

        slot.addEventListener('dragleave', function () {
          slot.classList.remove('is-drag-over');
        });

        slot.addEventListener('drop', function (e) {
          e.preventDefault();
          slot.classList.remove('is-drag-over');
          if (isSolved || isRevealed || isAnimatingRound) return;
          var incomingNameId = dragNameId || e.dataTransfer.getData('text/plain');
          if (!incomingNameId || !engine.byId[incomingNameId]) return;
          applyStage(item.id, incomingNameId);
          dragNameId = null;
          dragFromSlotId = null;
        });

        // Click handler (place armed name OR remove staged name)
        slot.addEventListener('click', function () {
          if (isSolved || isRevealed || isAnimatingRound) return;
          if (armedNameId) {
            var chosen = armedNameId;
            armedNameId = null;
            applyStage(item.id, chosen);
            return;
          }
          if (stagedNameId) {
            engine.unstageSlot(item.id);
            saveProgress();
            renderAll();
          } else {
            showToast('Arraste um nome ou clique em um nome no banco primeiro.');
          }
        });

        slotsWrap.appendChild(slot);
      });

      row.appendChild(band);
      row.appendChild(slotsWrap);
      tierBoard.appendChild(row);
    });
    firstBoardPaint = false;
  }

  function clearDragHighlights() {
    document.querySelectorAll('.photo-slot.is-drag-over').forEach(function (el) {
      el.classList.remove('is-drag-over');
    });
  }

  function applyStage(slotId, nameId) {
    var res = engine.stageGuess(slotId, nameId);
    if (!res.ok) {
      showToast(res.reason);
      return;
    }
    saveProgress();
    renderAll();
  }

  // ---------- Rendering: Round Staging + Name Dock ----------
  function renderDock() {
    var required = engine.getRequiredBatchSize();
    var staged = engine.getStagedEntries();
    var ready = engine.canVerify() && !isAnimatingRound;

    dockCounter.textContent = staged.length + ' de ' + required;

    // 3 staging slots
    stagedList.innerHTML = '';
    var slotCount = Math.max(1, required);
    for (var i = 0; i < slotCount; i++) {
      var entry = staged[i] || null;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'staged-slot' + (entry ? ' is-filled' : '');
      if (entry) {
        var nameItem = engine.byId[entry.nameId];
        var slotItem = engine.byId[entry.slotId];
        btn.innerHTML =
          '<span class="staged-slot-name">' + escapeHtml(nameItem.name) + '</span>' +
          '<span class="staged-slot-meta">Tier ' + slotItem.tier + ' · remover</span>';
        btn.addEventListener('click', (function (sid) {
          return function () {
            if (isAnimatingRound) return;
            engine.unstageSlot(sid);
            saveProgress();
            renderAll();
          };
        })(entry.slotId));
      } else {
        btn.disabled = true;
        btn.innerHTML =
          '<span class="staged-slot-name">Palpite ' + (i + 1) + '</span>' +
          '<span class="staged-slot-meta">Vazio</span>';
      }
      stagedList.appendChild(btn);
    }

    // Verify button (desktop + mobile)
    var btnLabel = engine.getRemainingCount() === 0
      ? 'Tier List completa!'
      : engine.state.gaveUp
        ? 'Gabarito revelado'
        : ready
          ? 'Verificar ' + staged.length + ' palpite' + (staged.length === 1 ? '' : 's')
          : 'Posicione ' + (required - staged.length) + ' nome' + ((required - staged.length) === 1 ? '' : 's');

    verifyBtn.textContent = btnLabel;
    verifyBtn.disabled = !ready;
    verifyBtn.classList.toggle('is-ready', ready);

    mobileVerifyBtn.textContent = ready ? 'Verificar (' + staged.length + '/' + required + ')' : staged.length + '/' + required;
    mobileVerifyBtn.disabled = !ready;
    mobileVerifyBtn.classList.toggle('is-ready', ready);

    if (armedNameId && engine.byId[armedNameId]) {
      armedBanner.classList.add('visible');
      armedLabel.textContent = 'Clique numa foto para colocar: ' + engine.byId[armedNameId].name;
      mobileRoundText.textContent = 'Toque numa foto: ' + engine.byId[armedNameId].name;
    } else {
      armedBanner.classList.remove('visible');
      mobileRoundText.textContent = 'Rodada ' + (engine.state.round + 1) + ' · ' + staged.length + ' de ' + required;
    }

    mobileRoundBar.classList.toggle('is-hidden', engine.getRemainingCount() === 0 || engine.state.gaveUp);

    // Remaining Name Pool
    var remainingIds = poolOrder.filter(function (id) {
      return !engine.state.solved[id];
    });
    poolCountEl.textContent = remainingIds.length + ' restante' + (remainingIds.length === 1 ? '' : 's');

    var q = searchQuery.trim().toLowerCase();
    var filtered = remainingIds.filter(function (id) {
      var item = engine.byId[id];
      var hint = engine.state.hints[id];
      if (q && item.name.toLowerCase().indexOf(q) === -1) return false;
      if (currentFilter === 'yellow') return Boolean(hint.confirmedTier);
      if (currentFilter === 'idle') return hint.status === 'idle';
      return true;
    });

    // Sort yellow confirmed-tier chips slightly higher when viewing 'all' so clues shine?
    // Keep alphabetical stability so names don't jump unexpectedly while playing!
    poolEl.innerHTML = '';

    if (filtered.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'pool-empty';
      empty.textContent = remainingIds.length === 0
        ? 'Todos os 52 nomes foram confirmados!'
        : 'Nenhum nome encontrado com este filtro.';
      poolEl.appendChild(empty);
      return;
    }

    filtered.forEach(function (id) {
      var item = engine.byId[id];
      var hint = engine.state.hints[id];
      var stagedSlotId = engine.findSlotForStagedName(id);

      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'name-chip';
      chip.dataset.nameId = id;
      chip.draggable = !engine.state.gaveUp && !isAnimatingRound;

      if (hint.confirmedTier) chip.classList.add('is-yellow');
      else if (hint.status === 'red') chip.classList.add('is-red');

      if (armedNameId === id) chip.classList.add('is-armed');
      if (stagedSlotId) chip.classList.add('is-staged');

      var clueText = 'Arraste ou clique';
      if (stagedSlotId) {
        clueText = 'Na rodada · Tier ' + engine.byId[stagedSlotId].tier;
      } else if (hint.confirmedTier) {
        clueText = 'Tier ' + hint.confirmedTier + ' confirmado';
      } else if (hint.eliminatedTiers.length > 0) {
        clueText = 'Fora de ' + hint.eliminatedTiers.join(', ');
      }

      chip.innerHTML =
        '<span class="chip-name">' + escapeHtml(item.name) + '</span>' +
        '<span class="chip-clue">' + escapeHtml(clueText) + '</span>';

      chip.addEventListener('dragstart', function (e) {
        if (engine.state.gaveUp || isAnimatingRound) {
          e.preventDefault();
          return;
        }
        dragNameId = id;
        dragFromSlotId = null;
        armedNameId = null;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', id);
      });

      chip.addEventListener('dragend', function () {
        dragNameId = null;
        clearDragHighlights();
      });

      chip.addEventListener('click', function () {
        if (engine.state.gaveUp || isAnimatingRound) return;
        if (armedNameId === id) {
          armedNameId = null;
        } else {
          armedNameId = id;
        }
        renderAll();
      });

      poolEl.appendChild(chip);
    });
  }

  function renderAll() {
    renderStats();
    renderBoard();
    renderDock();
  }

  // ---------- Round Evaluation + Staggered Reveal ----------
  function handleVerify() {
    if (!engine.canVerify() || isAnimatingRound) return;
    armedNameId = null;

    var outcome = engine.evaluateRound();
    if (!outcome.ok) {
      showToast(outcome.reason);
      return;
    }

    isAnimatingRound = true;
    saveProgress();

    // Cascade visual feedback across the 3 evaluated slots (Termo cadence)
    var greens = 0, yellows = 0, reds = 0;
    outcome.results.forEach(function (res, i) {
      if (res.status === 'green') greens += 1;
      else if (res.status === 'yellow') yellows += 1;
      else reds += 1;

      setTimeout(function () {
        transientFlashes[res.slotId] = {
          status: res.status,
          label: res.status === 'green'
            ? res.name
            : res.status === 'yellow'
              ? res.name + ' · Tier certo!'
              : res.name + ' · Tier errado'
        };
        renderBoard();
      }, i * 160);
    });

    var summaryParts = [];
    if (greens) summaryParts.push(greens + ' verde' + (greens > 1 ? 's' : ''));
    if (yellows) summaryParts.push(yellows + ' amarelo' + (yellows > 1 ? 's' : ''));
    if (reds) summaryParts.push(reds + ' vermelho' + (reds > 1 ? 's' : ''));
    showToast('Rodada ' + outcome.round + ': ' + summaryParts.join(' · '));

    var finishDelay = outcome.results.length * 160 + 980;
    setTimeout(function () {
      transientFlashes = Object.create(null);
      isAnimatingRound = false;
      renderAll();

      if (outcome.isComplete) {
        openResultModal();
      }
    }, finishDelay);
  }

  verifyBtn.addEventListener('click', handleVerify);
  mobileVerifyBtn.addEventListener('click', handleVerify);

  btnCancelArm.addEventListener('click', function () {
    armedNameId = null;
    renderAll();
  });

  poolSearch.addEventListener('input', function () {
    searchQuery = poolSearch.value;
    renderDock();
  });

  filterBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      currentFilter = btn.dataset.filter || 'all';
      filterBtns.forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      renderDock();
    });
  });

  // ---------- Result Modal & Share ----------
  function openResultModal() {
    var stats = engine.getStats();
    modalTitle.textContent = stats.isComplete
      ? 'Você zerou a Tier List da Cena!'
      : 'Gabarito da Tier List revelado';
    modalSummary.textContent = stats.isComplete
      ? 'Todas as ' + stats.total + ' fotos foram reconhecidas em ' + stats.rounds + ' rodadas. Copie o resumo abaixo para mandar no Discord.'
      : 'Você acertou ' + stats.solved + ' de ' + stats.total + ' fotos antes de revelar o gabarito completo.';

    modalStats.innerHTML =
      '<div class="modal-stat"><div class="modal-stat-num">' + stats.solved + '/' + stats.total + '</div><div class="modal-stat-label">Confirmados</div></div>' +
      '<div class="modal-stat"><div class="modal-stat-num">' + stats.rounds + '</div><div class="modal-stat-label">Rodadas</div></div>' +
      '<div class="modal-stat"><div class="modal-stat-num">' + stats.accuracy + '%</div><div class="modal-stat-label">Precisao</div></div>';

    sharePreview.textContent = engine.formatShareText(baseData.title);
    resultModal.classList.add('open');
  }

  function closeResultModal() {
    resultModal.classList.remove('open');
  }

  document.getElementById('btnCopyResult').addEventListener('click', function () {
    var text = engine.formatShareText(baseData.title);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast('Resultado copiado para o Discord!');
      }).catch(function () {
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  });

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast('Resultado copiado para o Discord!');
  }

  document.getElementById('btnCloseModal').addEventListener('click', closeResultModal);
  resultModal.addEventListener('click', function (e) {
    if (e.target === resultModal) closeResultModal();
  });

  // ---------- Global Controls ----------
  function restartMatch() {
    if (engine.state.round > 0 && !engine.state.gaveUp && engine.getRemainingCount() > 0) {
      if (!confirm('Reiniciar a partida do zero?')) return;
    }
    try { localStorage.removeItem(progressKey); } catch (_) {}
    engine = window.createGameEngine(activeItems);
    armedNameId = null;
    transientFlashes = Object.create(null);
    closeResultModal();
    renderAll();
    showToast('Nova partida iniciada.');
  }

  function revealAnswers() {
    if (engine.state.gaveUp || engine.getRemainingCount() === 0) {
      openResultModal();
      return;
    }
    if (!confirm('Revelar todas as fotos restantes e encerrar esta partida?')) return;
    engine.giveUp();
    saveProgress();
    armedNameId = null;
    renderAll();
    openResultModal();
  }

  document.querySelectorAll('[data-action="replay-intro"]').forEach(function (el) {
    el.addEventListener('click', startIntro);
  });

  document.querySelectorAll('[data-action="restart"]').forEach(function (el) {
    el.addEventListener('click', restartMatch);
  });

  document.querySelectorAll('[data-action="reveal"]').forEach(function (el) {
    el.addEventListener('click', revealAnswers);
  });

  if (useDraft && draftBanner) {
    draftBanner.classList.add('visible');
    document.getElementById('btnExitDraft').addEventListener('click', function () {
      window.location.href = 'index.html?skip=1';
    });
  }

  // ---------- Accordion (How It Works) ----------
  var accPanels = Array.prototype.slice.call(document.querySelectorAll('.acc-panel'));
  accPanels.forEach(function (panel) {
    panel.addEventListener('click', function () {
      accPanels.forEach(function (p) {
        var open = p === panel;
        p.classList.toggle('is-open', open);
        p.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });
  });

  // ---------- Scroll Reveals ----------
  function revealVisibleElements() {
    var nodes = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));
    if (!('IntersectionObserver' in window)) {
      nodes.forEach(function (n) { n.classList.add('is-in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

    nodes.forEach(function (n) {
      if (!n.classList.contains('is-in')) io.observe(n);
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ---------- Boot ----------
  document.documentElement.classList.add('js-ready');
  renderAll();

  if (skipIntroParam) {
    introStage.classList.add('is-hidden');
    revealVisibleElements();
  } else {
    startIntro();
  }
})();
