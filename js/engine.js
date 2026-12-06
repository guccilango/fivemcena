// Motor puro da mecanica estilo Termo (3 palpites por rodada, sem limite de tentativas)
(function (root) {
  'use strict';

  var MAX_PER_ROUND = 3;

  function createGameEngine(items) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error('TIERLIST_DATA.items vazio ou invalido');
    }

    var byId = Object.create(null);
    items.forEach(function (it) {
      byId[it.id] = it;
    });

    var state = {
      round: 0,
      solved: Object.create(null),          // slotId -> true
      staged: Object.create(null),          // slotId -> nameId (palpites da rodada atual)
      hints: Object.create(null),           // nameId -> { status: 'idle'|'red'|'yellow'|'green', confirmedTier: string|null, eliminatedTiers: string[] }
      slotTested: Object.create(null),      // slotId -> string[] (nameIds ja testados e errados nesta foto)
      history: [],                          // [{ round, results: [{ slotId, nameId, status, targetTier, actualTier }] }]
      gaveUp: false
    };

    items.forEach(function (it) {
      state.hints[it.id] = {
        status: 'idle',
        confirmedTier: null,
        eliminatedTiers: []
      };
      state.slotTested[it.id] = [];
    });

    function getSolvedCount() {
      return Object.keys(state.solved).length;
    }

    function getRemainingCount() {
      return items.length - getSolvedCount();
    }

    function getRequiredBatchSize() {
      return Math.min(MAX_PER_ROUND, getRemainingCount());
    }

    function getStagedEntries() {
      return Object.keys(state.staged).map(function (slotId) {
        return { slotId: slotId, nameId: state.staged[slotId] };
      });
    }

    function findSlotForStagedName(nameId) {
      var slots = Object.keys(state.staged);
      for (var i = 0; i < slots.length; i++) {
        if (state.staged[slots[i]] === nameId) return slots[i];
      }
      return null;
    }

    function stageGuess(slotId, nameId) {
      if (state.gaveUp) return { ok: false, reason: 'Partida ja encerrada.' };
      if (!byId[slotId] || !byId[nameId]) return { ok: false, reason: 'Item invalido.' };
      if (state.solved[slotId]) return { ok: false, reason: 'Esta foto ja foi acertada.' };
      if (state.solved[nameId]) return { ok: false, reason: 'Este nome ja foi confirmado.' };

      var existingSlot = findSlotForStagedName(nameId);
      if (existingSlot === slotId) return { ok: true, changed: false };

      var alreadyReplacingSlot = Boolean(state.staged[slotId]);
      var currentCount = Object.keys(state.staged).length;
      var required = getRequiredBatchSize();

      // Se o nome ja estava em outro slot, mover nao aumenta a contagem
      var nextCount = currentCount + (alreadyReplacingSlot ? 0 : 1) - (existingSlot ? 1 : 0);
      if (nextCount > required) {
        return {
          ok: false,
          reason: 'Voce ja escolheu ' + required + ' palpite' + (required === 1 ? '' : 's') + ' nesta rodada. Clique em Verificar ou remova um.'
        };
      }

      if (existingSlot) {
        delete state.staged[existingSlot];
      }
      state.staged[slotId] = nameId;
      return { ok: true, changed: true };
    }

    function unstageSlot(slotId) {
      if (!state.staged[slotId]) return false;
      delete state.staged[slotId];
      return true;
    }

    function clearStaged() {
      state.staged = Object.create(null);
    }

    function canVerify() {
      if (state.gaveUp) return false;
      var req = getRequiredBatchSize();
      return req > 0 && Object.keys(state.staged).length === req;
    }

    function evaluateRound() {
      var req = getRequiredBatchSize();
      var entries = getStagedEntries();
      if (state.gaveUp) {
        return { ok: false, reason: 'Partida encerrada.' };
      }
      if (req === 0) {
        return { ok: false, reason: 'Todas as fotos ja foram acertadas.' };
      }
      if (entries.length !== req) {
        return {
          ok: false,
          reason: 'Posicione ' + req + ' nome' + (req === 1 ? '' : 's') + ' antes de verificar.'
        };
      }

      state.round += 1;
      var results = [];

      entries.forEach(function (entry) {
        var slotItem = byId[entry.slotId];
        var nameItem = byId[entry.nameId];
        var hint = state.hints[entry.nameId];
        var status;

        if (slotItem.id === nameItem.id ||
            slotItem.name.trim().toLowerCase() === nameItem.name.trim().toLowerCase()) {
          status = 'green';
          state.solved[slotItem.id] = true;
          hint.status = 'green';
          hint.confirmedTier = slotItem.tier;
        } else if (slotItem.tier === nameItem.tier) {
          status = 'yellow';
          hint.status = 'yellow';
          hint.confirmedTier = slotItem.tier;
          if (state.slotTested[slotItem.id].indexOf(nameItem.id) === -1) {
            state.slotTested[slotItem.id].push(nameItem.id);
          }
        } else {
          status = 'red';
          if (hint.eliminatedTiers.indexOf(slotItem.tier) === -1) {
            hint.eliminatedTiers.push(slotItem.tier);
          }
          // Se o jogador ja tinha descoberto o tier certo antes, preserva o amarelo
          if (!hint.confirmedTier) {
            hint.status = 'red';
          }
          if (state.slotTested[slotItem.id].indexOf(nameItem.id) === -1) {
            state.slotTested[slotItem.id].push(nameItem.id);
          }
        }

        results.push({
          slotId: slotItem.id,
          nameId: nameItem.id,
          name: nameItem.name,
          status: status,
          targetTier: slotItem.tier,
          actualTier: nameItem.tier
        });
      });

      state.history.push({ round: state.round, results: results });
      state.staged = Object.create(null);

      return {
        ok: true,
        round: state.round,
        results: results,
        isComplete: getRemainingCount() === 0
      };
    }

    function giveUp() {
      state.gaveUp = true;
      state.staged = Object.create(null);
      return getStats();
    }

    function getStats() {
      var totalGuesses = 0;
      var greens = 0;
      var yellows = 0;
      var reds = 0;
      state.history.forEach(function (h) {
        h.results.forEach(function (r) {
          totalGuesses += 1;
          if (r.status === 'green') greens += 1;
          else if (r.status === 'yellow') yellows += 1;
          else reds += 1;
        });
      });
      var accuracy = totalGuesses ? Math.round((greens / totalGuesses) * 100) : 0;
      return {
        solved: getSolvedCount(),
        total: items.length,
        rounds: state.round,
        totalGuesses: totalGuesses,
        greens: greens,
        yellows: yellows,
        reds: reds,
        accuracy: accuracy,
        isComplete: getRemainingCount() === 0,
        gaveUp: state.gaveUp
      };
    }

    function formatShareText(title) {
      var stats = getStats();
      var header = (title || 'Tier List da Cena') + ' (' + stats.solved + '/' + stats.total + ')';
      var meta = 'Rodadas: ' + stats.rounds + ' · Precisao: ' + stats.accuracy + '%' +
        (stats.gaveUp ? ' (Revelado)' : '');
      var map = {
        green: String.fromCodePoint(0x1f7e9),
        yellow: String.fromCodePoint(0x1f7e8),
        red: String.fromCodePoint(0x1f7e5)
      };
      var fallbackSq = String.fromCodePoint(0x2b1b);
      var rows = state.history.map(function (h) {
        return h.results.map(function (r) { return map[r.status] || fallbackSq; }).join('');
      });
      // Agrupa em pares de rodadas por linha se houver muitas rodadas para caber bonito no Discord
      var compact = [];
      for (var i = 0; i < rows.length; i += 4) {
        compact.push(rows.slice(i, i + 4).join('  '));
      }
      return [header, meta, '', compact.join('\n')].join('\n').trim();
    }

    function serialize() {
      return JSON.stringify(state);
    }

    function restore(jsonString) {
      try {
        var parsed = JSON.parse(jsonString);
        if (!parsed || typeof parsed !== 'object' || !parsed.solved || !parsed.hints) return false;
        state.round = Number(parsed.round) || 0;
        state.gaveUp = Boolean(parsed.gaveUp);
        state.solved = Object.create(null);
        Object.keys(parsed.solved).forEach(function (k) {
          if (byId[k] && parsed.solved[k]) state.solved[k] = true;
        });
        state.staged = Object.create(null);
        if (parsed.staged) {
          Object.keys(parsed.staged).forEach(function (k) {
            var nameId = parsed.staged[k];
            if (byId[k] && byId[nameId] && !state.solved[k] && !state.solved[nameId]) {
              state.staged[k] = nameId;
            }
          });
        }
        items.forEach(function (it) {
          var h = parsed.hints[it.id];
          if (h) {
            state.hints[it.id] = {
              status: h.status || 'idle',
              confirmedTier: h.confirmedTier || null,
              eliminatedTiers: Array.isArray(h.eliminatedTiers) ? h.eliminatedTiers.slice() : []
            };
          }
          var tested = parsed.slotTested && parsed.slotTested[it.id];
          state.slotTested[it.id] = Array.isArray(tested) ? tested.slice() : [];
        });
        state.history = Array.isArray(parsed.history) ? parsed.history : [];
        return true;
      } catch (_) {
        return false;
      }
    }

    return {
      MAX_PER_ROUND: MAX_PER_ROUND,
      state: state,
      byId: byId,
      getSolvedCount: getSolvedCount,
      getRemainingCount: getRemainingCount,
      getRequiredBatchSize: getRequiredBatchSize,
      getStagedEntries: getStagedEntries,
      findSlotForStagedName: findSlotForStagedName,
      stageGuess: stageGuess,
      unstageSlot: unstageSlot,
      clearStaged: clearStaged,
      canVerify: canVerify,
      evaluateRound: evaluateRound,
      giveUp: giveUp,
      getStats: getStats,
      formatShareText: formatShareText,
      serialize: serialize,
      restore: restore
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createGameEngine: createGameEngine };
  } else {
    root.createGameEngine = createGameEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
