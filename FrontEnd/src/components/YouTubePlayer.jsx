import React, { useEffect, useRef, useState } from "react";

let youtubeApiPromise = null;

/*
 * Load YouTube IFrame API
 */
function loadYouTubeAPI() {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }

  if (youtubeApiPromise) {
    return youtubeApiPromise;
  }

  youtubeApiPromise = new Promise((resolve) => {
    const previous = window.onYouTubeIframeAPIReady;

    window.onYouTubeIframeAPIReady = () => {
      if (previous) {
        previous();
      }

      resolve(window.YT);
    };

    const existing = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]',
    );

    if (!existing) {
      const script = document.createElement("script");

      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;

      document.body.appendChild(script);
    }
  });

  return youtubeApiPromise;
}

export default function YouTubePlayer({
  videoId,
  playState,
  currentTime,
  canControl,
  onPlay,
  onPause,
  onSeek,
}) {
  const containerRef = useRef(null);
  const playerRef = useRef(null);

  /*
   * Prevent programmatic synchronization
   * from being treated as a user action.
   */
  const syncingRef = useRef(false);

  const playStateRef = useRef(playState);
  const currentTimeRef = useRef(currentTime);

  const [ready, setReady] = useState(false);
  const [localTime, setLocalTime] = useState(0);

  /*
   * Used when browser blocks participant autoplay.
   */
  const [needsInteraction, setNeedsInteraction] =
    useState(false);

  /*
   * Keep latest play state.
   */
  useEffect(() => {
    playStateRef.current = playState;
  }, [playState]);

  /*
   * Keep latest current time.
   */
  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  /*
   * =====================================================
   * CREATE YOUTUBE PLAYER
   * =====================================================
   */
  useEffect(() => {
    let cancelled = false;

    async function createPlayer() {
      await loadYouTubeAPI();

      if (cancelled || !containerRef.current) {
        return;
      }

      /*
       * Destroy previous player.
       */
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {}

        playerRef.current = null;
      }

      /*
       * Create new YouTube player.
       */
      playerRef.current = new window.YT.Player(
        containerRef.current,
        {
          width: "100%",
          height: "100%",

          videoId,

          /*
           * IMPORTANT
           *
           * YouTube's native controls are disabled.
           */
          playerVars: {
            autoplay: 0,

            // REMOVE YouTube Play/Pause controls
            controls: 0,

            // Disable keyboard controls
            disablekb: 1,

            // Don't show related videos
            rel: 0,

            // Minimal YouTube branding
            modestbranding: 1,

            // Disable fullscreen button
            fs: 0,

            // Correct iframe origin
            origin: window.location.origin,
          },

          events: {
            /*
             * =================================================
             * PLAYER READY
             * =================================================
             */
            onReady: (event) => {
              if (cancelled) {
                return;
              }

              setReady(true);

              const time =
                Number(currentTimeRef.current) || 0;

              /*
               * Restore current room position.
               */
              if (time > 0) {
                try {
                  event.target.seekTo(time, true);
                } catch {}
              }

              /*
               * If room is already playing,
               * attempt to start the participant.
               */
              if (
                playStateRef.current ===
                "playing"
              ) {
                setTimeout(() => {
                  if (!playerRef.current) {
                    return;
                  }

                  syncingRef.current = true;

                  try {
                    playerRef.current.playVideo();
                  } catch {}

                  /*
                   * Check whether autoplay worked.
                   */
                  setTimeout(() => {
                    try {
                      if (!playerRef.current) {
                        return;
                      }

                      const state =
                        playerRef.current.getPlayerState();

                      /*
                       * YT.PlayerState.PLAYING = 1
                       */
                      if (
                        state !== 1 &&
                        !canControl
                      ) {
                        setNeedsInteraction(true);
                      }
                    } catch {}

                    syncingRef.current = false;
                  }, 800);
                }, 300);
              } else {
                try {
                  event.target.pauseVideo();
                } catch {}
              }
            },

            /*
             * =================================================
             * PLAYER STATE CHANGE
             * =================================================
             */
            onStateChange: (event) => {
              /*
               * YT.PlayerState.PLAYING = 1
               */
              if (event.data === 1) {
                setNeedsInteraction(false);
              }

              /*
               * IMPORTANT:
               *
               * Do NOT emit play/pause here.
               *
               * Server is the source of truth.
               */
            },

            /*
             * =================================================
             * YOUTUBE ERROR
             * =================================================
             */
            onError: (event) => {
              console.error(
                "YouTube player error:",
                event.data,
              );
            },
          },
        },
      );
    }

    createPlayer();

    /*
     * CLEANUP
     */
    return () => {
      cancelled = true;

      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {}

        playerRef.current = null;
      }

      setReady(false);
      setNeedsInteraction(false);
    };
  }, [videoId]);

  /*
   * =====================================================
   * SERVER → PLAYER SYNCHRONIZATION
   * =====================================================
   */
  useEffect(() => {
    if (!ready || !playerRef.current) {
      return;
    }

    const player = playerRef.current;

    const time = Math.max(
      0,
      Number(currentTime) || 0,
    );

    syncingRef.current = true;

    try {
      /*
       * Synchronize timeline first.
       */
      const current =
        player.getCurrentTime();

      if (
        Math.abs(current - time) > 0.7
      ) {
        player.seekTo(time, true);
      }

      /*
       * Synchronize play/pause.
       */
      if (playState === "playing") {
        player.playVideo();
      } else {
        player.pauseVideo();

        /*
         * If room is paused,
         * no interaction is required.
         */
        if (!canControl) {
          setNeedsInteraction(false);
        }
      }
    } catch (error) {
      console.error(
        "Player sync error:",
        error,
      );
    }

    const timer = setTimeout(() => {
      syncingRef.current = false;
    }, 700);

    return () => {
      clearTimeout(timer);
    };
  }, [
    playState,
    currentTime,
    ready,
    canControl,
  ]);

  /*
   * =====================================================
   * UPDATE LOCAL TIME
   * =====================================================
   */
  useEffect(() => {
    if (!ready || !playerRef.current) {
      return;
    }

    const interval = setInterval(() => {
      try {
        if (playerRef.current) {
          setLocalTime(
            playerRef.current.getCurrentTime(),
          );
        }
      } catch {}
    }, 500);

    return () => {
      clearInterval(interval);
    };
  }, [ready]);

  /*
   * =====================================================
   * PARTICIPANT START
   * =====================================================
   *
   * If Chrome blocks autoplay, participant
   * can click this once.
   */
  function handleParticipantStart() {
    if (!playerRef.current) {
      return;
    }

    const time = Math.max(
      0,
      Number(currentTimeRef.current) || 0,
    );

    try {
      syncingRef.current = true;

      /*
       * First move to synchronized position.
       */
      playerRef.current.seekTo(
        time,
        true,
      );

      /*
       * Then play.
       */
      playerRef.current.playVideo();

      setNeedsInteraction(false);

      setTimeout(() => {
        syncingRef.current = false;
      }, 700);
    } catch (error) {
      console.error(
        "Participant playback error:",
        error,
      );
    }
  }

  /*
   * =====================================================
   * HOST / MODERATOR PLAY
   * =====================================================
   */
  function handlePlay() {
    if (
      !canControl ||
      !playerRef.current
    ) {
      return;
    }

    const time =
      playerRef.current.getCurrentTime();

    onPlay(time);
  }

  /*
   * =====================================================
   * HOST / MODERATOR PAUSE
   * =====================================================
   */
  function handlePause() {
    if (
      !canControl ||
      !playerRef.current
    ) {
      return;
    }

    const time =
      playerRef.current.getCurrentTime();

    onPause(time);
  }

  /*
   * =====================================================
   * HOST / MODERATOR SEEK
   * =====================================================
   */
  function handleSeek(seconds) {
    if (
      !canControl ||
      !playerRef.current
    ) {
      return;
    }

    const current =
      playerRef.current.getCurrentTime();

    const duration =
      playerRef.current.getDuration();

    let next = current + seconds;

    next = Math.max(0, next);

    if (duration > 0) {
      next = Math.min(
        duration,
        next,
      );
    }

    onSeek(next);
  }

  /*
   * =====================================================
   * FORMAT TIME
   * =====================================================
   */
  function formatTime(seconds) {
    seconds = Math.max(
      0,
      Math.floor(seconds || 0),
    );

    const minutes =
      Math.floor(seconds / 60);

    const secs = seconds % 60;

    return `${String(minutes).padStart(
      2,
      "0",
    )}:${String(secs).padStart(
      2,
      "0",
    )}`;
  }

  /*
   * =====================================================
   * UI
   * =====================================================
   */
  return (
    <div className="youtube-wrapper">

      {/* ===============================================
          VIDEO
          =============================================== */}

      <div
        className="youtube-screen"
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "16 / 9",
          background: "#000",
          overflow: "hidden",
        }}
      >

        {/* YouTube iframe */}
        <div
          ref={containerRef}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
          }}
        />

        {/* ===========================================
            PARTICIPANT AUTOPLAY FALLBACK
            =========================================== */}

        {!canControl &&
          needsInteraction && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                zIndex: 20,

                display: "flex",
                alignItems: "center",
                justifyContent: "center",

                background:
                  "rgba(0, 0, 0, 0.45)",
              }}
            >
              <button
                type="button"
                onClick={
                  handleParticipantStart
                }
                style={{
                  padding:
                    "14px 24px",

                  border: "none",

                  borderRadius:
                    "10px",

                  background:
                    "#2563eb",

                  color: "#fff",

                  fontSize: "16px",

                  fontWeight: "600",

                  cursor: "pointer",

                  boxShadow:
                    "0 4px 20px rgba(0,0,0,.4)",
                }}
              >
                ▶ Start synced playback
              </button>
            </div>
          )}

        {/* ===========================================
            BLOCK DIRECT YOUTUBE INTERACTION
            ===========================================

            This layer is ALWAYS present.

            Therefore:

            ❌ Clicking YouTube video
            ❌ YouTube Play
            ❌ YouTube Pause
            ❌ YouTube seek
            ❌ YouTube volume
            ❌ YouTube fullscreen

            cannot be used directly.
            =========================================== */}

        {!needsInteraction && (
          <div
            style={{
              position: "absolute",
              inset: 0,

              zIndex: 5,

              cursor: "default",
            }}
          />
        )}

        {/* ===========================================
            LOADING
            =========================================== */}

        {!ready && (
          <div
            style={{
              position: "absolute",
              inset: 0,

              zIndex: 30,

              display: "flex",
              alignItems: "center",
              justifyContent: "center",

              background: "#000",

              color: "#fff",
            }}
          >
            Loading video...
          </div>
        )}

      </div>

      {/* =============================================
          CUSTOM CONTROLS
          ============================================= */}

      <div
        className="custom-player-controls"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "10px",

          padding: "10px 12px",

          background: "#111827",
        }}
      >

        {canControl ? (
          <>
            {/* BACK 10 SECONDS */}

            <button
              type="button"
              onClick={() =>
                handleSeek(-10)
              }
              className="player-btn"
              title="10 seconds backward"
            >
              ↶ 10s
            </button>

            {/* PLAY / PAUSE */}

            {playState ===
            "playing" ? (
              <button
                type="button"
                onClick={
                  handlePause
                }
                className="player-btn play-btn"
              >
                ⏸ Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={handlePlay}
                className="player-btn play-btn"
              >
                ▶ Play
              </button>
            )}

            {/* FORWARD 10 SECONDS */}

            <button
              type="button"
              onClick={() =>
                handleSeek(10)
              }
              className="player-btn"
              title="10 seconds forward"
            >
              10s ↷
            </button>

            {/* TIME */}

            <span
              style={{
                marginLeft: "auto",

                color: "#aaa",

                fontSize: "14px",
              }}
            >
              {formatTime(localTime)}
            </span>
          </>
        ) : (
          <div
            style={{
              width: "100%",

              textAlign: "center",

              color: "#aaa",

              fontSize: "14px",

              padding: "5px",
            }}
          >
            {needsInteraction
              ? "Click Start to join playback"
              : "Host/Moderator controls playback"}
          </div>
        )}

      </div>
    </div>
  );
}