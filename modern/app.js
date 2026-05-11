const STORAGE_KEY = "bq_legacy_rebuild_v1";

const FALLBACK_DATA = {
  skills: [
    {
      id: "legacy-mock",
      name: "Legacy Fallback",
      language: "English",
      characterSet: ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"],
      exercises: [
        {
          id: "mock-mcq",
          type: "MCQ",
          prompt: "Which prompt type does this modern rebuild demonstrate?",
          skillId: "legacy-mock",
          options: ["Unit tests", "Exercise flow", "Only docs", "No UI"],
          correctIndex: 1,
          difficulty: 1,
        },
        {
          id: "mock-translate",
          type: "Translate",
          prompt: "Translate to English: पुनरावृत्ति",
          skillId: "legacy-mock",
          correctAnswers: ["repetition", "revision", "repeat"],
          difficulty: 1,
        },
        {
          id: "mock-tile",
          type: "TileOrder",
          prompt: "Arrange to say 'legacy rebuild' in order",
          skillId: "legacy-mock",
          tiles: ["rebuild", "legacy", "app"],
          correctOrder: ["legacy", "rebuild", "app"],
          difficulty: 2,
        },
      ],
    },
  ],
};

const state = {
  dataset: null,
  exercises: [],
  filtered: [],
  selectedLanguage: "All",
  selectedSkill: "All",
  selectedType: "All",
  sessionMode: "adaptive",
  sessionLimit: 20,
  cursor: 0,
  sessionCount: 0,
  sessionTotalCorrect: 0,
  running: false,
  currentExercise: null,
  translationValue: "",
  selectedTiles: [],
  availableTiles: [],
  tileMap: new Map(),
  profile: {
    xp: 0,
    streak: 0,
    totalAttempts: 0,
    correctAttempts: 0,
    sessions: [],
    exerciseProgress: {},
    lastActivityDate: null,
  },
  history: [],
};

const dom = {
  languageFilter: document.getElementById("languageFilter"),
  skillFilter: document.getElementById("skillFilter"),
  typeFilter: document.getElementById("typeFilter"),
  sessionMode: document.getElementById("sessionMode"),
  sessionLimit: document.getElementById("sessionLimit"),
  startSession: document.getElementById("startSession"),
  pauseSession: document.getElementById("pauseSession"),
  exportJson: document.getElementById("exportJson"),
  exerciseTitle: document.getElementById("exerciseTitle"),
  exercisePrompt: document.getElementById("exercisePrompt"),
  exerciseBody: document.getElementById("exerciseBody"),
  resultPill: document.getElementById("resultPill"),
  topline: document.getElementById("topline"),
  statXp: document.getElementById("statXp"),
  statStreak: document.getElementById("statStreak"),
  statAccuracy: document.getElementById("statAccuracy"),
  statAttempts: document.getElementById("statAttempts"),
  accuracyMeter: document.getElementById("accuracyMeter"),
  skillCards: document.getElementById("skillCards"),
  historyList: document.getElementById("historyList"),
  charBank: document.getElementById("charBank"),
  copyNotice: document.getElementById("copyNotice"),
  helpDialog: document.getElementById("helpDialog"),
  openHelp: document.getElementById("openHelp"),
  closeHelp: document.getElementById("closeHelp"),
};

function nowIsoDate() {
  const d = new Date();
  return d.toISOString().slice(0, 10);
}

function normalizeAnswer(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[!?.]$/g, "");
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function getExerciseKey(exercise) {
  return `${exercise.skillId}::${exercise.id}`;
}

function isDue(entry, nowMs) {
  return !entry.nextDueAt || nowMs >= entry.nextDueAt;
}

function computeNextDue(previousStreak, difficulty, wasCorrect) {
  const difficultyPenalty = Math.max(1, difficulty || 1);
  if (!wasCorrect) {
    return Date.now() + 6 * 60 * 1000; // 6 minutes of cool-down after miss
  }
  const growth = [20, 35, 55, 90, 130, 200, 280];
  const bucket = Math.min(previousStreak, growth.length - 1);
  return Date.now() + growth[bucket] * 60 * 1000 / Math.max(1, difficultyPenalty);
}

