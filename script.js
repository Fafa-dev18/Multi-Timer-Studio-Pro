const STORAGE_KEY = "multi_timer_studio_pro_v2";

const State = {
  mode: "cronometro",
  isRunning: false,
  animationId: null,

  // Cronômetro
  stopwatchStart: 0,
  stopwatchElapsed: 0,
  laps: [],

  // Temporizador
  timerDuration: 0,
  timerRemaining: 0,
  timerEndTime: 0,

  // Alarme
  alarmTime: null,
  alarmArmed: false,
  alarmRinging: false,
  alarmTone: "digital",
  alarmCheckInterval: null,
  lastTriggeredMinute: null,
};

const UI = {
  liveBadge: document.querySelector("#live-badge"),
  mainDisplay: document.querySelector("#main-display"),
  displayTime: document.querySelector("#display-time"),
  displayMs: document.querySelector("#display-ms"),
  navBtns: document.querySelectorAll(".nav-btn"),

  inputPanel: document.querySelector("#input-panel"),
  timerInputs: document.querySelector("#timer-inputs"),
  timerHours: document.querySelector("#t-hours"),
  timerMin: document.querySelector("#t-min"),
  timerSec: document.querySelector("#t-sec"),
  presetChips: document.querySelectorAll(".preset-chip"),

  alarmInputs: document.querySelector("#alarm-inputs"),
  alarmHours: document.querySelector("#a-hours"),
  alarmMin: document.querySelector("#a-min"),
  alarmTone: document.querySelector("#alarm-tone"),
  btnPreviewSound: document.querySelector("#btn-preview-sound"),
  alarmStatus: document.querySelector("#alarm-status"),

  btnToggle: document.querySelector("#btn-toggle"),
  btnReset: document.querySelector("#btn-reset"),
  btnLap: document.querySelector("#btn-lap"),

  lapsContainer: document.querySelector("#laps-container"),
  lapsList: document.querySelector("#laps-list"),
  toast: document.querySelector("#toast"),
};

const Storage = {
  save() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          mode: State.mode,
          alarmTone: State.alarmTone,
          alarmTime: State.alarmTime,
          alarmArmed: State.alarmArmed,
        }),
      );
    } catch {
      // Ignora restrições de armazenamento
    }
  },

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);

      if (["cronometro", "temporizador", "alarme"].includes(saved.mode)) {
        State.mode = saved.mode;
      }
      if (["digital", "classic", "soft"].includes(saved.alarmTone)) {
        State.alarmTone = saved.alarmTone;
        UI.alarmTone.value = saved.alarmTone;
      }
      if (saved.alarmTime && /^\d{2}:\d{2}$/.test(saved.alarmTime)) {
        const [hh, mm] = saved.alarmTime.split(":");
        State.alarmTime = saved.alarmTime;
        UI.alarmHours.value = hh;
        UI.alarmMin.value = mm;
        State.alarmArmed = Boolean(saved.alarmArmed);
      }
    } catch {
      // Ignora JSON inválido
    }
  },
};

const Toast = {
  timeoutId: null,

  show(message, durationMs = 3200) {
    clearTimeout(this.timeoutId);
    UI.toast.textContent = message;
    UI.toast.classList.remove("hidden");
    this.timeoutId = setTimeout(() => {
      UI.toast.classList.add("hidden");
    }, durationMs);
  },
};

