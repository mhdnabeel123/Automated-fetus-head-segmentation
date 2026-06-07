import { useState, useRef, useEffect, useCallback } from 'react';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000';

// ── Simple markdown renderer (bold, bullets, inline code) ───────────────────
function MdText({ text }) {
  const lines = text.split('\n');
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
      {lines.map((line, i) => {
        // Bullet
        if (line.startsWith('- ') || line.startsWith('• ')) {
          return (
            <div key={i} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
              <span style={{ color: '#a78bfa', marginTop: '0.1rem', flexShrink: 0 }}>▸</span>
              <span>{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        // Heading ##
        if (line.startsWith('## ')) {
          return <p key={i} style={{ fontWeight: 800, color: '#e2e8f0', fontSize: '0.8rem', margin: '0.25rem 0 0' }}>{line.slice(3)}</p>;
        }
        if (line.startsWith('# ')) {
          return <p key={i} style={{ fontWeight: 800, color: '#e2e8f0', fontSize: '0.85rem', margin: '0.25rem 0 0' }}>{line.slice(2)}</p>;
        }
        // Empty line
        if (!line.trim()) return <div key={i} style={{ height: '0.3rem' }} />;
        return <p key={i} style={{ margin: 0, lineHeight: 1.6 }}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

function renderInline(text) {
  // Bold **text** and inline `code`
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} style={{ color: '#e2e8f0', fontWeight: 700 }}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} style={{ background: 'rgba(124,58,237,0.15)', color: '#a78bfa', padding: '0.1rem 0.3rem', borderRadius: '0.25rem', fontSize: '0.85em', fontFamily: 'JetBrains Mono, monospace' }}>{part.slice(1, -1)}</code>;
    }
    return part;
  });
}

// ── Typing cursor ────────────────────────────────────────────────────────────
function Cursor() {
  return (
    <span style={{
      display: 'inline-block', width: '2px', height: '1em',
      background: '#a78bfa', marginLeft: '2px', verticalAlign: 'text-bottom',
      animation: 'blink 0.9s step-end infinite',
    }} />
  );
}

// ── Message bubble ───────────────────────────────────────────────────────────
function Bubble({ msg, streaming }) {
  const isUser = msg.role === 'user';
  return (
    <div style={{
      display: 'flex', gap: '0.625rem',
      flexDirection: isUser ? 'row-reverse' : 'row',
      alignItems: 'flex-start',
    }}>
      {/* Avatar */}
      <div style={{
        width: '1.875rem', height: '1.875rem', borderRadius: '50%', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.875rem',
        background: isUser
          ? 'linear-gradient(135deg,#7c3aed,#2563eb)'
          : 'linear-gradient(135deg,#0f766e,#0891b2)',
        boxShadow: isUser
          ? '0 2px 8px rgba(124,58,237,0.4)'
          : '0 2px 8px rgba(8,145,178,0.4)',
      }}>
        {isUser ? '👤' : '🤖'}
      </div>

      {/* Bubble */}
      <div style={{
        maxWidth: '82%',
        padding: '0.75rem 1rem',
        borderRadius: isUser ? '1rem 0.25rem 1rem 1rem' : '0.25rem 1rem 1rem 1rem',
        background: isUser
          ? 'linear-gradient(135deg,rgba(124,58,237,0.25),rgba(37,99,235,0.2))'
          : 'rgba(255,255,255,0.04)',
        border: isUser
          ? '1px solid rgba(124,58,237,0.3)'
          : '1px solid rgba(255,255,255,0.08)',
        fontSize: '0.75rem',
        color: '#cbd5e1',
        fontFamily: 'Space Grotesk, sans-serif',
        lineHeight: 1.6,
      }}>
        {isUser ? (
          <p style={{ margin: 0 }}>{msg.content}</p>
        ) : (
          <>
            <MdText text={msg.content} />
            {streaming && <Cursor />}
          </>
        )}
      </div>
    </div>
  );
}

// ── Quick question chips ─────────────────────────────────────────────────────
const QUICK_QUESTIONS = [
  'Is the HC measurement within the normal range?',
  'What does the estimated gestational age mean?',
  'Explain the Ramanujan formula used for HC.',
  'What are the clinical implications of this result?',
  'What follow-up should be recommended?',
  'How reliable is the AI segmentation?',
];

// ── Main component ───────────────────────────────────────────────────────────
export default function ClinicalCopilot({ result }) {
  const [messages, setMessages]   = useState([]);
  const [input, setInput]         = useState('');
  const [loading, setLoading]     = useState(false);
  const [expanded, setExpanded]   = useState(true);
  const [streamingIdx, setStreamingIdx] = useState(null);
  const bottomRef   = useRef(null);
  const inputRef    = useRef(null);
  const abortRef    = useRef(null);

  // Auto-scroll to bottom
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Greet on mount
  useEffect(() => {
    if (!result) return;
    const hc = result.head_circumference;
    const greeting = hc?.hc_mm
      ? `👋 Hi! I'm your **Clinical Copilot**. I can see the scan shows a Head Circumference of **${hc.hc_mm} mm** (~${hc.estimated_ga_weeks} weeks GA, status: **${hc.status}**). Ask me anything about this result!`
      : `👋 Hi! I'm your **Clinical Copilot**. Ask me anything about this fetal ultrasound analysis.`;
    setMessages([{ role: 'assistant', content: greeting }]);
  }, [result]);

  const send = useCallback(async (text) => {
    if (!text.trim() || loading) return;
    const userMsg = { role: 'user', content: text.trim() };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    // Placeholder assistant message
    const assistantIdx = newMessages.length;
    setMessages(prev => [...prev, { role: 'assistant', content: '' }]);
    setStreamingIdx(assistantIdx);

    try {
      const controller = new AbortController();
      abortRef.current = controller;

      const resp = await fetch(`${API_BASE}/chat/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: newMessages.map(m => ({ role: m.role, content: m.content })),
          context: result || null,
        }),
      });

      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n').filter(l => l.trim());
        for (const line of lines) {
          try {
            const data = JSON.parse(line);
            if (data.token) {
              accumulated += data.token;
              setMessages(prev => {
                const updated = [...prev];
                updated[assistantIdx] = { role: 'assistant', content: accumulated };
                return updated;
              });
            }
          } catch { /* ignore malformed lines */ }
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        setMessages(prev => {
          const updated = [...prev];
          updated[assistantIdx] = { role: 'assistant', content: '⚠️ Sorry, I could not connect to the AI model. Please ensure Ollama is running with `ollama serve`.' };
          return updated;
        });
      }
    } finally {
      setLoading(false);
      setStreamingIdx(null);
      inputRef.current?.focus();
    }
  }, [messages, loading, result]);

  const handleKey = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); }
  };

  const stop = () => { abortRef.current?.abort(); };

  const clear = () => {
    setMessages([{ role: 'assistant', content: '🔄 Chat cleared. Ask me anything about fetal biometry or this scan!' }]);
    setInput('');
    setLoading(false);
    setStreamingIdx(null);
  };

  return (
    <>
      {/* Blink animation */}
      <style>{`@keyframes blink { 50% { opacity: 0; } }`}</style>

      <div style={{
        background: 'linear-gradient(145deg, rgba(8,4,20,0.98), rgba(14,8,38,0.97))',
        border: '1px solid rgba(124,58,237,0.22)',
        borderRadius: '1.25rem',
        overflow: 'hidden',
        boxShadow: '0 8px 32px rgba(0,0,0,0.5), 0 0 0 1px rgba(124,58,237,0.06)',
        display: 'flex',
        flexDirection: 'column',
      }}>

        {/* ── Header ── */}
        <button
          onClick={() => setExpanded(v => !v)}
          style={{
            width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '1rem 1.25rem', background: 'transparent', border: 'none', cursor: 'pointer',
            borderBottom: expanded ? '1px solid rgba(124,58,237,0.12)' : 'none',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {/* Pulsing dot */}
            <div style={{ position: 'relative', width: '2.5rem', height: '2.5rem', borderRadius: '0.875rem', background: 'linear-gradient(135deg,#7c3aed,#0891b2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 4px 14px rgba(124,58,237,0.35)' }}>
              <span style={{ fontSize: '1.1rem' }}>🤖</span>
              {loading && (
                <span style={{ position: 'absolute', top: '-2px', right: '-2px', width: '10px', height: '10px', borderRadius: '50%', background: '#10b981', border: '2px solid rgba(8,4,20,0.98)', animation: 'blink 1s infinite' }} />
              )}
            </div>
            <div style={{ textAlign: 'left' }}>
              <p style={{ fontSize: '0.875rem', fontWeight: 800, color: '#e2e8f0', fontFamily: 'Space Grotesk', margin: 0 }}>Clinical Copilot</p>
              <p style={{ fontSize: '0.6rem', color: '#475569', margin: 0 }}>Powered by Qwen 2.5 · Ollama</p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
            <span style={{ fontSize: '0.6rem', fontWeight: 800, padding: '0.2rem 0.6rem', borderRadius: '999px', background: 'rgba(16,185,129,0.12)', color: '#10b981', border: '1px solid rgba(16,185,129,0.25)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              {loading ? 'Thinking…' : 'Online'}
            </span>
            <div style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0)', transition: 'transform 0.3s', color: '#64748b' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </div>
          </div>
        </button>

        {expanded && (
          <>
            {/* ── Message area ── */}
            <div style={{
              height: '340px', overflowY: 'auto', padding: '1rem 1.25rem',
              display: 'flex', flexDirection: 'column', gap: '0.875rem',
              scrollbarWidth: 'thin', scrollbarColor: 'rgba(124,58,237,0.3) transparent',
            }}>
              {messages.map((msg, i) => (
                <Bubble key={i} msg={msg} streaming={i === streamingIdx} />
              ))}
              {loading && streamingIdx === null && (
                <div style={{ display: 'flex', gap: '0.625rem', alignItems: 'flex-start' }}>
                  <div style={{ width: '1.875rem', height: '1.875rem', borderRadius: '50%', background: 'linear-gradient(135deg,#0f766e,#0891b2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.875rem', flexShrink: 0 }}>🤖</div>
                  <div style={{ padding: '0.75rem 1rem', borderRadius: '0.25rem 1rem 1rem 1rem', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
                    {[0,1,2].map(i => (
                      <span key={i} style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#a78bfa', animation: `blink 1s ${i*0.2}s infinite` }} />
                    ))}
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* ── Quick question chips ── */}
            {messages.length <= 1 && (
              <div style={{ padding: '0 1.25rem 0.75rem', display: 'flex', flexWrap: 'wrap', gap: '0.375rem' }}>
                {QUICK_QUESTIONS.map((q, i) => (
                  <button key={i} onClick={() => send(q)} disabled={loading}
                    style={{
                      fontSize: '0.62rem', fontWeight: 600, padding: '0.3rem 0.7rem',
                      borderRadius: '999px', cursor: 'pointer', transition: 'all 0.2s',
                      background: 'rgba(124,58,237,0.08)', color: '#94a3b8',
                      border: '1px solid rgba(124,58,237,0.2)', fontFamily: 'Space Grotesk',
                    }}
                    onMouseEnter={e => { e.target.style.background = 'rgba(124,58,237,0.18)'; e.target.style.color = '#c4b5fd'; }}
                    onMouseLeave={e => { e.target.style.background = 'rgba(124,58,237,0.08)'; e.target.style.color = '#94a3b8'; }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {/* ── Divider ── */}
            <div style={{ height: '1px', background: 'rgba(124,58,237,0.1)', margin: '0 1.25rem' }} />

            {/* ── Input bar ── */}
            <div style={{ padding: '0.875rem 1.25rem', display: 'flex', gap: '0.625rem', alignItems: 'flex-end' }}>
              <textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKey}
                disabled={loading}
                placeholder="Ask about the scan, HC measurement, clinical implications…"
                rows={1}
                style={{
                  flex: 1, resize: 'none', border: '1px solid rgba(124,58,237,0.25)',
                  borderRadius: '0.875rem', padding: '0.625rem 0.875rem',
                  background: 'rgba(255,255,255,0.04)', color: '#e2e8f0',
                  fontSize: '0.75rem', fontFamily: 'Space Grotesk, sans-serif',
                  outline: 'none', lineHeight: 1.5, maxHeight: '120px', overflowY: 'auto',
                  transition: 'border-color 0.2s',
                }}
                onFocus={e => { e.target.style.borderColor = 'rgba(124,58,237,0.55)'; }}
                onBlur={e => { e.target.style.borderColor = 'rgba(124,58,237,0.25)'; }}
              />
              {/* Send / Stop button */}
              {loading ? (
                <button onClick={stop} style={{
                  width: '2.5rem', height: '2.5rem', borderRadius: '0.875rem', flexShrink: 0,
                  background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.3)',
                  color: '#ef4444', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.875rem',
                }} title="Stop">■</button>
              ) : (
                <button onClick={() => send(input)} disabled={!input.trim()} style={{
                  width: '2.5rem', height: '2.5rem', borderRadius: '0.875rem', flexShrink: 0,
                  background: input.trim() ? 'linear-gradient(135deg,#7c3aed,#2563eb)' : 'rgba(100,116,139,0.15)',
                  border: 'none', color: 'white', cursor: input.trim() ? 'pointer' : 'not-allowed',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: input.trim() ? '0 4px 14px rgba(124,58,237,0.4)' : 'none',
                  transition: 'all 0.2s', fontSize: '1rem',
                }} title="Send (Enter)">↑</button>
              )}
              {/* Clear */}
              <button onClick={clear} disabled={loading} title="Clear chat" style={{
                width: '2.5rem', height: '2.5rem', borderRadius: '0.875rem', flexShrink: 0,
                background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.875rem',
                transition: 'all 0.2s',
              }}
              onMouseEnter={e => { e.currentTarget.style.color = '#94a3b8'; }}
              onMouseLeave={e => { e.currentTarget.style.color = '#64748b'; }}
              >🗑</button>
            </div>

            {/* Disclaimer */}
            <div style={{ padding: '0.5rem 1.25rem 0.875rem', display: 'flex', alignItems: 'center', gap: '0.375rem' }}>
              <span style={{ fontSize: '0.6rem', color: '#334155' }}>⚠️</span>
              <p style={{ fontSize: '0.6rem', color: '#334155', fontFamily: 'Space Grotesk', margin: 0 }}>
                For research only — not a substitute for professional medical advice.
              </p>
            </div>
          </>
        )}
      </div>
    </>
  );
}