function flattenExercises(data) {
  const pool = [];
  for (const skill of data.skills) {
    for (const exercise of skill.exercises || []) {
      pool.push({ ...exercise, skillName: skill.name, language: skill.language, skillId: skill.id });
    }
  }
  return pool;
}

function updateProgressFromStorage() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    state.profile = {
      ...state.profile,
      ...parsed.profile,
      exerciseProgress: parsed.profile?.exerciseProgress || {},
      sessions: parsed.profile?.sessions || [],
    };
    state.history = parsed.history || [];
  } catch (error) {
    console.warn("Ignoring unreadable storage payload", error);
  }
}

function saveState() {
  const payload = {
    profile: state.profile,
    history: state.history,
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

function renderHeaderStats() {
  const accuracy = state.profile.totalAttempts > 0
    ? Math.round((state.profile.correctAttempts / state.profile.totalAttempts) * 100)
    : 0;
  dom.statXp.textContent = String(state.profile.xp);
  dom.statStreak.textContent = String(state.profile.streak);
  dom.statAttempts.textContent = String(state.profile.totalAttempts);
  dom.statAccuracy.textContent = `${accuracy}%`;
  dom.accuracyMeter.style.width = `${clamp(accuracy, 0, 100)}%`;
}

function renderFilters() {
  const languageSet = ["All", ...new Set(state.dataset.skills.map((s) => s.language))];
  dom.languageFilter.innerHTML = languageSet
    .map((lang) => `<option>${lang}</option>`)
    .join("");
  const skillSet = ["All", ...state.dataset.skills.map((s) => s.id)];
  dom.skillFilter.innerHTML = skillSet
    .map((skill) => `<option value="${skill}">${skill}</option>`)
    .join("");
}

function renderCharacterBank(skillId) {
  let bank = [];
  const selected = state.dataset.skills.find((s) => s.id === skillId);
  if (selected?.characterSet?.length > 0) {
    bank = selected.characterSet.slice(0, 80);
  } else {
    bank = ["a", "b", "c", "d", "e"];
  }
  dom.charBank.innerHTML = bank
    .map(
      (char) =>
        `<button type="button" class="mcq-option char-chip" data-copy="${encodeURIComponent(char)}">${char}</button>`
    )
    .join("");
}

function getFilteredExercises() {
  return state.exercises.filter((exercise) => {
    const languageMatch =
      state.selectedLanguage === "All" || exercise.language === state.selectedLanguage;
    const skillMatch = state.selectedSkill === "All" || exercise.skillId === state.selectedSkill;
    const typeMatch = state.selectedType === "All" || exercise.type === state.selectedType;
    return languageMatch && skillMatch && typeMatch;
  });
}

function pickNextExercise() {
  if (!state.filtered.length) return null;
  if (state.sessionMode === "random") {
    return state.filtered[Math.floor(Math.random() * state.filtered.length)];
  }

  const now = Date.now();
  const ranked = [...state.filtered].map((exercise) => {
    const progress = state.profile.exerciseProgress[getExerciseKey(exercise)] || {};
    const nextDue = progress.nextDueAt || 0;
    const dueWeight = isDue(progress, now) ? 0 : 1;
    const score = (progress.correctStreak || 0) * -6 + (progress.totalAttempts || 0) * 0.5 + dueWeight * 100;
    return { exercise, score, dueWeight, nextDue };
  });

  ranked.sort((a, b) => {
    if (a.dueWeight !== b.dueWeight) return a.dueWeight - b.dueWeight;
    if (a.nextDue !== b.nextDue) return a.nextDue - b.nextDue;
    return b.score - a.score;
  });

  if (state.sessionMode === "adaptive") {
    const top = ranked.slice(0, Math.min(5, ranked.length));
    return top[Math.floor(Math.random() * top.length)].exercise;
  }

  const dueOnly = ranked.filter((entry) => isDue(state.profile.exerciseProgress[getExerciseKey(entry.exercise)] || {}, now));
  return (dueOnly[0] || ranked[0]).exercise;
}

function evaluateMCQ(exercise, selectedIndex) {
  const isCorrect = selectedIndex === exercise.correctIndex;
  finalizeResult(exercise, isCorrect, {
    selected: exercise.options[selectedIndex],
    expected: exercise.options[exercise.correctIndex],
  });
}

function evaluateTranslate(exercise, typedValue) {
  const normalized = normalizeAnswer(typedValue);
  const expected = (exercise.correctAnswers || []).map((candidate) => normalizeAnswer(candidate));
  const isCorrect = expected.includes(normalized);
  finalizeResult(exercise, isCorrect, {
    typedValue,
    expected: exercise.correctAnswers?.[0] || "",
  });
}

function evaluateTileOrder(exercise) {
  const expected = exercise.correctOrder || [];
  const actual = state.selectedTiles;
  const isCorrect =
    actual.length === expected.length &&
    expected.every((value, index) => value === actual[index]);
  finalizeResult(exercise, isCorrect, {
    selected: actual.join(" / "),
    expected: expected.join(" / "),
  });
}

function finalizeResult(exercise, isCorrect, details) {
  const key = getExerciseKey(exercise);
  const current = state.profile.exerciseProgress[key] || {
    totalAttempts: 0,
    correctAttempts: 0,
    correctStreak: 0,
    nextDueAt: Date.now(),
  };
  current.totalAttempts += 1;
  if (isCorrect) {
    current.correctAttempts += 1;
    current.correctStreak += 1;
  } else {
    current.correctStreak = 0;
  }
  current.nextDueAt = computeNextDue(current.correctStreak, exercise.difficulty || 1, isCorrect);
  state.profile.exerciseProgress[key] = current;

  state.profile.totalAttempts += 1;
  state.profile.correctAttempts += isCorrect ? 1 : 0;
  state.sessionCount += 1;
  if (isCorrect) {
    state.sessionTotalCorrect += 1;
    const baseGain = Math.max(3, 12 - (exercise.difficulty || 1) * 2);
    state.profile.xp += baseGain;
  }

  const today = nowIsoDate();
  if (state.profile.lastActivityDate !== today) {
    if (!state.profile.lastActivityDate) {
      state.profile.streak = 1;
    } else {
      const prev = new Date(state.profile.lastActivityDate);
      const diff = Math.round((Date.now() - prev.getTime()) / (1000 * 60 * 60 * 24));
      state.profile.streak = diff <= 1 ? state.profile.streak + 1 : 1;
    }
    state.profile.lastActivityDate = today;
  }

  const attempt = {
    when: new Date().toISOString(),
    prompt: exercise.prompt,
    type: exercise.type,
    skill: exercise.skillId,
    language: exercise.language,
    isCorrect,
    selected: details.selected,
    expected: details.expected,
  };
  state.history.unshift(attempt);
  if (state.history.length > 12) state.history.pop();

  state.profile.sessions.push({
    exerciseId: key,
    correct: isCorrect,
    type: exercise.type,
    xp: state.profile.xp,
    at: attempt.when,
  });

  dom.resultPill.hidden = false;
  dom.resultPill.className = `result-pill ${isCorrect ? "good" : "bad"}`;
  dom.resultPill.textContent = isCorrect
    ? `Correct — XP + ${Math.max(3, 12 - (exercise.difficulty || 1) * 2)}`
    : `Not quite — expected: ${details.expected}`;

  renderHeaderStats();
  renderSkillCards();
  renderHistory();
  saveState();

  if (state.sessionCount >= state.sessionLimit) {
    dom.topline.textContent = "Session complete. Tune limits and start a new round.";
    state.running = false;
    state.currentExercise = null;
    dom.exerciseTitle.textContent = "Session complete";
    dom.exercisePrompt.textContent = `Final score: ${state.sessionTotalCorrect}/${state.sessionLimit}`;
    dom.exerciseBody.innerHTML = "<p class='subtle'>Press Start Session to continue.</p>";
    return;
  }
  renderNext();
}

function buildExerciseBodyMcq(exercise) {
  const options = exercise.options || [];
  return `
    <div class="exercise-body-inner">
      <p><strong>Prompt:</strong> ${exercise.prompt}</p>
      <div class="mcq-list" role="list">
        ${options
          .map(
            (option, index) =>
              `<button type="button" class="mcq-option" data-exec-index="${index}" aria-label="Option ${index + 1}">${option}</button>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function buildExerciseBodyTranslate(exercise) {
  return `
    <div class="exercise-body-inner">
      <p><strong>Prompt:</strong> ${exercise.prompt}</p>
      <div class="translation-row">
        <input id="translateInput" type="text" placeholder="Type your translation..." autocomplete="off" />
        <button id="translateSubmit" type="button">Submit</button>
      </div>
      <p class="subtle">Exact-match (case-insensitive) check with minor alias support.</p>
    </div>
  `;
}

function buildExerciseBodyTile(exercise) {
  const bank = [...(exercise.tiles || [])];
  state.availableTiles = bank;
  state.selectedTiles = [];

  return `
    <div class="exercise-body-inner">
      <p><strong>Prompt:</strong> ${exercise.prompt}</p>
      <p><span class="subtle">Tip:</span> Build the answer by clicking a tile.</p>
      <div class="tile-bank" id="tileBank" role="list"></div>
      <p><strong>Your answer:</strong></p>
      <div class="tile-answer" id="tileAnswer" role="list"></div>
      <div class="translation-row">
        <button id="tileReset" type="button">Reset</button>
        <button id="tileSubmit" type="button">Submit</button>
      </div>
    </div>
  `;
}

function renderTileControls(exercise) {
  const bankContainer = document.getElementById("tileBank");
  const answerContainer = document.getElementById("tileAnswer");

  bankContainer.innerHTML = state.availableTiles
    .map((tile) => `<button type="button" class="tile" data-tile="${encodeURIComponent(tile)}">${tile}</button>`)
    .join("");
  answerContainer.innerHTML = state.selectedTiles
    .map(
      (tile) => `
      <span class="tile">
        ${tile}
        <span class="remove" data-selected-index="${state.selectedTiles.indexOf(tile)}">×</span>
      </span>
    `
    )
    .join("");
}

function wireExerciseEvents(exercise) {
  if (exercise.type === "MCQ") {
    dom.exerciseBody.querySelectorAll("[data-exec-index]").forEach((button) => {
      button.addEventListener("click", () => {
        const index = Number(button.dataset.execIndex);
        evaluateMCQ(exercise, index);
        dom.exerciseBody.querySelectorAll("[data-exec-index]").forEach((node, idx) => {
          node.disabled = true;
          if (idx === exercise.correctIndex) node.classList.add("correct");
          if (idx === index && idx !== exercise.correctIndex) node.classList.add("incorrect");
        });
      });
    });
  }

  if (exercise.type === "Translate") {
    const submit = document.getElementById("translateSubmit");
    const input = document.getElementById("translateInput");
    submit.addEventListener("click", () => {
      evaluateTranslate(exercise, input.value || "");
      submit.disabled = true;
      input.disabled = true;
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        submit.click();
      }
    });
  }

  if (exercise.type === "TileOrder") {
    dom.exerciseBody.querySelectorAll(".tile[data-tile]").forEach((button) => {
      button.addEventListener("click", () => {
        const tile = decodeURIComponent(button.dataset.tile);
        state.selectedTiles.push(tile);
        state.availableTiles = state.availableTiles.filter((value) => value !== tile);
        renderTileControls(exercise);
        wireExerciseEvents(exercise);
      });
    });

    dom.exerciseBody.querySelectorAll(".remove[data-selected-index]").forEach((button) => {
      button.addEventListener("click", () => {
        const raw = Number(button.dataset.selectedIndex);
        const removed = state.selectedTiles[raw];
        state.selectedTiles.splice(raw, 1);
        state.availableTiles.push(removed);
        renderTileControls(exercise);
        wireExerciseEvents(exercise);
      });
    });

    document.getElementById("tileReset").addEventListener("click", () => {
      state.selectedTiles = [];
      state.availableTiles = exercise.tiles || [];
      renderTileControls(exercise);
      wireExerciseEvents(exercise);
    });
    document.getElementById("tileSubmit").addEventListener("click", () => evaluateTileOrder(exercise));
  }
}

function renderExercise(exercise) {
  if (!exercise) {
    dom.exerciseTitle.textContent = "No exercises";
    dom.exercisePrompt.textContent = "Try selecting a different language/skill filter.";
    dom.exerciseBody.innerHTML = "<p class='subtle'>No exercise available for the selected constraints.</p>";
    return;
  }
  state.currentExercise = exercise;
  state.resultPill.hidden = true;
  dom.exerciseTitle.textContent = `${exercise.type} • ${exercise.skillName} (${exercise.language})`;
  dom.exercisePrompt.textContent = "Type your answer or tap choices to complete this exercise.";

  const body = (() => {
    if (exercise.type === "MCQ") return buildExerciseBodyMcq(exercise);
    if (exercise.type === "Translate") return buildExerciseBodyTranslate(exercise);
    return buildExerciseBodyTile(exercise);
  })();
  dom.exerciseBody.innerHTML = body;
  renderTileControls(exercise);
  wireExerciseEvents(exercise);
  renderCharacterBank(exercise.skillId);
  if (exercise.type === "Translate") {
    document.getElementById("translateInput").focus();
  }
}

function renderSkillCards() {
  const now = Date.now();
  const rows = state.dataset.skills.map((skill) => {
    const exerciseIds = (skill.exercises || []).map((exercise) => getExerciseKey(exercise));
    const attempts = exerciseIds.reduce(
      (sum, id) => sum + (state.profile.exerciseProgress[id]?.totalAttempts || 0),
      0
    );
    const accuracyValues = exerciseIds
      .map((id) => state.profile.exerciseProgress[id])
      .filter(Boolean)
      .map((entry) => (entry.correctAttempts / Math.max(1, entry.totalAttempts)) * 100);
    const accuracy = accuracyValues.length > 0
      ? Math.round(accuracyValues.reduce((s, n) => s + n, 0) / accuracyValues.length)
      : 0;
    const due = exerciseIds.filter((id) => isDue(state.profile.exerciseProgress[id] || {}, now)).length;
    return `
      <li>
        <strong>${skill.name}</strong>
        <div class="subtle">${skill.language} · ${skill.exercises.length} exercises</div>
        <div>Attempts: ${attempts} · Accuracy: ${accuracy}% · Due now: ${due}</div>
      </li>
    `;
  });
  dom.skillCards.innerHTML = rows.join("");
}

function renderHistory() {
  if (state.history.length === 0) {
    dom.historyList.innerHTML = "<li class='subtle'>No attempts yet.</li>";
    return;
  }
  dom.historyList.innerHTML = state.history
    .map((attempt) => {
      const label = attempt.isCorrect ? "✓" : "✗";
      return `<li><strong>${label}</strong> ${attempt.type} • ${attempt.skill} • ${attempt.prompt.slice(0, 52)}`
        + `<div class='subtle'>${attempt.language} · ${attempt.isCorrect ? "correct" : `expected ${attempt.expected}`}</div></li>`;
    })
    .join("");
}

function renderNext() {
  if (!state.running) return;
  state.currentExercise = pickNextExercise();
  if (!state.currentExercise) {
    dom.topline.textContent = "No matching exercise available. Expand filters and restart.";
    state.running = false;
    return;
  }
  renderExercise(state.currentExercise);
}

function bindControls() {
  dom.languageFilter.addEventListener("change", () => {
    state.selectedLanguage = dom.languageFilter.value;
    applyFilter();
  });
  dom.skillFilter.addEventListener("change", () => {
    state.selectedSkill = dom.skillFilter.value;
    applyFilter();
  });
  dom.typeFilter.addEventListener("change", () => {
    state.selectedType = dom.typeFilter.value;
    applyFilter();
  });
  dom.sessionMode.addEventListener("change", () => {
    state.sessionMode = dom.sessionMode.value;
  });
  dom.sessionLimit.addEventListener("change", () => {
    const parsed = Number(dom.sessionLimit.value);
    state.sessionLimit = Number.isFinite(parsed) && parsed > 0 ? parsed : 20;
  });

  dom.startSession.addEventListener("click", () => {
    state.running = true;
    state.cursor = 0;
    state.sessionCount = 0;
    state.sessionTotalCorrect = 0;
    dom.topline.textContent = "Session running. You can pause anytime.";
    renderNext();
  });

  dom.pauseSession.addEventListener("click", () => {
    state.running = false;
    dom.topline.textContent = "Session paused. Resume to continue current filters.";
  });

  dom.exportJson.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ profile: state.profile, history: state.history }, null, 2)], {
      type: "application/json",
    });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = "bq-legacy-modern-session.json";
    anchor.click();
    URL.revokeObjectURL(href);
  });

  dom.charBank.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-copy]");
    if (!button) return;
    const value = decodeURIComponent(button.dataset.copy);
    navigator.clipboard.writeText(value).catch(() => {});
    dom.copyNotice.textContent = `Copied ${value} to clipboard.`;
    setTimeout(() => {
      dom.copyNotice.textContent = "";
    }, 1600);
  });

  dom.openHelp.addEventListener("click", () => dom.helpDialog.showModal());
  dom.closeHelp.addEventListener("click", () => dom.helpDialog.close());
}

