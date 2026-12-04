-- Run this SQL in your Supabase project's SQL Editor to enable Secret Chat storage.

CREATE TABLE IF NOT EXISTS secret_chat_access (
  username TEXT PRIMARY KEY,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS secret_chat_messages (
  id TEXT PRIMARY KEY,
  room_key TEXT NOT NULL,
  sender_username TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  receiver_username TEXT NOT NULL,
  receiver_name TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_secret_chat_messages_room_created
  ON secret_chat_messages (room_key, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_secret_chat_messages_receiver
  ON secret_chat_messages (receiver_username);

ALTER TABLE secret_chat_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE secret_chat_messages ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public.secret_chat_access TO service_role;
GRANT ALL ON TABLE public.secret_chat_messages TO service_role;
