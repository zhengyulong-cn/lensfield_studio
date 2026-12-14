let audio: AudioContext | undefined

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
  }
}

export function playAlert() {
  prepare()
  if (!audio) return
  for (const offset of [0, 0.19]) {
    const start = audio.currentTime + offset
    const tone = audio.createOscillator()
    const volume = audio.createGain()
    tone.frequency.value = offset ? 880 : 660
    volume.gain.setValueAtTime(0, start)
    volume.gain.linearRampToValueAtTime(0.15, start + 0.012)
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.16)
    tone.connect(volume).connect(audio.destination)
    tone.start(start)
    tone.stop(start + 0.17)
  }
}
