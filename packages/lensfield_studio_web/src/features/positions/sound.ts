let audio: AudioContext | undefined
let playingUntil = 0

function prepare() {
  if (!window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume().catch(() => {})
}

export function enableSounds() {
  document.addEventListener('pointerdown', prepare)
  document.addEventListener('keydown', prepare)
  return () => {
    document.removeEventListener('pointerdown', prepare)
    document.removeEventListener('keydown', prepare)
    void audio?.close()
    audio = undefined
    playingUntil = 0
  }
}

export function playAlert() {
  prepare()
  // Share one chime when several positions trigger together.
  if (!audio || audio.currentTime < playingUntil) return
  const now = audio.currentTime
  for (const offset of [0, 1.1, 2.2]) {
    for (const [delay, frequency] of [
      [0, 660],
      [0.38, 880],
    ]) {
      const start = now + offset + delay
      const tone = audio.createOscillator()
      const volume = audio.createGain()
      tone.frequency.value = frequency
      volume.gain.setValueAtTime(0, start)
      volume.gain.linearRampToValueAtTime(0.3, start + 0.015)
      volume.gain.setValueAtTime(0.3, start + 0.18)
      volume.gain.exponentialRampToValueAtTime(0.001, start + 0.34)
      tone.connect(volume).connect(audio.destination)
      tone.start(start)
      playingUntil = start + 0.35
      tone.stop(playingUntil)
    }
  }
}