const SoundEngine = {
  audioCtx: null,
  loopInterval: null,

  async unlock() {
    if (!this.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.audioCtx = new AudioCtx();
    }
    if (this.audioCtx.state === "suspended") {
      await this.audioCtx.resume();
    }
    return this.audioCtx.state === "running";
  },

  playNote(freq, startTime, duration, type = "sine", peakGain = 0.35) {
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.audioCtx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  },

  async playOnce(tone = State.alarmTone) {
    const ready = await this.unlock();
    if (!ready) {
      Toast.show("Clique na tela para liberar o áudio do navegador.");
      return;
    }

    const now = this.audioCtx.currentTime;

    if (tone === "digital") {
      // Sequência rítmica de 4 pulsos claros (880Hz -> 1174Hz)
      this.playNote(880, now, 0.11, "triangle", 0.42);
      this.playNote(880, now + 0.14, 0.11, "triangle", 0.42);
      this.playNote(880, now + 0.28, 0.11, "triangle", 0.42);
      this.playNote(1174.66, now + 0.42, 0.22, "triangle", 0.45);
    } else if (tone === "classic") {
      // Campainha dupla estilo relógio de mesa
      this.playNote(783.99, now, 0.24, "sawtooth", 0.24);
      this.playNote(659.25, now + 0.26, 0.28, "sawtooth", 0.24);
    } else {
      // Acorde harmônico suave (Lá menor / Dó maior)
      this.playNote(440, now, 0.75, "sine", 0.32);
      this.playNote(554.37, now + 0.08, 0.75, "sine", 0.25);
      this.playNote(659.25, now + 0.16, 0.85, "sine", 0.28);
    }
  },

  async startLoop() {
    this.stopLoop();
    await this.playOnce();
    this.loopInterval = setInterval(() => {
      this.playOnce();
    }, 1150);
  },

  stopLoop() {
    if (this.loopInterval) {
      clearInterval(this.loopInterval);
      this.loopInterval = null;
    }
  },
};

const TimeUtils = {
  pad(value) {
    return String(Math.max(0, Math.floor(value))).padStart(2, "0");
  },

  splitMs(ms) {
    const safeMs = Math.max(0, ms);
    const hours = Math.floor(safeMs / 3600000);
    const minutes = Math.floor((safeMs % 3600000) / 60000);
    const seconds = Math.floor((safeMs % 60000) / 1000);
    const centiseconds = Math.floor((safeMs % 1000) / 10);

    return {
      hms: `${this.pad(hours)}:${this.pad(minutes)}:${this.pad(seconds)}`,
      cs: `.${this.pad(centiseconds)}`,
    };
  },

  clampInput(inputEl, max) {
    if (inputEl.value === "") return 0;
    let num = parseInt(inputEl.value, 10);
    if (Number.isNaN(num) || num < 0) num = 0;
    if (num > max) num = max;
    inputEl.value = this.pad(num);
    return num;
  },
};

