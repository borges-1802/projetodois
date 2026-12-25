let audio: AudioContext | null = null;

export function prepareSound() {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    // sem áudio neste navegador: fica o aviso na tela
  }
}

function beep() {
  if (!audio) return;
  for (const delay of [0, 0.3, 0.6]) {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = 880;
    gain.gain.value = 0.15;
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(audio.currentTime + delay);
    oscillator.stop(audio.currentTime + delay + 0.18);
  }
}

export function pomodoroAlert(body: string) {
  beep();
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  void navigator.serviceWorker
    ?.getRegistration()
    .then((registration) =>
      registration?.showNotification("Nossa Sala", { body, icon: "/icons/icon-192.png", data: { url: "/hoje" } }),
    )
    .catch(() => {});
}
