"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// The Web Speech recognition API isn't in TypeScript's DOM types yet; this is
// the small part of it used here.
type RecognitionResultEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionConstructor = new () => Recognition;

function getRecognition(): RecognitionConstructor | undefined {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it in your browser's site settings, or type instead.",
  "service-not-allowed": "Speech isn't available in this browser. You can type instead.",
  "audio-capture": "No microphone was found. You can type instead.",
  "no-speech": "Nothing was heard. Tap Speak to try again.",
};

/**
 * Listens for one spoken turn. `onTranscript` receives the words as they form;
 * `onDone` receives the whole turn once the person pauses.
 */
export function useSpeechInput({
  onTranscript,
  onDone,
}: {
  onTranscript: (text: string) => void;
  onDone: (text: string) => void;
}) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef<Recognition | null>(null);

  // Recognition outlives a render, so always call the latest handlers.
  const handlers = useRef({ onTranscript, onDone });
  useEffect(() => {
    handlers.current = { onTranscript, onDone };
  });

  useEffect(() => {
    setSupported(!!getRecognition());
    return () => {
      const active = activeRef.current;
      activeRef.current = null;
      active?.abort();
    };
  }, []);

  const start = useCallback(() => {
    const Recognizer = getRecognition();
    if (!Recognizer || activeRef.current) return;

    const recognition = new Recognizer();
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = true;

    let transcript = "";
    let failed = false;
    recognition.onresult = (e) => {
      transcript = Array.from(e.results, (r) => r[0].transcript).join("").trim();
      handlers.current.onTranscript(transcript);
    };
    recognition.onerror = (e) => {
      failed = true;
      if (e.error !== "aborted") {
        setError(ERRORS[e.error] ?? "Listening was interrupted. Try again, or type instead.");
      }
    };
    recognition.onend = () => {
      // Cancelled or unmounted: the turn was abandoned on purpose.
      if (activeRef.current !== recognition) return;
      activeRef.current = null;
      setListening(false);
      if (!failed && transcript) handlers.current.onDone(transcript);
    };

    setError(null);
    activeRef.current = recognition;
    setListening(true);
    recognition.start();
  }, []);

  /** Stop listening and send what was heard. */
  const finish = useCallback(() => activeRef.current?.stop(), []);

  /** Stop listening and discard what was heard. */
  const cancel = useCallback(() => {
    const active = activeRef.current;
    activeRef.current = null;
    active?.abort();
    setListening(false);
  }, []);

  return { supported, listening, error, start, finish, cancel };
}
