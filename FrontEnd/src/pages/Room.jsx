import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { useNavigate, useParams } from "react-router-dom";

import { useRoom } from "../context/RoomContext";

import useSocket from "../hooks/useSocket";

import YouTubePlayer from "../components/YouTubePlayer";

import Participants from "../components/Participants";

import Chat from "../components/Chat";

import Toast from "../components/Toast";


function extract(v) {
  v = String(v || "").trim();

  if (/^[A-Za-z0-9_-]{11}$/.test(v)) {
    return v;
  }

  try {
    const u = new URL(v);

    if (u.hostname.includes("youtu.be")) {
      return u.pathname.slice(1, 12);
    }

    if (u.hostname.includes("youtube.com")) {
      const q = u.searchParams.get("v");

      if (q) {
        return q.slice(0, 11);
      }

      const a = u.pathname.split("/").filter(Boolean);

      const i = a.findIndex((x) =>
        ["embed", "shorts", "live"].includes(x),
      );

      if (i >= 0) {
        return a[i + 1]?.slice(0, 11) || "";
      }
    }
  } catch {}

  return "";
}


export default function Room() {
  const { roomId } = useParams();

  const nav = useNavigate();

  const {
    socket,
    connected,
    setRoomState,
    roomState,
  } = useRoom();

  const username = localStorage.getItem("username") || "";

  const [input, setInput] = useState("");

  const [messages, setMessages] = useState([]);

  const [toast, setToast] = useState("");

  const [type, setType] = useState("info");

  const [joining, setJoining] = useState(true);


  const show = useCallback((message, toastType = "info") => {
    setToast(message);
    setType(toastType);
  }, []);


  /*
   * Socket event handlers.
   *
   * IMPORTANT:
   * Server sends sync_state whenever Host/Moderator
   * changes playback.
   */
  const handlers = useMemo(
    () => ({
      /*
       * HOST/MODERATOR → EVERYONE
       */
      sync_state: (state) => {
        setRoomState((previous) => ({
          ...previous,

          videoId: state.videoId,

          playState: state.playState,

          currentTime: Number(state.currentTime) || 0,
        }));
      },


      /*
       * Participants list changed.
       */
      participants_updated: ({ participants }) => {
        setRoomState((previous) => ({
          ...previous,

          participants,
        }));
      },


      /*
       * Someone joined.
       */
      user_joined: ({ username, participants }) => {
        setRoomState((previous) => ({
          ...previous,

          participants,
        }));

        show(
          `${username} joined the room.`,
          "success",
        );
      },


      /*
       * Someone left.
       */
      user_left: ({ username, participants }) => {
        setRoomState((previous) => ({
          ...previous,

          participants,
        }));

        show(`${username} left the room.`);
      },


      /*
       * Role changed.
       */
      role_assigned: ({ participants }) => {
        setRoomState((previous) => ({
          ...previous,

          participants,
        }));
      },


      /*
       * Participant removed.
       */
      participant_removed: ({ participants }) => {
        setRoomState((previous) => ({
          ...previous,

          participants,
        }));
      },


      /*
       * Chat.
       */
      chat_message: (message) => {
        setMessages((previous) =>
          [...previous, message].slice(-100),
        );
      },


      /*
       * Kicked.
       */
      kicked: ({ message }) => {
        show(message, "error");

        nav("/");
      },
    }),

    [setRoomState, show, nav],
  );


  useSocket(roomId, handlers);


  /*
   * JOIN ROOM
   */
  useEffect(() => {
    if (!socket) return;

    if (!username) {
      nav(`/join?room=${roomId}`, {
        replace: true,
      });

      return;
    }

    const hostToken =
      localStorage.getItem(`hostToken:${roomId}`) || "";


    setJoining(true);


    /*
     * Connect socket.
     */
    if (!socket.connected) {
      socket.connect();
    }


    /*
     * IMPORTANT:
     *
     * If socket is already connected,
     * join immediately.
     *
     * Otherwise wait for connect.
     */
    const join = () => {
      socket.emit(
        "join_room",
        {
          roomId,
          username,
          hostToken,
        },
        (response) => {
          if (!response?.success) {
            setJoining(false);

            show(
              response?.message ||
                "Could not join room",
              "error",
            );

            return;
          }


          /*
           * Store room state returned by backend.
           */
          setRoomState({
            roomId: response.roomId,

            userId: response.userId,

            username,

            role: response.role,

            videoId: response.state.videoId,

            playState: response.state.playState,

            currentTime:
              Number(response.state.currentTime) || 0,

            participants:
              response.participants || [],
          });


          setJoining(false);
        },
      );
    };


    if (socket.connected) {
      join();
    } else {
      socket.once("connect", join);
    }


    return () => {
      socket.off("connect", join);
      socket.off("connect", join);

      if (socket.connected) {
        socket.emit("leave_room");
      }
    };
  }, [
    socket,
    roomId,
    username,
    nav,
    setRoomState,
    show,
  ]);


  /*
   * HOST or MODERATOR?
   */
  const controller =
    roomState.role === "Host" ||
    roomState.role === "Moderator";


  const isHost =
    roomState.role === "Host";


  /*
   * Send socket event.
   */
  const emit = useCallback(
    (event, payload) => {
      if (!socket) return;

      socket.emit(
        event,
        payload,
        (response) => {
          if (!response?.success) {
            show(
              response?.message ||
                "Action failed",
              "error",
            );
          }
        },
      );
    },
    [socket, show],
  );


  /*
   * HOST/MODERATOR PLAY
   */
  const play = useCallback(
    (time) => {
      if (!controller) return;

      emit("play", {
        time: Number(time) || 0,
      });
    },
    [emit, controller],
  );


  /*
   * HOST/MODERATOR PAUSE
   */
  const pause = useCallback(
    (time) => {
      if (!controller) return;

      emit("pause", {
        time: Number(time) || 0,
      });
    },
    [emit, controller],
  );


  /*
   * HOST/MODERATOR SEEK
   */
  const seek = useCallback(
    (time) => {
      if (!controller) return;

      emit("seek", {
        time: Number(time) || 0,
      });
    },
    [emit, controller],
  );


  /*
   * Change YouTube video.
   */
  function change(event) {
    event.preventDefault();

    if (!controller) return;

    const id = extract(input);

    if (!id) {
      show(
        "Paste a valid YouTube URL or video ID.",
        "error",
      );

      return;
    }


    emit("change_video", {
      videoId: id,
    });


    setInput("");
  }


  /*
   * Copy invite link.
   */
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        window.location.href,
      );

      show(
        "Invite link copied!",
        "success",
      );
    } catch {
      show(
        "Could not copy invite link.",
        "error",
      );
    }
  }


  /*
   * Leave room.
   */
  function leave() {
    if (socket) {
      socket.emit("leave_room");
    }

    nav("/");
  }


  if (!username) {
    return null;
  }


  return (
    <main className="room">

      <Toast
        message={toast}
        type={type}
        onClose={() => setToast("")}
      />


      {/* HEADER */}
      <section className="room-head">

        <div>

          <div className="eyebrow">
            {connected
              ? "● CONNECTED"
              : "● CONNECTING…"}
          </div>

          <h1>Watch Party</h1>

          <p>
            Share the moment. Stay perfectly in sync.
          </p>

        </div>


        <div className="code">

          <small>
            ROOM CODE
          </small>

          <b>
            {roomId}
          </b>

          <button onClick={copy}>
            Copy invite
          </button>

        </div>

      </section>


      {/* JOINING */}
      {joining ? (

        <div className="loading">

          <div className="spinner" />

          <h2>
            Joining room…
          </h2>

          <p>
            Connecting to the real-time watch party.
          </p>

        </div>

      ) : (

        <div className="layout">


          {/* MAIN */}
          <div className="main">


            {/* VIDEO */}
            <section className="video-card">

              <YouTubePlayer
                videoId={roomState.videoId}

                playState={
                  roomState.playState
                }

                currentTime={
                  roomState.currentTime
                }

                canControl={
                  controller
                }

                onPlay={play}

                onPause={pause}

                onSeek={seek}
              />


              <div className="video-info">

                <div>

                  <span>
                    {roomState.playState ===
                    "playing"
                      ? "● PLAYING"
                      : "Ⅱ PAUSED"}
                  </span>

                  <h2>
                    Shared YouTube timeline
                  </h2>

                  <p>
                    {controller
                      ? "You can control playback for everyone."
                      : "The Host or Moderator controls playback for everyone."}
                  </p>

                </div>


                <strong>
                  {roomState.role}
                </strong>

              </div>

            </section>


            {/* CHANGE VIDEO */}
            {controller && (

              <section className="panel change">

                <div>

                  <div className="eyebrow">
                    HOST CONTROLS
                  </div>

                  <h2>
                    Change video
                  </h2>

                  <p>
                    Paste a YouTube link.
                    Everyone will switch to it.
                  </p>

                </div>


                <form onSubmit={change}>

                  <input
                    value={input}
                    onChange={(e) =>
                      setInput(e.target.value)
                    }
                    placeholder="https://youtube.com/watch?v=..."
                  />

                  <button className="btn primary">
                    Change video
                  </button>

                </form>

              </section>

            )}

          </div>


          {/* SIDEBAR */}
          <aside>

            <Participants
              people={
                roomState.participants
              }

              currentUserId={
                roomState.userId
              }

              isHost={
                isHost
              }

              onRole={(userId, role) =>
                emit(
                  "assign_role",
                  {
                    userId,
                    role,
                  },
                )
              }

              onRemove={(userId) =>
                window.confirm(
                  "Remove this participant?",
                ) &&
                emit(
                  "remove_participant",
                  {
                    userId,
                  },
                )
              }
            />


            <Chat
              messages={messages}

              onSend={(message) =>
                emit(
                  "chat_message",
                  {
                    message,
                  },
                )
              }
            />


            <button
              className="leave"
              onClick={leave}
            >
              Leave room
            </button>

          </aside>

        </div>
      )}

    </main>
  );
}