import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import ChatBubble from "../components/chat/ChatBubble";
import ChatInput from "../components/chat/ChatInput";
import { ErrorNotice, NotSavingNotice, WakingNotice } from "../components/feedback/ConversationNotices";
import { useChat } from "../hooks/useChat";

const STARTERS = [
  "Explain retrieval-augmented generation in two short paragraphs",
  "When would you pick FAISS over a database like pgvector?",
  "Write a polite follow-up email after a job interview",
];

export default function Chat() {
  const location = useLocation();
  const chat = useChat(location.state?.sessionId || null, location.state?.fresh || null);
  const { messages, phase, error, loading } = chat;
  const listRef = useRef(null);

  useEffect(() => {
    const list = listRef.current;
    list?.scrollTo?.({ top: list.scrollHeight, behavior: "smooth" });
  }, [messages, phase, error]);

  const last = messages.at(-1);

  return (
    <div className="flex flex-col h-full">
      <header className="px-4 sm:px-7 py-3.5 border-b border-rule flex items-center gap-3 flex-shrink-0 min-w-0">
        <h1 className="m-0 font-display text-[18px] font-semibold flex-shrink-0">Chat</h1>
        {chat.sessionTitle && <span className="text-[14px] text-muted truncate">· {chat.sessionTitle}</span>}
        {messages.length > 0 && (
          <button type="button" className="btn-outline ml-auto py-1.5 text-[14px] flex-shrink-0" onClick={chat.clear}>New chat</button>
        )}
      </header>

      <section ref={listRef} aria-label="Conversation" className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-[880px] mx-auto px-4 sm:px-7 py-7 flex flex-col gap-6">
          {chat.notSaving && <NotSavingNotice onDismiss={chat.dismissNotSaving} />}
          {messages.length === 0 && !error && phase === "idle" && (
            <div className="text-center mt-[10vh]">
              <h2 className="m-0 font-display text-[28px] font-semibold tracking-[-0.02em]">Ask anything</h2>
              <p className="m-0 mt-2 text-[16px] text-muted">A general assistant that keeps the last 40 messages in mind.</p>
            </div>
          )}
          {messages.map((m, i) => (
            <ChatBubble key={i} role={m.role} content={m.content} model={m.model} streaming={m.streaming} />
          ))}
          {phase === "waking" && <WakingNotice onCancel={chat.cancel} />}
          {phase === "thinking" && last?.role === "user" && <p className="m-0 text-[15px] text-muted" role="status">Thinking…</p>}
          {error && !loading && (
            <ErrorNotice error={error} retryIn={chat.retryIn} onRetry={chat.retry} onCancelRetry={chat.cancel} />
          )}
        </div>
      </section>

      <ChatInput onSend={chat.send} loading={loading} suggestions={messages.length ? [] : STARTERS} />
    </div>
  );
}
