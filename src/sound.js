// Short synthesized cues. No recorded samples or background music.
const SFX = (() => {
  const key = 'paper-wedding-muted';
  let ctx, master, noise, muted = false;
  try { muted = localStorage.getItem(key) === '1'; } catch { /* storage is optional */ }

  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!ctx) {
      ctx = new Audio();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : .16;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function setMuted(value) {
    muted = value;
    if (master) master.gain.setTargetAtTime(muted ? 0 : .16, ctx.currentTime, .015);
    try { localStorage.setItem(key, muted ? '1' : '0'); } catch { /* session only */ }
  }

  function play(name, { gain = 1, rate = 1, loop = false } = {}) {
    if (!ctx || muted) return null;
    const now = ctx.currentTime;
    if (name === 'shimmer' || name === 'sparkle') {
      const notes = name === 'shimmer' ? [523, 659, 784] : [784, 1047, 1319];
      notes.forEach((hz, i) => {
        const oscillator = ctx.createOscillator(), envelope = ctx.createGain();
        oscillator.frequency.value = hz;
        const t = now + i * .09;
        envelope.gain.setValueAtTime(0, t);
        envelope.gain.linearRampToValueAtTime(.35 * gain, t + .015);
        envelope.gain.exponentialRampToValueAtTime(.0001, t + .8);
        oscillator.connect(envelope).connect(master);
        oscillator.start(t);
        oscillator.stop(t + .82);
      });
      return null;
    }
    const source = ctx.createBufferSource(), band = ctx.createBiquadFilter(), level = ctx.createGain();
    const [frequency, duration] = { open: [700, .18], slide: [1600, .42], scratch: [3200, 1],
      fw1: [130, .52], fw2: [180, .65] }[name];
    source.buffer = noise;
    source.loop = loop;
    source.playbackRate.value = rate;
    band.type = 'bandpass';
    band.frequency.setValueAtTime(frequency, now);
    if (!loop) band.frequency.exponentialRampToValueAtTime(frequency * .32, now + duration);
    source.connect(band).connect(level).connect(master);
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(gain, now + .015);
    source.start();
    if (!loop) {
      level.gain.exponentialRampToValueAtTime(.0001, now + duration);
      source.stop(now + duration);
      return null;
    }
    return {
      gain(value, time) { level.gain.setTargetAtTime(value, ctx.currentTime, time); },
      stop(time) {
        level.gain.setTargetAtTime(0, ctx.currentTime, time / 4);
        source.stop(ctx.currentTime + time);
      }
    };
  }
  return { unlock, play, setMuted, get muted() { return muted; } };
})();
