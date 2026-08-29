import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { io } from "socket.io-client";

const API_URL =
  import.meta.env.VITE_API_URL ||
  "http://localhost:5000";

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  API_URL;

const RoomContext =
  createContext(null);

export function RoomProvider({
  children,
}) {
  const [socket, setSocket] =
    useState(null);

  const [connected, setConnected] =
    useState(false);

  const [roomState, setRoomState] =
    useState({
      roomId: "",
      userId: "",
      username: "",
      role: "",
      videoId: "",
      playState: "paused",
      currentTime: 0,
      participants: [],
    });

  useEffect(() => {
    console.log(
      "🔧 Creating Socket.IO client:",
      SOCKET_URL
    );

    const newSocket = io(
      SOCKET_URL,
      {
        autoConnect: false,

        transports: [
          "websocket",
          "polling",
        ],

        reconnection: true,

        reconnectionAttempts: 5,

        reconnectionDelay: 1000,
      }
    );

    function handleConnect() {
      console.log(
        "🟢 Socket connected:",
        newSocket.id
      );

      setConnected(true);
    }

    function handleDisconnect(reason) {
      console.log(
        "🔴 Socket disconnected:",
        reason
      );

      setConnected(false);
    }

    function handleConnectError(error) {
      console.error(
        "❌ Socket connection error:",
        error.message
      );

      setConnected(false);
    }

    newSocket.on(
      "connect",
      handleConnect
    );

    newSocket.on(
      "disconnect",
      handleDisconnect
    );

    newSocket.on(
      "connect_error",
      handleConnectError
    );

    setSocket(newSocket);

    return () => {
      console.log(
        "🧹 Cleaning Socket.IO client"
      );

      newSocket.off(
        "connect",
        handleConnect
      );

      newSocket.off(
        "disconnect",
        handleDisconnect
      );

      newSocket.off(
        "connect_error",
        handleConnectError
      );

      newSocket.disconnect();
    };
  }, []);

  const value = useMemo(
    () => ({
      API_URL,
      SOCKET_URL,
      socket,
      connected,
      roomState,
      setRoomState,
    }),
    [
      socket,
      connected,
      roomState,
    ]
  );

  return (
    <RoomContext.Provider
      value={value}
    >
      {children}
    </RoomContext.Provider>
  );
}

export function useRoom() {
  const context =
    useContext(RoomContext);

  if (!context) {
    throw new Error(
      "useRoom must be used inside RoomProvider"
    );
  }

  return context;
}