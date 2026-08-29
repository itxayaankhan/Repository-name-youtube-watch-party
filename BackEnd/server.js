import "dotenv/config";
import express from "express";
import cors from "cors";
import http from "http";
import crypto from "crypto";
import { MongoClient } from "mongodb";
import { Server } from "socket.io";

const PORT = Number(process.env.PORT || 5000);
const CLIENT_URL =
  process.env.CLIENT_URL || "http://localhost:5173";
const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error("❌ MONGODB_URI is missing in BackEnd/.env");
  process.exit(1);
}

const app = express();
const server = http.createServer(app);

app.use(
  cors({
    origin: CLIENT_URL,
    credentials: true,
  })
);

app.use(express.json());

const io = new Server(server, {
  cors: {
    origin: CLIENT_URL,
    methods: ["GET", "POST"],
    credentials: true,
  },
});

const mongo = new MongoClient(MONGODB_URI);

let roomsCollection = null;

// ======================================================
// HELPERS
// ======================================================

function generateRoomCode() {
  return crypto.randomBytes(4).toString("hex").toUpperCase();
}

function generateToken() {
  return crypto.randomBytes(24).toString("hex");
}

function generateUserId() {
  return crypto.randomUUID();
}

function cleanUsername(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 30);
}

function cleanRoomId(value) {
  return String(value || "")
    .trim()
    .toUpperCase();
}

function cleanVideoId(value) {
  const id = String(value || "").trim();

  if (/^[A-Za-z0-9_-]{11}$/.test(id)) {
    return id;
  }

  return "";
}

function canControl(role) {
  return role === "Host" || role === "Moderator";
}

function publicParticipants(room) {
  return (room.participants || []).map((person) => ({
    userId: person.userId,
    username: person.username,
    role: person.role,
    socketId: person.socketId,
  }));
}

async function getRoom(roomId) {
  if (!roomsCollection) {
    return null;
  }

  return roomsCollection.findOne({
    roomId: cleanRoomId(roomId),
  });
}

async function sendParticipants(roomId) {
  const room = await getRoom(roomId);

  if (!room) {
    return;
  }

  io.to(roomId).emit("participants_updated", {
    participants: publicParticipants(room),
  });
}

// ======================================================
// BASIC ROUTES
// ======================================================

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "WatchTogether backend is running",
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "WatchTogether backend is healthy",
  });
});

// ======================================================
// CREATE ROOM
// ======================================================

app.post("/api/rooms", async (req, res) => {
  try {
    const username = cleanUsername(req.body.username);

    if (!username) {
      return res.status(400).json({
        success: false,
        message: "Username is required",
      });
    }

    let roomId = "";

    for (let i = 0; i < 20; i++) {
      const candidate = generateRoomCode();

      const existingRoom = await roomsCollection.findOne(
        {
          roomId: candidate,
        },
        {
          projection: {
            _id: 1,
          },
        }
      );

      if (!existingRoom) {
        roomId = candidate;
        break;
      }
    }

    if (!roomId) {
      return res.status(500).json({
        success: false,
        message: "Could not generate a unique room code",
      });
    }

    const hostToken = generateToken();

    const room = {
      roomId,
      hostToken,

      // Default YouTube video
      videoId: "dQw4w9WgXcQ",

      // Everyone initially paused
      playState: "paused",

      // Current YouTube time
      currentTime: 0,

      participants: [],

      createdAt: new Date(),
      updatedAt: new Date(),
    };

    await roomsCollection.insertOne(room);

    console.log(
      `🏠 Room created: ${roomId} by ${username}`
    );

    return res.status(201).json({
      success: true,
      roomId,
      hostToken,
    });
  } catch (error) {
    console.error("❌ Create room error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to create room",
    });
  }
});

// ======================================================
// GET ROOM
// ======================================================

app.get("/api/rooms/:roomId", async (req, res) => {
  try {
    const roomId = cleanRoomId(req.params.roomId);

    const room = await getRoom(roomId);

    if (!room) {
      return res.status(404).json({
        success: false,
        message: "Room not found",
      });
    }

    return res.json({
      success: true,
      room: {
        roomId: room.roomId,
        videoId: room.videoId,
        playState: room.playState,
        currentTime: room.currentTime,
        participants: publicParticipants(room),
      },
    });
  } catch (error) {
    console.error("❌ Get room error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to load room",
    });
  }
});

// ======================================================
// SOCKET.IO
// ======================================================

