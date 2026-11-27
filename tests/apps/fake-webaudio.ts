/** Minimal fake WebAudio graph shared by the audio engine tests. It records connections, starts, stops, and param automation. */

export class FakeParam {
  value = 1;
  ramps: Array<[number, number]> = [];
  sets: Array<[number, number]> = [];
  setValueAtTime(v: number, t = 0): this {
    this.value = v;
    this.sets.push([v, t]);
    return this;
  }
  linearRampToValueAtTime(v: number, t: number): this {
    this.ramps.push([v, t]);
    return this;
  }
  exponentialRampToValueAtTime(v: number, t: number): this {
    return this.linearRampToValueAtTime(v, t);
  }
  cancelScheduledValues(): this {
    return this;
  }
}

export class FakeNode {
  out: FakeNode[] = [];
  disconnected = false;
  starts: number[] = [];
  stops: Array<number | undefined> = [];
  type = "";
  buffer: unknown = null;
  loop = false;
  onended: (() => void) | null = null;
  gain = new FakeParam();
  frequency = new FakeParam();
  detune = new FakeParam();
  Q = new FakeParam();
  pan = new FakeParam();
  playbackRate = new FakeParam();
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
  constructor(readonly kind: string) {}
  connect(dest: FakeNode): FakeNode {
    this.out.push(dest);
    return dest;
  }
  disconnect(): void {
    this.disconnected = true;
  }
  start(when = 0): void {
    this.starts.push(when);
  }
  stop(when?: number): void {
    this.stops.push(when);
  }
}

export class FakeAudioContext {
  static instances: FakeAudioContext[] = [];
  static decodeGate: Promise<void> | undefined;
  static urlGates: Record<string, Promise<void>> | undefined;
  static decodeCalls = 0;
  state = "running";
  currentTime = 0;
  sampleRate = 8000;
  destination = new FakeNode("destination");
  nodes: FakeNode[] = [];
  closed = false;
  onstatechange: (() => void) | null = null;
  constructor() {
    FakeAudioContext.instances.push(this);
  }
  private mk(kind: string): FakeNode {
    const n = new FakeNode(kind);
    this.nodes.push(n);
    return n;
  }
  createGain = (): FakeNode => this.mk("gain");
  createBiquadFilter = (): FakeNode => this.mk("filter");
  createDynamicsCompressor = (): FakeNode => this.mk("compressor");
  createConvolver = (): FakeNode => this.mk("convolver");
  createStereoPanner = (): FakeNode => this.mk("panner");
  createOscillator = (): FakeNode => this.mk("oscillator");
  createBufferSource = (): FakeNode => this.mk("bufferSource");
  createBuffer(channels: number, length: number, sampleRate: number): unknown {
    return { numberOfChannels: channels, length, sampleRate, duration: length / sampleRate, getChannelData: () => new Float32Array(length) };
  }
  async decodeAudioData(data: { url: string }): Promise<unknown> {
    FakeAudioContext.decodeCalls += 1;
    await FakeAudioContext.decodeGate;
    await FakeAudioContext.urlGates?.[data.url];
    return { isSample: true, url: data.url, duration: 2 };
  }
  resume(): Promise<void> {
    if (this.state === "suspended" || this.state === "interrupted") {
      this.state = "running";
      this.onstatechange?.();
    }
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.closed = true;
    return Promise.resolve();
  }
}

export const isSample = (n: FakeNode): boolean => (n.buffer as { isSample?: boolean } | null)?.isSample === true;
export const sfxSources = (c: FakeAudioContext): FakeNode[] => c.nodes.filter((n) => n.kind === "bufferSource" && isSample(n) && !n.loop);
export const bgmSources = (c: FakeAudioContext): FakeNode[] => c.nodes.filter((n) => n.kind === "bufferSource" && isSample(n) && n.loop);
export const synthSources = (c: FakeAudioContext): FakeNode[] => c.nodes.filter((n) => (n.kind === "oscillator" || n.kind === "bufferSource") && !isSample(n));
export const urlOf = (n: FakeNode): string => (n.buffer as { url: string }).url;