function applyFilter() {
  state.selectedLanguage = dom.languageFilter.value;
  state.selectedSkill = dom.skillFilter.value;
  state.selectedType = dom.typeFilter.value;
  state.filtered = getFilteredExercises();
  renderCharacterBank(state.selectedSkill === "All" ? state.dataset.skills[0]?.id : state.selectedSkill);
  renderHeaderStats();
  renderHistory();
  if (!state.running) {
    if (!state.currentExercise && state.filtered.length > 0) {
      dom.exerciseBody.innerHTML = "<p class='subtle'>Filters changed. Press Start Session to continue.</p>";
    } else {
      renderExercise(state.currentExercise);
    }
  }
}

function initUIWithDefaults() {
  renderFilters();
  state.selectedLanguage = "All";
  state.selectedSkill = "All";
  state.selectedType = "All";
  state.sessionMode = "adaptive";
  state.sessionLimit = Number(dom.sessionLimit.value || 20);

  state.filtered = getFilteredExercises();
  renderCharacterBank(state.dataset.skills[0]?.id);
  renderSkillCards();
  renderHeaderStats();
  renderHistory();
  renderExercise(null);
  dom.exerciseTitle.textContent = "Bhasha Quest modern session ready";
  dom.exercisePrompt.textContent = "Press Start Session to begin.";
}

async function bootstrap() {
  try {
    const response = await fetch("data/content.json");
    if (!response.ok) throw new Error(`content.json fetch failed: ${response.status}`);
    state.dataset = await response.json();
  } catch {
    console.warn("Using fallback lesson data for offline/blocked demo mode.");
    state.dataset = FALLBACK_DATA;
  }

  state.exercises = flattenExercises(state.dataset);
  updateProgressFromStorage();
  bindControls();
  initUIWithDefaults();
}

bootstrap();
