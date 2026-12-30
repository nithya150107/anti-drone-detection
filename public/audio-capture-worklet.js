// AudioWorklet processor used by src/services/audio/audioDetectionService.ts.
// Runs on the audio rendering thread: it only batches microphone samples (2048 per message) and posts
// them to the main thread. No audio is stored here and nothing leaves the page.
class HaadsCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 2048;
    this.buf = new Float32Array(this.size);
    this.n = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel) {
      for (let i = 0; i < channel.length; i++) {
        this.buf[this.n++] = channel[i];
        if (this.n === this.size) {
          const out = this.buf;
          this.buf = new Float32Array(this.size);
          this.n = 0;
          this.port.postMessage(out, [out.buffer]);
        }
      }
    }
    return true;
  }
}
registerProcessor('haads-capture', HaadsCapture);