const Engine = {
  setBadge(text, active = false) {
    UI.liveBadge.textContent = text;
    UI.liveBadge.classList.toggle("is-active", active);
  },

  renderDisplay(hms, cs = "", showMs = false) {
    UI.displayTime.textContent = hms;
    UI.displayMs.textContent = cs;
    UI.displayMs.classList.toggle("hidden", !showMs);
  },

  // --- CRONÔMETRO ---
  tickStopwatch() {
    if (!State.isRunning || State.mode !== "cronometro") return;
    State.stopwatchElapsed = Date.now() - State.stopwatchStart;
    const { hms, cs } = TimeUtils.splitMs(State.stopwatchElapsed);
    Engine.renderDisplay(hms, cs, true);
    State.animationId = requestAnimationFrame(Engine.tickStopwatch);
  },

  recordLap() {
    if (!State.isRunning || State.mode !== "cronometro") return;

    const currentTotal = State.stopwatchElapsed;
    const previousTotal =
      State.laps.length > 0 ? State.laps[State.laps.length - 1] : 0;
    const splitDiff = currentTotal - previousTotal;

    State.laps.push(currentTotal);
    UI.lapsContainer.classList.remove("hidden");

    const li = document.createElement("li");
    const indexSpan = document.createElement("span");
    const splitSpan = document.createElement("span");
    const totalSpan = document.createElement("span");

    const splitFormatted = TimeUtils.splitMs(splitDiff);
    const totalFormatted = TimeUtils.splitMs(currentTotal);

    indexSpan.textContent = `#${TimeUtils.pad(State.laps.length)}`;
    splitSpan.textContent = `${splitFormatted.hms}${splitFormatted.cs}`;
    totalSpan.textContent = `${totalFormatted.hms}${totalFormatted.cs}`;

    li.append(indexSpan, splitSpan, totalSpan);
    UI.lapsList.prepend(li);
  },

  // --- TEMPORIZADOR ---
  getTimerInputMs() {
    const h = TimeUtils.clampInput(UI.timerHours, 23);
    const m = TimeUtils.clampInput(UI.timerMin, 59);
    const s = TimeUtils.clampInput(UI.timerSec, 59);
    return (h * 3600 + m * 60 + s) * 1000;
  },

  addTimerPreset(secondsToAdd) {
    const currentMs = this.getTimerInputMs();
    const totalSeconds = Math.min(
      86399,
      Math.floor(currentMs / 1000) + secondsToAdd,
    );

    const h = Math.floor(totalSeconds / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    const s = totalSeconds % 60;

    UI.timerHours.value = TimeUtils.pad(h);
    UI.timerMin.value = TimeUtils.pad(m);
    UI.timerSec.value = TimeUtils.pad(s);

    const { hms } = TimeUtils.splitMs(totalSeconds * 1000);
    this.renderDisplay(hms, "", false);
  },

  tickTimer() {
    if (!State.isRunning || State.mode !== "temporizador") return;

    const remaining = State.timerEndTime - Date.now();
    if (remaining <= 0) {
      State.isRunning = false;
      State.timerRemaining = 0;
      Engine.renderDisplay("00:00:00", "", false);
      UI.btnToggle.textContent = "Silenciar";
      UI.btnToggle.classList.add("is-stop");
      UI.mainDisplay.classList.add("is-ringing");
      Engine.setBadge("Concluído", true);
      State.alarmRinging = true;
      SoundEngine.startLoop();
      Toast.show("Temporizador finalizado!");
      return;
    }

    State.timerRemaining = remaining;
    const displayMs = Math.ceil(remaining / 1000) * 1000;
    const { hms } = TimeUtils.splitMs(displayMs);
    Engine.renderDisplay(hms, "", false);
    State.animationId = requestAnimationFrame(Engine.tickTimer);
  },

  // --- ALARME ---
  startClockMonitor() {
    if (State.alarmCheckInterval) clearInterval(State.alarmCheckInterval);

    const updateClock = () => {
      const now = new Date();
      const hh = TimeUtils.pad(now.getHours());
      const mm = TimeUtils.pad(now.getMinutes());
      const ss = TimeUtils.pad(now.getSeconds());
      const currentHM = `${hh}:${mm}`;

      if (State.mode === "alarme") {
        Engine.renderDisplay(`${hh}:${mm}:${ss}`, "", false);
      }

      if (
        State.alarmArmed &&
        !State.alarmRinging &&
        State.alarmTime === currentHM &&
        State.lastTriggeredMinute !== currentHM
      ) {
        State.lastTriggeredMinute = currentHM;
        State.alarmRinging = true;
        SoundEngine.startLoop();
        UI.mainDisplay.classList.add("is-ringing");
        Engine.setBadge("Tocando", true);
        Toast.show(`Alarme disparado (${currentHM})`);
        if (State.mode === "alarme") {
          UI.btnToggle.textContent = "Silenciar";
          UI.btnToggle.classList.add("is-stop");
        }
      }
    };

    updateClock();
    State.alarmCheckInterval = setInterval(updateClock, 250);
  },

  updateAlarmStatusUI() {
    if (State.alarmArmed && State.alarmTime) {
      UI.alarmStatus.textContent = `Ativo para ${State.alarmTime}`;
      UI.alarmStatus.classList.add("is-armed");
      if (State.mode === "alarme" && !State.alarmRinging) {
        UI.btnToggle.textContent = "Desativar";
        this.setBadge(`Alarme ${State.alarmTime}`, true);
      }
    } else {
      UI.alarmStatus.textContent = "Nenhum alarme ativo";
      UI.alarmStatus.classList.remove("is-armed");
      if (State.mode === "alarme" && !State.alarmRinging) {
        UI.btnToggle.textContent = "Ativar Alarme";
        this.setBadge("Relógio local", false);
      }
    }
  },

  stopRinging() {
    State.alarmRinging = false;
    SoundEngine.stopLoop();
    UI.mainDisplay.classList.remove("is-ringing");
    UI.btnToggle.classList.remove("is-stop");

    if (State.mode === "temporizador") {
      UI.btnToggle.textContent = "Iniciar";
      UI.inputPanel.classList.remove("hidden");
      UI.timerInputs.classList.remove("hidden");
      this.setBadge("Pronto", false);
    } else if (State.mode === "alarme") {
      State.alarmArmed = false;
      Storage.save();
      this.updateAlarmStatusUI();
    }
  },

  // --- CONTROLES PRINCIPAIS ---
  async toggle() {
    await SoundEngine.unlock();

    if (State.alarmRinging) {
      Engine.stopRinging();
      return;
    }

    if (State.mode === "cronometro") {
      if (!State.isRunning) {
        State.isRunning = true;
        State.stopwatchStart = Date.now() - State.stopwatchElapsed;
        UI.btnToggle.textContent = "Pausar";
        UI.btnLap.classList.remove("hidden");
        Engine.setBadge("Em execução", true);
        Engine.tickStopwatch();
      } else {
        State.isRunning = false;
        cancelAnimationFrame(State.animationId);
        UI.btnToggle.textContent = "Retomar";
        Engine.setBadge("Pausado", false);
      }
      return;
    }

    if (State.mode === "temporizador") {
      if (!State.isRunning) {
        if (State.timerRemaining <= 0) {
          const totalMs = Engine.getTimerInputMs();
          if (totalMs <= 0) {
            Toast.show("Defina um tempo maior que zero.");
            return;
          }
          State.timerDuration = totalMs;
          State.timerRemaining = totalMs;
        }
        State.isRunning = true;
        State.timerEndTime = Date.now() + State.timerRemaining;
        UI.timerInputs.classList.add("hidden");
        UI.inputPanel.classList.add("hidden");
        UI.btnToggle.textContent = "Pausar";
        Engine.setBadge("Contagem regressiva", true);
        Engine.tickTimer();
      } else {
        State.isRunning = false;
        cancelAnimationFrame(State.animationId);
        UI.btnToggle.textContent = "Retomar";
        Engine.setBadge("Pausado", false);
      }
      return;
    }

    if (State.mode === "alarme") {
      if (!State.alarmArmed) {
        if (UI.alarmHours.value === "" && UI.alarmMin.value === "") {
          Toast.show("Informe a hora e o minuto do alarme.");
          return;
        }
        const h = TimeUtils.clampInput(UI.alarmHours, 23);
        const m = TimeUtils.clampInput(UI.alarmMin, 59);
        State.alarmTime = `${TimeUtils.pad(h)}:${TimeUtils.pad(m)}`;
        State.alarmArmed = true;
        State.lastTriggeredMinute = null;
        Storage.save();
        Engine.updateAlarmStatusUI();
        Toast.show(`Alarme ativado para ${State.alarmTime}`);
      } else {
        State.alarmArmed = false;
        Storage.save();
        Engine.updateAlarmStatusUI();
        Toast.show("Alarme desativado");
      }
    }
  },

  reset() {
    cancelAnimationFrame(State.animationId);
    State.isRunning = false;

    if (State.alarmRinging) {
      Engine.stopRinging();
    }

    if (State.mode === "cronometro") {
      State.stopwatchElapsed = 0;
      State.laps = [];
      Engine.renderDisplay("00:00:00", ".00", true);
      UI.btnToggle.textContent = "Iniciar";
      UI.btnLap.classList.add("hidden");
      UI.lapsList.textContent = "";
      UI.lapsContainer.classList.add("hidden");
      Engine.setBadge("Pronto", false);
      return;
    }

    if (State.mode === "temporizador") {
      State.timerRemaining = 0;
      State.timerDuration = 0;
      UI.timerHours.value = "";
      UI.timerMin.value = "";
      UI.timerSec.value = "";
      Engine.renderDisplay("00:00:00", "", false);
      UI.inputPanel.classList.remove("hidden");
      UI.timerInputs.classList.remove("hidden");
      UI.btnToggle.textContent = "Iniciar";
      Engine.setBadge("Pronto", false);
      return;
    }

    if (State.mode === "alarme") {
      State.alarmArmed = false;
      State.alarmTime = null;
      State.lastTriggeredMinute = null;
      UI.alarmHours.value = "";
      UI.alarmMin.value = "";
      Storage.save();
      Engine.updateAlarmStatusUI();
      Toast.show("Alarme limpo");
    }
  },

  switchMode(newMode) {
    if (State.isRunning) {
      State.isRunning = false;
      cancelAnimationFrame(State.animationId);
    }

    State.mode = newMode;
    Storage.save();

    UI.navBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === newMode);
    });

    UI.btnLap.classList.add("hidden");
    UI.lapsContainer.classList.add("hidden");
    UI.inputPanel.classList.add("hidden");
    UI.timerInputs.classList.add("hidden");
    UI.alarmInputs.classList.add("hidden");
    UI.btnToggle.classList.remove("is-stop");

    if (newMode === "cronometro") {
      const { hms, cs } = TimeUtils.splitMs(State.stopwatchElapsed);
      Engine.renderDisplay(hms, cs, true);
      UI.btnToggle.textContent =
        State.stopwatchElapsed > 0 ? "Retomar" : "Iniciar";
      Engine.setBadge(State.stopwatchElapsed > 0 ? "Pausado" : "Pronto", false);
      if (State.laps.length > 0) {
        UI.lapsContainer.classList.remove("hidden");
      }
    } else if (newMode === "temporizador") {
      const { hms } = TimeUtils.splitMs(State.timerRemaining);
      Engine.renderDisplay(hms, "", false);
      UI.inputPanel.classList.remove("hidden");
      UI.timerInputs.classList.remove("hidden");
      UI.btnToggle.textContent =
        State.timerRemaining > 0 ? "Retomar" : "Iniciar";
      Engine.setBadge(State.timerRemaining > 0 ? "Pausado" : "Pronto", false);
    } else if (newMode === "alarme") {
      UI.inputPanel.classList.remove("hidden");
      UI.alarmInputs.classList.remove("hidden");
      Engine.updateAlarmStatusUI();
      Engine.startClockMonitor();
    }
  },
};

