/**
 * AudioWorkletProcessor that captures microphone Float32 samples,
 * downsamples to 24,000 Hz mono PCM16, and posts ~100ms chunks + RMS level.
 */
class PCM24kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetSampleRate = 24000;
    this.chunkSize = 2400; // 100ms at 24kHz
    this.buffer = new Int16Array(this.chunkSize);
    this.bufferIndex = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;

    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    // Compute RMS for visualizer responsiveness
    let sumSq = 0;
    for (let i = 0; i < channel.length; i++) {
      sumSq += channel[i] * channel[i];
    }
    const rms = Math.sqrt(sumSq / channel.length);

    // Downsample from globalThis.sampleRate (typically 48kHz or 44.1kHz) to 24kHz
    const ratio = sampleRate / this.targetSampleRate;
    const outputLength = Math.floor(channel.length / ratio);

    for (let i = 0; i < outputLength; i++) {
      const srcIdx = i * ratio;
      const idx0 = Math.floor(srcIdx);
      const idx1 = Math.min(idx0 + 1, channel.length - 1);
      const frac = srcIdx - idx0;
      const sample = channel[idx0] * (1 - frac) + channel[idx1] * frac;

      const clamped = Math.max(-1, Math.min(1, sample));
      const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;

      this.buffer[this.bufferIndex++] = int16;

      if (this.bufferIndex >= this.chunkSize) {
        const copy = this.buffer.slice(0, this.chunkSize);
        this.port.postMessage(
          { pcm16: copy.buffer, rms },
          [copy.buffer]
        );
        this.bufferIndex = 0;
      }
    }

    return true;
  }
}

registerProcessor("pcm24k-processor", PCM24kProcessor);