io.on("connection", (socket) => {
  console.log(`🟢 Socket connected: ${socket.id}`);

  // ====================================================
  // JOIN ROOM
  // ====================================================

  socket.on(
    "join_room",
    async (
      {
        roomId,
        username,
        hostToken,
      } = {},
      callback = () => {}
    ) => {
      try {
        const id = cleanRoomId(roomId);
        const name = cleanUsername(username);

        if (!id || !name) {
          return callback({
            success: false,
            message: "Room code and username are required",
          });
        }

        const room = await getRoom(id);

        if (!room) {
          return callback({
            success: false,
            message: "Room not found",
          });
        }

        // Host if correct host token
        const role =
          hostToken && hostToken === room.hostToken
            ? "Host"
            : "Participant";

        const person = {
          userId: generateUserId(),
          username: name,
          role,
          socketId: socket.id,
          joinedAt: new Date(),
        };

        await roomsCollection.updateOne(
          {
            roomId: id,
          },
          {
            $push: {
              participants: person,
            },
            $set: {
              updatedAt: new Date(),
            },
          }
        );

        socket.join(id);

        socket.data.roomId = id;
        socket.data.userId = person.userId;
        socket.data.username = name;
        socket.data.role = role;

        const freshRoom = await getRoom(id);

        callback({
          success: true,

          userId: person.userId,

          roomId: id,

          username: name,

          role,

          state: {
            videoId: freshRoom.videoId,
            playState: freshRoom.playState,
            currentTime: freshRoom.currentTime,
          },

          participants: publicParticipants(freshRoom),
        });

        socket.to(id).emit("user_joined", {
          username: name,
          userId: person.userId,
          role,
          participants: publicParticipants(freshRoom),
        });

        await sendParticipants(id);

        console.log(
          `👤 ${name} joined room ${id} as ${role}`
        );
      } catch (error) {
        console.error("❌ join_room error:", error);

        callback({
          success: false,
          message: "Could not join room",
        });
      }
    }
  );

  // ====================================================
  // CONTROL CHECK
  // ====================================================

  async function checkController(callback) {
    if (!socket.data.roomId) {
      callback({
        success: false,
        message: "You are not in a room",
      });

      return null;
    }

    if (!canControl(socket.data.role)) {
      callback({
        success: false,
        message:
          "Only Host or Moderator can control playback",
      });

      return null;
    }

    const room = await getRoom(socket.data.roomId);

    if (!room) {
      callback({
        success: false,
        message: "Room not found",
      });

      return null;
    }

    return room;
  }

  // ====================================================
  // PLAY
  // ====================================================

  socket.on(
    "play",
    async (
      {
        time,
      } = {},
      callback = () => {}
    ) => {
      try {
        const room = await checkController(callback);

        if (!room) {
          return;
        }

        const currentTime = Math.max(
          0,
          Number(time) || 0
        );

        await roomsCollection.updateOne(
          {
            roomId: room.roomId,
          },
          {
            $set: {
              playState: "playing",
              currentTime,
              updatedAt: new Date(),
            },
          }
        );

        // IMPORTANT:
        // Send to EVERYONE in room
        io.to(room.roomId).emit("sync_state", {
          videoId: room.videoId,
          playState: "playing",
          currentTime,
          sourceUserId: socket.data.userId,
        });

        callback({
          success: true,
        });
      } catch (error) {
        console.error("❌ Play error:", error);

        callback({
          success: false,
          message: "Play failed",
        });
      }
    }
  );

  // ====================================================
  // PAUSE
  // ====================================================

  socket.on(
    "pause",
    async (
      {
        time,
      } = {},
      callback = () => {}
    ) => {
      try {
        const room = await checkController(callback);

        if (!room) {
          return;
        }

        const currentTime = Math.max(
          0,
          Number(time) || 0
        );

        await roomsCollection.updateOne(
          {
            roomId: room.roomId,
          },
          {
            $set: {
              playState: "paused",
              currentTime,
              updatedAt: new Date(),
            },
          }
        );

        // IMPORTANT:
        // Send pause to EVERYONE
        io.to(room.roomId).emit("sync_state", {
          videoId: room.videoId,
          playState: "paused",
          currentTime,
          sourceUserId: socket.data.userId,
        });

        callback({
          success: true,
        });
      } catch (error) {
        console.error("❌ Pause error:", error);

        callback({
          success: false,
          message: "Pause failed",
        });
      }
    }
  );

  // ====================================================
  // SEEK
  // ====================================================

  socket.on(
    "seek",
    async (
      {
        time,
      } = {},
      callback = () => {}
    ) => {
      try {
        const room = await checkController(callback);

        if (!room) {
          return;
        }

        const currentTime = Math.max(
          0,
          Number(time) || 0
        );

        await roomsCollection.updateOne(
          {
            roomId: room.roomId,
          },
          {
            $set: {
              currentTime,
              updatedAt: new Date(),
            },
          }
        );

        const freshRoom = await getRoom(
          room.roomId
        );

        io.to(room.roomId).emit("sync_state", {
          videoId: freshRoom.videoId,
          playState: freshRoom.playState,
          currentTime,
          sourceUserId: socket.data.userId,
        });

        callback({
          success: true,
        });
      } catch (error) {
        console.error("❌ Seek error:", error);

        callback({
          success: false,
          message: "Seek failed",
        });
      }
    }
  );

  // ====================================================
  // CHANGE VIDEO
  // ====================================================

  socket.on(
    "change_video",
    async (
      {
        videoId,
      } = {},
      callback = () => {}
    ) => {
      try {
        const room = await checkController(callback);

        if (!room) {
          return;
        }

        const newVideoId = cleanVideoId(videoId);

        if (!newVideoId) {
          return callback({
            success: false,
            message: "Invalid YouTube video ID",
          });
        }

        await roomsCollection.updateOne(
          {
            roomId: room.roomId,
          },
          {
            $set: {
              videoId: newVideoId,
              playState: "paused",
              currentTime: 0,
              updatedAt: new Date(),
            },
          }
        );

        io.to(room.roomId).emit("sync_state", {
          videoId: newVideoId,
          playState: "paused",
          currentTime: 0,
          sourceUserId: socket.data.userId,
        });

        callback({
          success: true,
        });
      } catch (error) {
        console.error(
          "❌ Change video error:",
          error
        );

        callback({
          success: false,
          message: "Change video failed",
        });
      }
    }
  );

  // ====================================================
  // CHAT
  // ====================================================

  socket.on(
    "chat_message",
    (
      {
        message,
      } = {},
      callback = () => {}
    ) => {
      const text = String(message || "")
        .trim()
        .slice(0, 300);

      if (!socket.data.roomId) {
        return callback({
          success: false,
          message: "You are not in a room",
        });
      }

      if (!text) {
        return callback({
          success: false,
          message: "Message cannot be empty",
        });
      }

      io.to(socket.data.roomId).emit(
        "chat_message",
        {
          userId: socket.data.userId,
          username: socket.data.username,
          role: socket.data.role,
          message: text,
          createdAt: new Date().toISOString(),
        }
      );

      callback({
        success: true,
      });
    }
  );

  // ====================================================
  // ASSIGN MODERATOR
  // ====================================================

  socket.on(
    "assign_role",
    async (
      {
        userId,
        role,
      } = {},
      callback = () => {}
    ) => {
      try {
        if (socket.data.role !== "Host") {
          return callback({
            success: false,
            message:
              "Only the Host can assign roles",
          });
        }

        if (
          !["Participant", "Moderator"].includes(role)
        ) {
          return callback({
            success: false,
            message: "Invalid role",
          });
        }

        const room = await getRoom(
          socket.data.roomId
        );

        if (!room) {
          return callback({
            success: false,
            message: "Room not found",
          });
        }

        const target = (
          room.participants || []
        ).find(
          (person) => person.userId === userId
        );

        if (!target) {
          return callback({
            success: false,
            message: "Participant not found",
          });
        }

        await roomsCollection.updateOne(
          {
            roomId: room.roomId,
            "participants.userId": userId,
          },
          {
            $set: {
              "participants.$.role": role,
              updatedAt: new Date(),
            },
          }
        );

        const freshRoom = await getRoom(
          room.roomId
        );

        const updatedPerson = (
          freshRoom.participants || []
        ).find(
          (person) => person.userId === userId
        );

        if (updatedPerson?.socketId) {
          const targetSocket =
            io.sockets.sockets.get(
              updatedPerson.socketId
            );

          if (targetSocket) {
            targetSocket.data.role = role;
          }
        }

        io.to(room.roomId).emit(
          "role_assigned",
          {
            userId,
            username: updatedPerson.username,
            role,
            participants:
              publicParticipants(freshRoom),
          }
        );

        await sendParticipants(
          room.roomId
        );

        callback({
          success: true,
        });
      } catch (error) {
        console.error(
          "❌ Assign role error:",
          error
        );

        callback({
          success: false,
          message: "Could not assign role",
        });
      }
    }
  );

  // ====================================================
  // REMOVE PARTICIPANT
  // ====================================================

  socket.on(
    "remove_participant",
    async (
      {
        userId,
      } = {},
      callback = () => {}
    ) => {
      try {
        if (socket.data.role !== "Host") {
          return callback({
            success: false,
            message:
              "Only the Host can remove participants",
          });
        }

        if (userId === socket.data.userId) {
          return callback({
            success: false,
            message:
              "Host cannot remove themselves",
          });
        }

        const room = await getRoom(
          socket.data.roomId
        );

        if (!room) {
          return callback({
            success: false,
            message: "Room not found",
          });
        }

        const target = (
          room.participants || []
        ).find(
          (person) => person.userId === userId
        );

        if (!target) {
          return callback({
            success: false,
            message: "Participant not found",
          });
        }

        await roomsCollection.updateOne(
          {
            roomId: room.roomId,
          },
          {
            $pull: {
              participants: {
                userId,
              },
            },
            $set: {
              updatedAt: new Date(),
            },
          }
        );

        const targetSocket =
          target.socketId
            ? io.sockets.sockets.get(
                target.socketId
              )
            : null;

        if (targetSocket) {
          targetSocket.emit("kicked", {
            message:
              "You were removed from the room by the Host.",
          });

          targetSocket.leave(room.roomId);

          targetSocket.data.roomId = null;

          targetSocket.data.userId = null;

          targetSocket.disconnect(true);
        }

        const freshRoom = await getRoom(
          room.roomId
        );

        io.to(room.roomId).emit(
          "participant_removed",
          {
            userId,
            participants:
              publicParticipants(freshRoom),
          }
        );

        callback({
          success: true,
        });
      } catch (error) {
        console.error(
          "❌ Remove participant error:",
          error
        );

        callback({
          success: false,
          message: "Could not remove participant",
        });
      }
    }
  );

  // ====================================================
  // LEAVE ROOM
  // ====================================================

  socket.on("leave_room", async () => {
    await cleanupSocket();
  });

  // ====================================================
  // DISCONNECT
  // ====================================================

  socket.on("disconnect", async () => {
    console.log(
      `🔴 Socket disconnected: ${socket.id}`
    );

    await cleanupSocket();
  });

  // ====================================================
  // CLEANUP
  // ====================================================

  async function cleanupSocket() {
    const roomId = socket.data.roomId;
    const userId = socket.data.userId;

    if (!roomId || !userId) {
      return;
    }

    try {
      const room = await getRoom(roomId);

      const leavingUser = room?.participants?.find(
        (person) => person.userId === userId
      );

      await roomsCollection.updateOne(
        {
          roomId,
        },
        {
          $pull: {
            participants: {
              userId,
            },
          },
          $set: {
            updatedAt: new Date(),
          },
        }
      );

      const freshRoom = await getRoom(roomId);

      if (freshRoom) {
        io.to(roomId).emit("user_left", {
          username:
            leavingUser?.username ||
            socket.data.username ||
            "User",

          userId,

          participants:
            publicParticipants(freshRoom),
        });

        await sendParticipants(roomId);
      }
    } catch (error) {
      console.error(
        "❌ Cleanup error:",
        error
      );
    }

    socket.data.roomId = null;
    socket.data.userId = null;
  }
});