// Eventos
UI.btnToggle.addEventListener("click", Engine.toggle);
UI.btnReset.addEventListener("click", Engine.reset);
UI.btnLap.addEventListener("click", Engine.recordLap);

UI.navBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    Engine.switchMode(btn.dataset.mode);
  });
});

UI.presetChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const seconds = Number(chip.dataset.seconds);
    Engine.addTimerPreset(seconds);
  });
});

UI.alarmTone.addEventListener("change", (e) => {
  State.alarmTone = e.target.value;
  Storage.save();
  SoundEngine.playOnce(State.alarmTone);
});

UI.btnPreviewSound.addEventListener("click", () => {
  SoundEngine.playOnce(UI.alarmTone.value);
});

// Desbloqueia áudio na primeira interação do usuário com a página
document.addEventListener(
  "pointerdown",
  () => {
    SoundEngine.unlock();
  },
  { once: true },
);

[
  [UI.timerHours, 23],
  [UI.timerMin, 59],
  [UI.timerSec, 59],
  [UI.alarmHours, 23],
  [UI.alarmMin, 59],
].forEach(([input, max]) => {
  input.addEventListener("blur", () => {
    if (input.value !== "") {
      TimeUtils.clampInput(input, max);
    }
  });
});

document.addEventListener("keydown", (e) => {
  const activeTag = document.activeElement?.tagName;
  if (activeTag === "INPUT" || activeTag === "SELECT") return;

  if (e.code === "Space") {
    e.preventDefault();
    Engine.toggle();
  } else if (e.key.toLowerCase() === "r") {
    e.preventDefault();
    Engine.reset();
  }
});

// Inicialização
Storage.load();
Engine.startClockMonitor();
Engine.switchMode(State.mode);
