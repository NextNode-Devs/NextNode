"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  FRAME,
  parsePresence,
  parseTyping,
  presenceQueryFrame,
  typingFrame,
  type Conversation,
} from "@/entities/conversation";
import { useRealtime } from "@/shared/api/realtime";

import { PRESENCE_EVERY_MS, throttle, TYPING_SHOWN_MS, typingText } from "./presence";

/**
 * Who else is here: the other people's online state (asked on open, every
 * 30 s and after a reconnect) and who is typing (shown for 5 s after their
 * last keystroke). `onType` tells the others, at most every 3 s.
 */
export function useChatPresence(conversation: Conversation | null, myAccountId: number) {
  const { connection, state: socket } = useRealtime();
  const id = conversation?.id ?? null;
  const [online, setOnline] = useState<number[] | null>(null);
  const [typing, setTyping] = useState<Record<number, number>>({});
  const [gate] = useState(() => throttle(Date.now));
  const live = socket.status === "connected";

  useEffect(() => {
    if (!connection || !id || !live) return;
    const ask = () => connection.send(presenceQueryFrame(id));
    ask();
    const timer = setInterval(ask, PRESENCE_EVERY_MS);
    const offs = [
      connection.on(FRAME.presence, (frame) => {
        const parsed = parsePresence(frame);
        if (parsed?.conversationId === id) setOnline(parsed.online);
      }),
      connection.on(FRAME.typing, (frame) => {
        const parsed = parseTyping(frame);
        if (parsed?.conversationId !== id || parsed.accountId === myAccountId) return;
        setTyping((now) => ({ ...now, [parsed.accountId]: Date.now() + TYPING_SHOWN_MS }));
        setOnline((now) => (now && !now.includes(parsed.accountId) ? [...now, parsed.accountId] : now));
      }),
      // A new message from someone ends their "typing".
      connection.on(FRAME.newMessage, (frame) => {
        const author = (frame.message as { author_id?: unknown } | undefined)?.author_id;
        if (frame.conversation_id === id && typeof author === "number") {
          setTyping((now) => Object.fromEntries(Object.entries(now).filter(([who]) => Number(who) !== author)));
        }
      }),
    ];
    return () => {
      clearInterval(timer);
      offs.forEach((off) => off());
    };
  }, [connection, id, live, myAccountId]);

  // Drop typists whose time ran out.
  const typists = Object.keys(typing).length;
  useEffect(() => {
    if (typists === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setTyping((current) => Object.fromEntries(Object.entries(current).filter(([, until]) => until > now)));
    }, 1000);
    return () => clearInterval(timer);
  }, [typists]);

  const onType = useCallback(() => {
    if (connection && id && live && gate()) connection.send(typingFrame(id));
  }, [connection, id, live, gate]);

  const typingLine = useMemo(() => {
    if (!conversation) return null;
    const names = Object.keys(typing).map(
      (accountId) =>
        conversation.participants.find((p) => p.account_id === Number(accountId))?.display_name ?? "Someone",
    );
    return typingText(names);
  }, [conversation, typing]);

  return { online: live ? online : null, typingLine, onType };
}
