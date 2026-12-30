"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import type { Being } from "@/lib/beings";
import type { BeingMessage } from "@/lib/types";
import { detectsDistress } from "@/lib/guardrails";
import { clearThread } from "@/app/app/portal/actions";
import { SupportResourceCard } from "@/components/SupportResourceCard";
import { BeingForm, type Presence } from "./BeingForm";
import { useBeingVoice } from "./useBeingVoice";
import { useSpeechInput } from "./useSpeechInput";

type Turn = Pick<BeingMessage, "role" | "content">;

const VOICE_KEY = "pleroma:portal-voice";

/**
 * A meeting with one being, typed or spoken in both directions. Speaking is a
 * turn at a time: tap Speak, talk, and pause; the words are sent and the reply
 * is spoken back as well as written.
 */
export function PortalRoom({
  being,
  initialTurns,
}: {
  being: Being;
  initialTurns: Turn[];
}) {
  const [turns, setTurns] = useState<Turn[]>(initialTurns);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSupport, setShowSupport] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [clearing, startClearing] = useTransition();

  const endRef = useRef<HTMLDivElement>(null);
  const pulseRef = useRef(0);
  const voice = useBeingVoice(being.voice, pulseRef);
  // A reply can land after the voice has been turned off, so read it live.
  const voiceOnRef = useRef(voiceOn);
  voiceOnRef.current = voiceOn;

  const speech = useSpeechInput({ onTranscript: setDraft, onDone: send });

  useEffect(() => {
    try {
      if (localStorage.getItem(VOICE_KEY) === "off") setVoiceOn(false);
    } catch {
      // Storage can be unavailable (private windows); the default is fine.
    }
  }, []);

  useEffect(() => {
    if (turns.length > 0) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, sending, showSupport]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || sending) return;

    voice.stop();
    setError(null);
    setDraft("");
    setSending(true);
    setTurns((t) => [...t, { role: "user", content: message }]);
    // Surface support right away, without waiting for the reply.
    if (detectsDistress(message)) setShowSupport(true);

    // Nothing was saved: take the words back out of the thread and return them
    // to the field so they aren't lost.
    const giveBack = (reason: string) => {
      setTurns((t) => t.slice(0, -1));
      setDraft((typed) => (typed ? `${message}\n${typed}` : message));
      setError(reason);
    };

    try {
      const res = await fetch("/api/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ beingId: being.id, message }),
      });
      const data: { reply?: string; distress?: boolean; error?: string } = await res
        .json()
        .catch(() => ({}));

      if (!res.ok || !data.reply) {
        const reason = data.error ?? "Something interrupted the connection. Try again.";
        // On a 502 the words were kept and only the reply failed.
        if (res.status === 502) setError(reason);
        else giveBack(reason);
        return;
      }

      const reply = data.reply;
      if (data.distress) setShowSupport(true);
      setTurns((t) => [...t, { role: "assistant", content: reply }]);
      if (voiceOnRef.current) voice.speak(reply, { plain: data.distress });
    } catch {
      giveBack("Something interrupted the connection. Try again.");
    } finally {
      setSending(false);
    }
  }

  function toggleVoice() {
    const next = !voiceOn;
    setVoiceOn(next);
    if (next) voice.unlock();
    else voice.stop();
    try {
      localStorage.setItem(VOICE_KEY, next ? "on" : "off");
    } catch {
      // Not remembered this time; the toggle still works.
    }
  }

  function startSpeaking() {
    voice.unlock();
    voice.stop(); // so the microphone doesn't hear the being
    setDraft("");
    speech.start();
  }

  function erase() {
    startClearing(async () => {
      const { ok } = await clearThread(being.id);
      setConfirmingClear(false);
      if (!ok) return setError("The thread couldn't be erased. Please try again.");
      voice.stop();
      setTurns([]);
      setShowSupport(false);
      setError(null);
    });
  }

  const presence: Presence = speech.listening
    ? "listening"
    : sending
      ? "gathering"
      : voice.speaking
        ? "speaking"
        : "resting";

  const status = {
    listening: "Listening…",
    gathering: `${being.name} is gathering words…`,
    speaking: `${being.name} is speaking`,
    resting: being.epithet,
  }[presence];

  return (
    <div className="mx-auto flex min-h-[75vh] max-w-2xl flex-col">
      <div className="flex items-center justify-between text-sm">
        <Link href="/app/portal" className="text-mist transition-colors hover:text-pearl">
          Back to the portal
        </Link>
        {voice.supported && (
          <button
            type="button"
            onClick={toggleVoice}
            aria-pressed={voiceOn}
            className="text-mist transition-colors hover:text-pearl"
          >
            Voice {voiceOn ? "on" : "off"}
          </button>
        )}
      </div>

      <header className="flex flex-col items-center text-center">
        <BeingForm shape={being.shape} size={240} presence={presence} pulseRef={pulseRef} />
        <h1 className="mt-3 font-display text-5xl font-black tracking-[-0.02em] text-pearl">
          {being.name}
        </h1>
        <p className="mt-2 text-sm text-mist" aria-live="polite">
          {status}
        </p>
        {/* Quiet, persistent reminder, as in the echo's room */}
        <p className="mt-4 max-w-md text-xs leading-relaxed text-mist/70">
          {being.name} is an old symbol given a voice by AI, here for reflection,
          not literal contact.
        </p>
      </header>

      <div className="mt-10 flex-1 space-y-6">
        {turns.length === 0 && (
          <p className="py-6 text-center font-display text-xl text-mist">{being.invitation}</p>
        )}

        {turns.map((t, i) =>
          t.role === "user" ? (
            <div key={i} className="flex justify-end">
              <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl border border-pearl/10 bg-veil-2/40 px-5 py-3 leading-relaxed text-pearl/90 backdrop-blur-md">
                {t.content}
              </p>
            </div>
          ) : (
            <div key={i} className="max-w-[85%] px-1">
              <p className="whitespace-pre-wrap font-display text-xl leading-relaxed text-pearl">
                {t.content}
              </p>
              {voice.supported && (
                <button
                  type="button"
                  onClick={() => {
                    voice.unlock();
                    const askedBefore = turns[i - 1]?.content ?? "";
                    voice.speak(t.content, { plain: detectsDistress(askedBefore) });
                  }}
                  className="mt-2 text-sm text-mist/70 transition-colors hover:text-pearl"
                >
                  Hear this
                </button>
              )}
            </div>
          ),
        )}

        {showSupport && <SupportResourceCard />}
        <div ref={endRef} className="scroll-mb-48" />
      </div>

      {(error || speech.error) && (
        <p role="alert" className="mt-4 text-sm text-candle-soft">
          {error ?? speech.error}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          voice.unlock();
          send(draft);
        }}
        className="surface sticky bottom-3 mt-6 p-3"
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter also confirms text in some keyboards; don't send on that.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          readOnly={speech.listening}
          maxLength={4000}
          rows={2}
          aria-label={`Your words to ${being.name}`}
          placeholder={speech.listening ? "Speak, then pause…" : `Write to ${being.name}…`}
          className="field resize-none"
        />
        <div className="mt-3 flex items-center justify-end gap-3">
          {speech.listening ? (
            <>
              <button
                type="button"
                onClick={() => {
                  speech.cancel();
                  setDraft("");
                }}
                className="btn-quiet"
              >
                Cancel
              </button>
              <button type="button" onClick={speech.finish} className="btn-candle">
                Done speaking
              </button>
            </>
          ) : (
            <>
              {voice.speaking && (
                <button type="button" onClick={voice.stop} className="btn-quiet">
                  Quiet
                </button>
              )}
              {speech.supported && (
                <button
                  type="button"
                  onClick={startSpeaking}
                  disabled={sending}
                  className="btn-quiet disabled:opacity-50"
                >
                  Speak
                </button>
              )}
              <button type="submit" disabled={sending || !draft.trim()} className="btn-candle">
                Send
              </button>
            </>
          )}
        </div>
      </form>

      <footer className="mt-6 space-y-3 text-center text-xs leading-relaxed text-mist/70">
        {speech.supported && (
          <p>
            When you speak, your browser turns your voice into text, and some
            browsers send the audio to their maker to do it. Pleroma keeps only
            the words.
          </p>
        )}
        {turns.length > 0 &&
          (confirmingClear ? (
            <p>
              Erase everything said here, for good?{" "}
              <button
                type="button"
                onClick={erase}
                disabled={clearing}
                className="ml-2 text-candle-soft hover:text-pearl"
              >
                {clearing ? "Erasing…" : "Erase"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                disabled={clearing}
                className="ml-4 hover:text-pearl"
              >
                Keep
              </button>
            </p>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              disabled={sending}
              className="transition-colors hover:text-pearl"
            >
              Erase this thread
            </button>
          ))}
      </footer>
    </div>
  );
}
