import { settings } from '../../storage/WebStorage';

let audio: AudioContext | undefined;

export function prepareAudio() {
  if (!settings.sound || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => {});
  } catch {
    // Playback may be unavailable in an embedded browser.
  }
}

export function playFeedback(correct: boolean) {
  if (settings.vibration) navigator.vibrate?.(correct ? 20 : 90);
  playTone(correct ? 660 : 220, correct ? 880 : 130, 0.075);
}

function playTone(startFrequency: number, endFrequency: number, volume: number) {
  if (!settings.sound || audio?.state !== 'running') return;
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  const now = audio.currentTime;
  tone.frequency.setValueAtTime(startFrequency, now);
  tone.frequency.exponentialRampToValueAtTime(endFrequency, now + 0.11);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  tone.connect(gain).connect(audio.destination);
  tone.start(now);
  tone.stop(now + 0.13);
}
