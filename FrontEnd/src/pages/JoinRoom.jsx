import React, {
  useEffect,
  useState,
} from "react";

import {
  useLocation,
  useNavigate,
} from "react-router-dom";

import { useRoom } from "../context/RoomContext";

export default function JoinRoom() {
  const loc = useLocation();
  const nav = useNavigate();

  const { API_URL } = useRoom();

  const queryRoom =
    new URLSearchParams(
      loc.search
    ).get("room") || "";

  const [
    roomId,
    setRoomId,
  ] = useState(
    queryRoom.toUpperCase()
  );

  const [
    username,
    setUsername,
  ] = useState(
    localStorage.getItem(
      "username"
    ) || ""
  );

  const [
    loading,
    setLoading,
  ] = useState(false);

  const [
    error,
    setError,
  ] = useState("");

  useEffect(() => {
    setRoomId(
      queryRoom.toUpperCase()
    );
  }, [queryRoom]);

  async function submit(event) {
    event.preventDefault();

    setError("");

    const code =
      roomId.trim().toUpperCase();

    const name =
      username.trim();

    if (!code || !name) {
      setError(
        "Enter both the room code and username."
      );
      return;
    }

    try {
      setLoading(true);

      console.log(
        "🔎 Checking room:",
        code
      );

      const response =
        await fetch(
          `${API_URL}/api/rooms/${encodeURIComponent(
            code
          )}`
        );

      const data =
        await response.json();

      console.log(
        "📥 Room response:",
        data
      );

      if (!response.ok) {
        throw new Error(
          data.message ||
            "Room not found"
        );
      }

      /*
       * Save username.
       */
      localStorage.setItem(
        "username",
        name
      );

      /*
       * Go to room.
       *
       * Room.jsx will perform the
       * actual Socket.IO join.
       */
      nav(`/room/${code}`);
    } catch (error) {
      console.error(
        "❌ Join error:",
        error
      );

      setError(
        error.message ||
          "Could not join room"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="center">
      <section className="form-card">
        <div className="eyebrow">
          JOIN A PARTY
        </div>

        <h1>
          Join a watch party
        </h1>

        <p>
          Enter the room code and
          choose your username.
        </p>

        <form
          onSubmit={submit}
        >
          <label>
            Room code

            <input
              value={roomId}
              onChange={(event) =>
                setRoomId(
                  event.target.value
                    .toUpperCase()
                )
              }
              placeholder="AB28C005"
              maxLength={8}
            />
          </label>

          <label>
            Username

            <input
              value={username}
              onChange={(event) =>
                setUsername(
                  event.target.value
                )
              }
              placeholder="Enter your username"
              maxLength={30}
            />
          </label>

          {error && (
            <div className="error">
              {error}
            </div>
          )}

          <button
            className="btn primary wide"
            disabled={
              loading ||
              !roomId.trim() ||
              !username.trim()
            }
          >
            {loading
              ? "Checking room…"
              : "Join Room"}
          </button>
        </form>

        <button
          className="back"
          onClick={() =>
            nav("/")
          }
        >
          ← Back home
        </button>
      </section>
    </main>
  );
}