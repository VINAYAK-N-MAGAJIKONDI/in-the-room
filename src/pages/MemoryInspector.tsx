import { ArrowLeft, Database, Layers } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CLIENT_LIST } from '../../shared/clients';
import type {
  ClientMemoryItem,
  SessionMemoryLoad,
  SessionRecord,
  SessionSummary,
} from '../../shared/types';
import { fetchInspectorData } from '../lib/api';

interface MemoryInspectorProps {
  onBack: () => void;
}

export function MemoryInspector({ onBack }: MemoryInspectorProps) {
  const [clientId, setClientId] = useState(CLIENT_LIST[0].id);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<{
    sessions: SessionRecord[];
    memories: ClientMemoryItem[];
    summaries: SessionSummary[];
    memoryLoads: SessionMemoryLoad[];
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    fetchInspectorData(clientId)
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [clientId]);

  const latestLoad = data?.memoryLoads[0] ?? null;

  return (
    <div className="min-h-screen bg-[#FDF8F5] text-[#1C1B19]">
      <header className="border-b border-[#DEC0B8] bg-[#F8F3EF] px-6">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#57423C] hover:text-[#973311]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Practice Desk
          </button>

          <div className="flex items-center gap-2">
            {CLIENT_LIST.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setClientId(c.id)}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                  clientId === c.id
                    ? 'bg-[#973311] text-white'
                    : 'border border-[#DEC0B8] bg-white text-[#57423C] hover:text-[#1C1B19]'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="mb-8 border-b border-[#DEC0B8] pb-6">
          <p className="font-mono-editorial text-xs uppercase tracking-widest text-[#973311]">
            Developer Verification
          </p>
          <h1 className="mt-1 font-serif-editorial text-3xl text-[#1C1B19]">Memory Inspector</h1>
          <p className="mt-1 text-xs text-[#57423C]">
            Inspect persistent D1 sessions, source-attributed memories, and exact context loaded
            into new sessions.
          </p>
        </div>

        {loading || !data ? (
          <p className="text-sm text-[#57423C]">Loading memory records...</p>
        ) : (
          <div className="grid gap-8 lg:grid-cols-2">
            <div className="space-y-6">
              <section className="rounded-md border border-[#DEC0B8] bg-white p-6">
                <h2 className="flex items-center gap-2 font-serif-editorial text-xl text-[#1C1B19]">
                  <Database className="h-4 w-4 text-[#973311]" />
                  Sessions ({data.sessions.length})
                </h2>
                {data.sessions.length === 0 ? (
                  <p className="mt-2 text-xs text-[#57423C]">No sessions recorded for this client.</p>
                ) : (
                  <div className="mt-3 divide-y divide-[#DEC0B8] text-xs">
                    {data.sessions.map((s) => (
                      <div key={s.id} className="flex items-center justify-between py-2.5">
                        <div>
                          <span className="font-mono-editorial font-medium text-[#1C1B19]">
                            SESSION {String(s.sessionNumber).padStart(2, '0')}
                          </span>{' '}
                          <span className="text-[#57423C]">({s.status})</span>
                        </div>
                        <span
                          className={`font-mono-editorial rounded-sm px-2 py-0.5 ${
                            s.memoryStatus === 'completed'
                              ? 'bg-[#E1F3FF] text-[#005C7A]'
                              : s.memoryStatus === 'failed'
                                ? 'bg-[#FFDAD6] text-[#93000A]'
                                : 'bg-[#F2EDE9] text-[#57423C]'
                          }`}
                        >
                          {s.memoryStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-md border border-[#DEC0B8] bg-white p-6">
                <h2 className="font-serif-editorial text-xl text-[#1C1B19]">
                  Extracted Memories ({data.memories.length})
                </h2>
                {data.memories.length === 0 ? (
                  <p className="mt-2 text-xs text-[#57423C]">No extracted memories yet.</p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {data.memories.map((m) => (
                      <li
                        key={m.id}
                        className="rounded border border-[#DEC0B8] bg-[#FDF8F5] p-3 text-xs"
                      >
                        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono-editorial font-medium text-[#973311]">
                            Session {m.sourceSessionNumber} · {m.memoryType}
                          </span>
                          <span className="rounded-sm border border-[#DEC0B8] bg-white px-1.5 py-0.5 text-[10px] text-[#57423C]">
                            {m.confidence}
                          </span>
                        </div>
                        <p className="text-[#1C1B19]">{m.content}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            <div className="space-y-6">
              <section className="rounded-md border border-[#DEC0B8] bg-white p-6">
                <h2 className="flex items-center gap-2 font-serif-editorial text-xl text-[#1C1B19]">
                  <Layers className="h-4 w-4 text-[#973311]" />
                  Context Loaded Into Latest Session
                </h2>
                {!latestLoad ? (
                  <p className="mt-2 text-xs text-[#57423C]">
                    Start a session to inspect what memory context is retrieved and injected.
                  </p>
                ) : (
                  <div className="mt-3 space-y-3 text-xs">
                    <div className="font-mono-editorial flex flex-wrap gap-4 text-[#57423C]">
                      <span>SUMMARIES: {latestLoad.loadedSummaryIds.length}</span>
                      <span>MEMORIES: {latestLoad.loadedMemoryIds.length}</span>
                    </div>
                    <pre className="font-mono-editorial max-h-96 overflow-auto whitespace-pre-wrap rounded border border-[#DEC0B8] bg-[#141311] p-4 text-[11px] leading-relaxed text-[#E6E2DE]">
                      {latestLoad.contextPreview}
                    </pre>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
