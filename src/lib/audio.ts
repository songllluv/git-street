/**
 * Tiny generative ambience — rain hiss + a low synth drone. Everything is
 * synthesised with Web Audio; no audio files, nothing downloaded. Starts only
 * after a click so browsers never block or complain about autoplay.
 */
class AmbientAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private sources: AudioScheduledSourceNode[] = []
  private running = false

  get supported(): boolean {
    return typeof window !== 'undefined' && Boolean(window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
  }

  get active(): boolean {
    return this.running
  }

  async start(): Promise<void> {
    if (!this.supported || this.running) return
    try {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = this.ctx ?? new Ctor()
      this.ctx = ctx
      if (ctx.state === 'suspended') await ctx.resume()

      const master = ctx.createGain()
      master.gain.value = 0
      master.connect(ctx.destination)
      master.gain.linearRampToValueAtTime(0.6, ctx.currentTime + 2.2)
      this.master = master

      // ── rain: looped white noise through soft band-pass shaping ──
      const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
      const data = noiseBuffer.getChannelData(0)
      let last = 0
      for (let i = 0; i < data.length; i += 1) {
        const white = Math.random() * 2 - 1
        last = (last + 0.02 * white) / 1.02
        data[i] = last * 3.2 + white * 0.12
      }
      const noise = ctx.createBufferSource()
      noise.buffer = noiseBuffer
      noise.loop = true
      const rainBand = ctx.createBiquadFilter()
      rainBand.type = 'bandpass'
      rainBand.frequency.value = 1700
      rainBand.Q.value = 0.55
      const rainGain = ctx.createGain()
      rainGain.gain.value = 0.085
      noise.connect(rainBand).connect(rainGain).connect(master)
      noise.start()
      this.sources.push(noise)

      // slow breathing of the rain bed
      const rainLfo = ctx.createOscillator()
      rainLfo.frequency.value = 0.09
      const rainLfoGain = ctx.createGain()
      rainLfoGain.gain.value = 0.018
      rainLfo.connect(rainLfoGain).connect(rainGain.gain)
      rainLfo.start()
      this.sources.push(rainLfo)

      // ── low drone: a few detuned oscillators into a dark low-pass ──
      const droneFilter = ctx.createBiquadFilter()
      droneFilter.type = 'lowpass'
      droneFilter.frequency.value = 240
      droneFilter.Q.value = 2.5
      const droneGain = ctx.createGain()
      droneGain.gain.value = 0.11
      droneFilter.connect(droneGain).connect(master)

      const droneNotes: Array<{ freq: number; type: OscillatorType; gain: number; detune: number }> = [
        { freq: 55, type: 'sawtooth', gain: 0.22, detune: -5 },
        { freq: 55, type: 'sawtooth', gain: 0.16, detune: 7 },
        { freq: 82.41, type: 'triangle', gain: 0.14, detune: 3 },
        { freq: 110, type: 'sine', gain: 0.14, detune: 0 },
      ]
      for (const note of droneNotes) {
        const osc = ctx.createOscillator()
        osc.type = note.type
        osc.frequency.value = note.freq
        osc.detune.value = note.detune
        const g = ctx.createGain()
        g.gain.value = note.gain
        osc.connect(g).connect(droneFilter)
        osc.start()
        this.sources.push(osc)
      }

      // filter slowly opens and closes
      const filterLfo = ctx.createOscillator()
      filterLfo.frequency.value = 0.045
      const filterLfoGain = ctx.createGain()
      filterLfoGain.gain.value = 95
      filterLfo.connect(filterLfoGain).connect(droneFilter.frequency)
      filterLfo.start()
      this.sources.push(filterLfo)

      // ── airy high shimmer ──
      const shimmer = ctx.createOscillator()
      shimmer.type = 'sine'
      shimmer.frequency.value = 440
      const shimmerGain = ctx.createGain()
      shimmerGain.gain.value = 0.006
      const shimmerTrem = ctx.createOscillator()
      shimmerTrem.frequency.value = 0.17
      const shimmerTremGain = ctx.createGain()
      shimmerTremGain.gain.value = 0.005
      shimmerTrem.connect(shimmerTremGain).connect(shimmerGain.gain)
      shimmer.connect(shimmerGain).connect(master)
      shimmer.start()
      shimmerTrem.start()
      this.sources.push(shimmer, shimmerTrem)

      this.running = true
    } catch (error) {
      console.warn('[Git Street] Ambient audio could not start.', error)
      this.running = false
    }
  }

  stop(): void {
    const ctx = this.ctx
    const master = this.master
    if (!ctx || !master) {
      this.running = false
      return
    }
    const now = ctx.currentTime
    try {
      master.gain.cancelScheduledValues(now)
      master.gain.setValueAtTime(Math.max(master.gain.value, 0.0001), now)
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.5)
    } catch {
      /* ignore */
    }
    window.setTimeout(() => {
      for (const src of this.sources) {
        try {
          src.stop()
        } catch {
          /* already stopped */
        }
      }
      this.sources = []
      try {
        master.disconnect()
      } catch {
        /* ignore */
      }
      this.master = null
      this.running = false
    }, 560)
  }
}

export const ambientAudio = new AmbientAudio()
