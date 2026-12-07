type SoundCue = "select" | "move" | "capture" | "check" | "victory" | "defeat" | "draw";

type AudioContextLike = AudioContext;

export class Soundboard {
  private context: AudioContextLike | null = null;
  private enabled = true;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled && this.context?.state === "running") {
      void this.context.suspend();
    }
  }

  prime(): void {
    const context = this.ensureContext();
    if (!context) {
      return;
    }
    if (this.enabled && context.state === "suspended") {
      void context.resume();
    }
  }

  play(cue: SoundCue): void {
    if (!this.enabled) {
      return;
    }
    const context = this.ensureContext();
    if (!context || context.state !== "running") {
      return;
    }
    const origin = context.currentTime + 0.01;
    switch (cue) {
      case "select":
        this.tone(context, origin, 660, 0.03, "triangle", 0.018);
        this.tone(context, origin + 0.038, 880, 0.04, "triangle", 0.014);
        break;
      case "move":
        this.tone(context, origin, 280, 0.05, "square", 0.022);
        this.tone(context, origin + 0.055, 340, 0.06, "triangle", 0.016);
        break;
      case "capture":
        this.tone(context, origin, 220, 0.07, "sawtooth", 0.028);
        this.tone(context, origin + 0.05, 170, 0.09, "square", 0.022);
        break;
      case "check":
        this.tone(context, origin, 660, 0.06, "square", 0.022);
        this.tone(context, origin + 0.075, 520, 0.08, "sawtooth", 0.02);
        break;
      case "victory":
        this.tone(context, origin, 392, 0.08, "triangle", 0.026);
        this.tone(context, origin + 0.1, 523.25, 0.1, "triangle", 0.024);
        this.tone(context, origin + 0.22, 659.25, 0.16, "triangle", 0.02);
        break;
      case "defeat":
        this.tone(context, origin, 330, 0.08, "sawtooth", 0.024);
        this.tone(context, origin + 0.1, 246.94, 0.1, "sawtooth", 0.02);
        this.tone(context, origin + 0.22, 196, 0.16, "triangle", 0.018);
        break;
      case "draw":
        this.tone(context, origin, 392, 0.08, "triangle", 0.02);
        this.tone(context, origin + 0.1, 392, 0.12, "triangle", 0.016);
        break;
    }
  }

  private ensureContext(): AudioContextLike | null {
    if (this.context) {
      return this.context;
    }
    const contextCtor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!contextCtor) {
      return null;
    }
    this.context = new contextCtor();
    return this.context;
  }

  private tone(
    context: AudioContextLike,
    startAt: number,
    frequency: number,
    duration: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.02);
  }
}
