import React, { useEffect, useRef, useState } from "react";

export default function Chat({ messages = [], onSend }) {
  const [text, setText] = useState("");
  const endRef = useRef(null);

  // IMPORTANT: never make the effect callback async and do not return
  // scrollIntoView(). React expects the effect to return only a cleanup function.
  useEffect(() => {
    if (endRef.current) {
      endRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages]);

  function submit(event) {
    event.preventDefault();

    const message = text.trim();
    if (!message) return;

    onSend?.(message);
    setText("");
  }

  return (
    <section className="panel chat">
      <div className="panel-head">
        <div>
          <div className="eyebrow">LIVE</div>
          <h2>Room chat</h2>
        </div>
        <span className="online">● Online</span>
      </div>

      <div className="messages">
        {messages.length === 0 && (
          <div className="empty">Say hello to the room 👋</div>
        )}

        {messages.map((message, index) => (
          <div
            className="msg"
            key={`${message.userId || message.username || "message"}-${message.createdAt || index}`}
          >
            <b>{message.username || "User"}</b>
            <span>{message.role || "Participant"}</span>
            <p>{message.message}</p>
          </div>
        ))}

        <div ref={endRef} />
      </div>

      <form onSubmit={submit} className="chat-form">
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Write a message…"
          maxLength={500}
        />
        <button type="submit" className="btn primary" disabled={!text.trim()}>
          Send
        </button>
      </form>
    </section>
  );
}
