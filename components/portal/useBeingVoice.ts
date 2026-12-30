"use client";

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import type { VoiceProfile } from "@/lib/beings";

/** An ordinary speaking voice, used when a being has set its character aside. */
const PLAIN = { pitch: 1, rate: 0.95 };

function pickVoice(voices: SpeechSynthesisVoice[], prefer: string[]) {
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  for (const name of prefer) {
    const match = english.find((v) => v.name.includes(name));
    if (match) return match;
  }
  return english.find((v) => v.default) ?? english[0] ?? null;
}

/**
 * Speak sentence by sentence: Chrome cuts long utterances off partway, and the
 * breath between sentences suits these voices.
 */
export function splitSentences(text: string): string[] {
  return (text.match(/[^.!?…]+[.!?…]*["'”’)]*/g) ?? [])
    .map((s) => s.trim())
    .filter(Boolean);
}

/** A low fifth that swells beneath the voice while it speaks. */
function startTone(ctx: AudioContext, root: number): () => void {
  const now = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.05, now + 1.2);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = root * 5;
  filter.connect(gain).connect(ctx.destination);

  // The slight detuning makes the tone beat slowly, as if breathing.
  const oscillators = [root, root * 1.003, root * 1.5].map((frequency) => {
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.value = frequency;
    osc.connect(filter);
    osc.start();
    return osc;
  });

  return () => {
    const end = ctx.currentTime;
    gain.gain.cancelScheduledValues(end);
    gain.gain.setValueAtTime(gain.gain.value, end);
    gain.gain.linearRampToValueAtTime(0, end + 1.5);
    oscillators.forEach((osc) => osc.stop(end + 1.6));
  };
}

/**
 * Gives a being its voice, using the browser's own speech engine (no extra
 * service or key; the available voices depend on the person's device).
 *
 * `pulseRef` is set to 1 on every spoken word, so the being's form can move
 * with what it is saying.
 */
export function useBeingVoice(
  profile: VoiceProfile,
  pulseRef: MutableRefObject<number>,
) {
  const [supported, setSupported] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const audioRef = useRef<AudioContext | null>(null);
  const stopToneRef = useRef<(() => void) | null>(null);
  const unlockedRef = useRef(false);
  // Each speak() is a new session; events from an older one are ignored.
  const sessionRef = useRef(0);
  // Chrome can garbage-collect an utterance mid-sentence unless it's held.
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const finish = useCallback(() => {
    stopToneRef.current?.();
    stopToneRef.current = null;
    setSpeaking(false);
  }, []);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    finish();
  }, [finish]);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    setSupported(true);
    window.speechSynthesis.getVoices(); // starts loading the list in Chrome
    return () => {
      sessionRef.current += 1;
      window.speechSynthesis.cancel();
      stopToneRef.current?.();
      stopToneRef.current = null;
      // Closing the context would clip the tone's fade; let it finish first.
      const ctx = audioRef.current;
      audioRef.current = null;
      if (ctx) window.setTimeout(() => void ctx.close(), 2000);
    };
  }, []);

  /**
   * Browsers only allow sound that begins with a tap or key press, and replies
   * arrive later than that. Call this from the gesture itself.
   */
  const unlock = useCallback(() => {
    if (!("speechSynthesis" in window)) return;
    if (!audioRef.current && "AudioContext" in window) audioRef.current = new AudioContext();
    void audioRef.current?.resume();
    if (unlockedRef.current) return;
    unlockedRef.current = true;
    const silent = new SpeechSynthesisUtterance(" ");
    silent.volume = 0;
    window.speechSynthesis.speak(silent);
  }, []);

  /** `plain` drops the otherworldly delivery, for moments that need a person's care. */
  const speak = useCallback(
    (text: string, { plain = false }: { plain?: boolean } = {}) => {
      if (!("speechSynthesis" in window)) return;
      stop();
      const session = sessionRef.current;
      const sentences = splitSentences(text);
      const voice = pickVoice(window.speechSynthesis.getVoices(), profile.prefer);

      const sayFrom = (index: number) => {
        if (session !== sessionRef.current) return;
        if (index >= sentences.length) return finish();

        const utterance = new SpeechSynthesisUtterance(sentences[index]);
        utteranceRef.current = utterance;
        utterance.lang = voice?.lang ?? "en-US";
        if (voice) utterance.voice = voice;
        utterance.pitch = plain ? PLAIN.pitch : profile.pitch;
        utterance.rate = plain ? PLAIN.rate : profile.rate;

        utterance.onstart = () => {
          if (session !== sessionRef.current) return;
          setSpeaking(true);
          pulseRef.current = 1;
          const ctx = audioRef.current;
          if (!plain && ctx?.state === "running" && !stopToneRef.current) {
            stopToneRef.current = startTone(ctx, profile.tone);
          }
        };
        utterance.onboundary = () => {
          pulseRef.current = 1;
        };
        utterance.onend = () => sayFrom(index + 1);
        utterance.onerror = () => {
          if (session === sessionRef.current) finish();
        };
        window.speechSynthesis.speak(utterance);
      };
      sayFrom(0);
    },
    [profile, pulseRef, stop, finish],
  );

  return { supported, speaking, speak, stop, unlock };
}
