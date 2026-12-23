let audio: AudioContext | undefined
let nextTone = 0

export function unlockAudio() {
  if (!window.AudioContext) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume().catch(() => {})
}

export function playAlert() {
  if (!audio || audio.state !== 'running') return
  const start = Math.max(nextTone, audio.currentTime)
  nextTone = start + 1.25
  for (const [offset, hz] of [660, 880, 990].entries()) {
    const time = start + offset * 0.33
    const tone = audio.createOscillator()
    const gain = audio.createGain()
    tone.frequency.value = hz
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(0.26, time + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.4)
    tone.connect(gain).connect(audio.destination)
    tone.start(time)
    tone.stop(time + 0.41)
  }
}

export function releaseAudio() {
  void audio?.close()
  audio = undefined
  nextTone = 0
}