// ======================================================
// START SERVER
// ======================================================

async function startServer() {
  try {
    console.log("🔄 Connecting to MongoDB...");

    await mongo.connect();

    const database = mongo.db(
      "youtube-watch-party"
    );

    roomsCollection =
      database.collection("rooms");

    // IMPORTANT:
    // Remove old broken index if necessary.
    try {
      await roomsCollection.dropIndex(
        "roomId_1"
      );

      console.log(
        "🗑️ Old roomId index removed"
      );
    } catch (error) {
      // Index may not exist. That's okay.
    }

    await roomsCollection.createIndex(
      {
        roomId: 1,
      },
      {
        unique: true,
      }
    );

    console.log(
      "✅ MongoDB connected"
    );

    console.log(
      "✅ Room index ready"
    );

    server.listen(
      PORT,
      () => {
        console.log(
          "========================================"
        );

        console.log(
          "🚀 WatchTogether Backend Started"
        );

        console.log(
          `🌐 API: http://localhost:${PORT}`
        );

        console.log(
          `🔌 Socket.IO: http://localhost:${PORT}/socket.io/`
        );

        console.log(
          `🌍 Client: ${CLIENT_URL}`
        );

        console.log(
          "========================================"
        );
      }
    );
  } catch (error) {
    console.error(
      "❌ Backend startup error:",
      error
    );

    process.exit(1);
  }
}

startServer();