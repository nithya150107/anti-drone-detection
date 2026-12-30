/**
 * audioFileService.ts — File-based and sample-based acoustic analysis.
 *
 * Allows uploading or testing audio files (.wav, .mp3, etc.) through the exact same
 * front-end (16 kHz resample -> 96x64 log-mel -> ONNX neural network) as the live microphone.
 */

import { audioClassifier } from './audioRuntime';
import { type AudioClassification } from './audioClassifier';
import { resample, patchSamples, YAMNET_STYLE_PARAMS, analyzeSignal, type SignalStats } from './audioFeatures';
import { fusionController } from '../fusion/fusionController';

export interface AudioFileAnalysisResult {
  verdict: 'DRONE DETECTED' | 'AIRPLANE DETECTED' | 'HELICOPTER DETECTED' | 'BIRD DETECTED' | 'WIND DETECTED' | 'AMBIENT BACKGROUND' | 'UNCERTAIN';
  topLabel: string;
  confidence: number;
  droneProbability: number;
  probabilities: Array<{ label: string; probability: number }>;
  latencyMs: number;
  durationSec: number;
  signal: SignalStats;
  windowsCount: number;
  windowResults: AudioClassification[];
}

/**
 * Decode an ArrayBuffer or File into an AudioBuffer using the browser's Web Audio API.
 */
export async function decodeAudioBuffer(data: ArrayBuffer): Promise<AudioBuffer> {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(data);
  } finally {
    void ctx.close();
  }
}

/**
 * Analyze an AudioBuffer through the trained acoustic model.
 */
export async function analyzeAudioBuffer(
  audioBuffer: AudioBuffer,
  options: { updateFusion?: boolean } = {}
): Promise<AudioFileAnalysisResult> {
  await audioClassifier.load();

  const t0 = performance.now();
  const sampleRate = audioBuffer.sampleRate;
  const numChannels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  const durationSec = audioBuffer.duration;

  // Convert to mono
  const mono = new Float32Array(length);
  if (numChannels === 1) {
    mono.set(audioBuffer.getChannelData(0));
  } else {
    for (let ch = 0; ch < numChannels; ch++) {
      const channelData = audioBuffer.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        mono[i] += channelData[i] / numChannels;
      }
    }
  }

  // Resample to 16 kHz if needed
  const targetRate = 16000;
  const samples16k = sampleRate === targetRate ? mono : resample(mono, sampleRate, targetRate);
  const needed = patchSamples(YAMNET_STYLE_PARAMS); // 15600 samples (~0.975s)
  const hop = Math.floor(needed / 2); // 7800 samples (~0.4875s)

  // Extract windows
  const windows: Float32Array[] = [];
  if (samples16k.length <= needed) {
    const padded = new Float32Array(needed);
    padded.set(samples16k);
    windows.push(padded);
  } else {
    for (let offset = 0; offset + needed <= samples16k.length; offset += hop) {
      windows.push(samples16k.subarray(offset, offset + needed));
    }
    // Also include trailing slice if substantial
    if (samples16k.length % hop !== 0 && samples16k.length > needed) {
      windows.push(samples16k.subarray(samples16k.length - needed));
    }
  }

  const results: AudioClassification[] = [];
  for (const win of windows) {
    const res = await audioClassifier.classifyWindow(win, targetRate);
    results.push(res);
  }

  const latencyMs = Math.round(performance.now() - t0);
  const signal = analyzeSignal(samples16k);

  // Aggregate probabilities across valid windows
  const validResults = results.filter((r) => r.confidence !== null);
  const classSums: Record<string, number> = {};
  let totalWindows = 0;
  let maxDroneProb = 0;

  for (const r of validResults) {
    totalWindows++;
    if (r.droneProbability !== null && r.droneProbability > maxDroneProb) {
      maxDroneProb = r.droneProbability;
    }
    for (const p of r.probabilities) {
      classSums[p.label] = (classSums[p.label] || 0) + p.probability;
    }
  }

  const aggregatedProbabilities = Object.entries(classSums).map(([label, sum]) => ({
    label,
    probability: totalWindows > 0 ? sum / totalWindows : 0,
  })).sort((a, b) => b.probability - a.probability);

  const top = aggregatedProbabilities[0] || { label: 'background', probability: 0 };
  const topLabel = top.label;
  const confidence = Math.round(top.probability * 100);

  // Determine verdict
  let verdict: AudioFileAnalysisResult['verdict'] = 'UNCERTAIN';
  if (maxDroneProb >= 0.40 && (topLabel === 'drone' || maxDroneProb >= 0.50)) {
    verdict = 'DRONE DETECTED';
  } else if (topLabel === 'airplane') {
    verdict = 'AIRPLANE DETECTED';
  } else if (topLabel === 'helicopter') {
    verdict = 'HELICOPTER DETECTED';
  } else if (topLabel === 'bird') {
    verdict = 'BIRD DETECTED';
  } else if (topLabel === 'wind') {
    verdict = 'WIND DETECTED';
  } else if (topLabel === 'background' || signal.rmsDbfs < -50) {
    verdict = 'AMBIENT BACKGROUND';
  }

  // Update sensor fusion if requested
  if (options.updateFusion) {
    const isDrone = verdict === 'DRONE DETECTED';
    fusionController.setAudioState({
      availability: 'active',
      latest: {
        source: 'audio',
        timestamp: Date.now(),
        status: isDrone ? 'positive' : 'negative',
        label: topLabel,
        confidence: top.probability,
        details: {
          verdict,
          probabilities: aggregatedProbabilities,
          latencyMs,
          durationSec,
        },
      },
      confirmed: isDrone,
      reason: isDrone ? 'Acoustic Drone Signature Confirmed' : `Acoustic Non-Threat: ${topLabel}`,
    });
  }

  return {
    verdict,
    topLabel,
    confidence,
    droneProbability: Math.round(maxDroneProb * 100),
    probabilities: aggregatedProbabilities.map((p) => ({
      label: p.label,
      probability: Math.round(p.probability * 100),
    })),
    latencyMs,
    durationSec: Math.round(durationSec * 10) / 10,
    signal,
    windowsCount: windows.length,
    windowResults: results,
  };
}

/**
 * Fetch and analyze an audio file from a URL.
 */
export async function analyzeAudioUrl(
  url: string,
  options: { updateFusion?: boolean } = {}
): Promise<AudioFileAnalysisResult> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch audio file from ${url} (HTTP ${resp.status})`);
  }
  const arrayBuffer = await resp.arrayBuffer();
  const audioBuffer = await decodeAudioBuffer(arrayBuffer);
  return analyzeAudioBuffer(audioBuffer, options);
}
