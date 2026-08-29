import { useEffect, useRef } from "react";
import { useRoom } from "../context/RoomContext";

export default function useSocket(
  roomId,
  handlers = {}
) {
  const { socket } = useRoom();

  const handlersRef = useRef(
    handlers
  );

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (!socket || !roomId) {
      return;
    }

    const events = [
      "sync_state",
      "participants_updated",
      "user_joined",
      "user_left",
      "role_assigned",
      "participant_removed",
      "chat_message",
      "kicked",
    ];

    const listeners = {};

    events.forEach((event) => {
      listeners[event] = (payload) => {
        const handler =
          handlersRef.current[event];

        if (typeof handler === "function") {
          handler(payload);
        }
      };

      socket.on(
        event,
        listeners[event]
      );
    });

    return () => {
      events.forEach((event) => {
        socket.off(
          event,
          listeners[event]
        );
      });
    };
  }, [socket, roomId]);

  return socket;
}   