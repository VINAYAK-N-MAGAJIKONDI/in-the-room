import { AlertTriangle, Clock, Send, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ClientProfile, SessionRecord, TranscriptMessage } from '../../shared/types';
import { endSession, processSessionMemory, streamTextChat } from '../lib/api';

interface TextSessionRoomProps {
  client: ClientProfile;
  session: SessionRecord;
  firstMessage: string;
  loadedMemoryCount: number;
  onSessionEnded: (sessionId: string) => void;
}

export function TextSessionRoom({
  client,
  session,
  firstMessage,
  loadedMemoryCount,
  onSessionEnded,
}: TextSessionRoomProps) {
  const [messages, setMessages] = useState<TranscriptMessage[]>(() => [
    {
      id: `greet-${session.id}`,
      sessionId: session.id,
      speaker: 'client',
      content: firstMessage,
      turnIndex: 0,
      createdAt: session.startedAt,
    },
  ]);
  const [draft, setDraft] = useState('');
  const [streamingReply, setStreamingReply] = useState('');
  const [sending, setSending] = useState(false);
  const [ending, setEnding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const startMs = Date.parse(session.startedAt) || Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    }, 1000);
    return () => {
      window.clearInterval(timer);
      abortRef.current?.abort();
    };
  }, [session.startedAt]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingReply]);

  async function handleSend() {
    const text = draft.trim();
    if (!text || sending || ending) return;

    setErrorMsg(null);
    setSending(true);
    setDraft('');
    setStreamingReply('');

    const clientMessageId = crypto.randomUUID();
    const optimisticTherapist: TranscriptMessage = {
      id: `opt-${clientMessageId}`,
      sessionId: session.id,
      speaker: 'therapist',
      content: text,
      turnIndex: messages.length,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticTherapist]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamTextChat(
        session.id,
        text,
        clientMessageId,
        {
          onTherapistSaved: (saved) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === optimisticTherapist.id ? saved : m))
            );
          },
          onDelta: (delta) => {
            setStreamingReply((prev) => prev + delta);
          },
          onDone: (clientMsg) => {
            setStreamingReply('');
            setMessages((prev) => [...prev, clientMsg]);
          },
          onError: (err) => {
            setStreamingReply('');
            setErrorMsg(err);
          },
        },
        controller.signal
      );
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to send message.');
      }
      setStreamingReply('');
    } finally {
      setSending(false);
    }
  }

  async function handleEndSession() {
    if (ending) return;
    setEnding(true);
    abortRef.current?.abort();
    try {
      await endSession(session.id, elapsedSec, null);
      void processSessionMemory(session.id).catch(() => {});
      onSessionEnded(session.id);
    } catch (err) {
      setEnding(false);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to end session.');
    }
  }

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <div className="flex min-h-screen flex-col bg-[#FAF7F4] text-[#171614]">
      {/* Header */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#DDD5CC] bg-white px-4 sm:h-16 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={client.imageUrl}
            alt={client.name}
            className="h-9 w-9 shrink-0 rounded-full border border-[#DDD5CC] object-cover object-top"
          />
          <div className="min-w-0">
            <h1 className="font-serif-editorial truncate text-base font-semibold text-[#171614] sm:text-lg">
              {client.name} · Session {String(session.sessionNumber).padStart(2, '0')}
            </h1>
            <p className="font-mono-editorial truncate text-[10px] uppercase tracking-wider text-[#5A4F48]">
              Text Simulation · {loadedMemoryCount > 0 ? `${loadedMemoryCount} memories linked` : 'First meeting'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DDD5CC] bg-[#FAF7F4] px-3 py-1 font-mono-editorial text-xs tabular-nums text-[#171614]">
            <Clock className="h-3.5 w-3.5 text-[#9A3B1B]" />
            {mins}:{secs}
          </span>
          <button
            type="button"
            disabled={ending}
            onClick={handleEndSession}
            className="rounded-full bg-[#9A3B1B] px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[#7E2E13] disabled:opacity-60 sm:px-5 sm:py-2"
          >
            {ending ? 'Saving...' : 'End & Evaluate'}
          </button>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-6 px-4 py-5 sm:px-6 lg:grid-cols-12">
        {/* Left Context Column (Desktop) */}
        <aside className="hidden space-y-4 lg:col-span-4 lg:block">
          <div className="rounded-lg border border-[#DDD5CC] bg-white p-5">
            <p className="font-mono-editorial text-[10px] uppercase tracking-widest text-[#9A3B1B]">
              Client Context
            </p>
            <h2 className="font-serif-editorial mt-1 text-xl text-[#171614]">
              {client.name}, {client.age}
            </h2>
            <p className="text-xs text-[#5A4F48]">
              {client.occupation} · {client.location}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-[#171614]">
              {client.presentingConcern}
            </p>

            <div className="mt-4 border-t border-[#DDD5CC] pt-3">
              <p className="font-mono-editorial text-[10px] uppercase tracking-wider text-[#5A4F48]">
                Written Communication Style
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#5A4F48]">
                {client.textStyle.cadence} {client.textStyle.emotionalMarkers}
              </p>
            </div>

            {session.objectives && session.objectives.length > 0 && (
              <div className="mt-4 border-t border-[#DDD5CC] pt-3">
                <p className="font-mono-editorial text-[10px] uppercase tracking-wider text-[#1D5C63]">
                  Session Objectives
                </p>
                <ul className="mt-1.5 space-y-1 text-xs text-[#171614]">
                  {session.objectives.map((obj) => (
                    <li key={obj}>• {obj}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-[#DDD5CC] bg-[#F2EDE7]/60 p-4 text-xs text-[#5A4F48]">
            <div className="flex items-center gap-1.5 font-bold text-[#171614]">
              <Sparkles className="h-3.5 w-3.5 text-[#1D5C63]" />
              Text Tone Awareness
            </div>
            <p className="mt-1 leading-relaxed">
              In text therapy, brevity, punctuation, and timing can shift how safe or dismissed a
              client feels.
            </p>
          </div>
        </aside>

        {/* Messaging Area */}
        <section className="flex flex-col overflow-hidden rounded-lg border border-[#DDD5CC] bg-white lg:col-span-8">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" style={{ maxHeight: 'calc(100vh - 230px)' }}>
            {messages.map((m) => {
              const isTherapist = m.speaker === 'therapist';
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isTherapist ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[75%] ${
                      isTherapist
                        ? 'rounded-br-sm bg-[#171614] text-[#FAF7F4]'
                        : 'rounded-bl-sm border border-[#DDD5CC] bg-[#FAF7F4] text-[#171614]'
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{m.content}</p>
                  </div>
                  <span className="mt-1 px-1 font-mono-editorial text-[10px] text-[#5A4F48]">
                    {isTherapist ? 'You' : client.name} ·{' '}
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              );
            })}

            {(sending || streamingReply) && (
              <div className="flex flex-col items-start">
                <div className="max-w-[85%] rounded-2xl rounded-bl-sm border border-[#DDD5CC] bg-[#FAF7F4] px-4 py-3 text-sm leading-relaxed text-[#171614] sm:max-w-[75%]">
                  {streamingReply ? (
                    <p className="whitespace-pre-wrap">{streamingReply}</p>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-[#5A4F48]">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#9A3B1B]" />
                      {client.name} is typing...
                    </span>
                  )}
                </div>
              </div>
            )}
            <div ref={listEndRef} />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mx-4 mb-2 flex items-center gap-2 rounded border border-[#BA1A1A]/40 bg-[#FFDAD6]/40 px-3 py-2 text-xs text-[#93000A]"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="flex items-end gap-2.5 border-t border-[#DDD5CC] bg-[#FAF7F4] p-3 sm:p-4"
          >
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={`Write to ${client.name}... (Enter to send, Shift+Enter for new line)`}
              disabled={sending || ending}
              className="flex-1 resize-none rounded-lg border border-[#DDD5CC] bg-white px-3.5 py-2.5 text-sm text-[#171614] placeholder:text-[#8B7E76] focus:border-[#9A3B1B] focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending || ending}
              aria-label="Send message"
              className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-[#9A3B1B] px-4 text-xs font-bold text-white transition-colors hover:bg-[#7E2E13] disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
