// src/nakamaClient.ts
import AsyncStorage from "@react-native-async-storage/async-storage";
import uuid  from "react-native-uuid";
import { TextEncoder, TextDecoder } from "fast-text-encoding";

import { Client, Socket, Session, RpcResponse, MatchPresenceEvent } from "@heroiclabs/nakama-js";


type MatchState = {
  board: string[][]; // 3x3 strings: "X","O",""
  turn: "X" | "O";
  finished?: boolean;
  winner?: "X" | "O" | "Draw";
};


type OnStateFn = (state: MatchState) => void;
type OnPresenceFn = (presence: any) => void;

const SERVER_KEY = "defaultkey";
const HOST = "127.0.0.1";
const PORT = "7350";
const USE_SSL = false; // set true if using wss

const CLIENT = new Client(SERVER_KEY, HOST, PORT, USE_SSL);

let socket: Socket | null = null;
let session: Session | null = null;

export async function ensureAuth(): Promise<Session> {
  if (session) return session;
  // get stored device id or generate
  let deviceId = await AsyncStorage.getItem("device_id");
  if (!deviceId) {
    deviceId = uuid.v4() as string;
    await AsyncStorage.setItem("device_id", deviceId);
  }
  // authenticate device (create user if not exists)
  session = await CLIENT.authenticateDevice(deviceId, true);
  // store token if you want (session.token)
  return session;
}

/**
 * Create socket and connect (must call after ensureAuth)
 */
export async function connectSocket(onClose?: () => void) {
  if (!session) throw new Error("Call ensureAuth first");
  if (socket) {
    try {
      await socket.disconnect(true);
    } catch {}
    socket = null;
  }
  socket = CLIENT.createSocket(false); // false = don't auto-reconnect
  socket.onerror = (err) => console.warn("Socket error", err);
  socket.ondisconnect = () => {
    console.log("Socket closed");
    if (onClose) onClose();
  };
  await socket.connect(session, true);
  return socket;
}

/**
 * findMatch:
 * This calls an RPC "find_match" on the server which should return a matchId to join.
 * If you prefer client-side matchmaker you can use socket.addMatchmaker.
 */
export async function findMatch(): Promise<string> {
  if (!session) throw new Error("Not authenticated");
  // RPC expects a JSON string body, adjust server RPC accordingly.
  // The server RPC from the Nakama template returns a match_id if found/created.
  const rpcResp = await CLIENT.rpc(session, "find_match", {});
  // rpcResp.payload is string; parse
  const payload = rpcResp.payload ? JSON.parse(JSON.stringify(rpcResp.payload)) : null;
  if (!payload || !payload.match_id) throw new Error("No match returned");
  return payload.match_id as string;
}

/**
 * Join an existing match by id and register callbacks to receive authoritative state updates.
 * onState receives the whole MatchState object whenever the match server broadcasts state.
 */
export async function joinMatch(
  matchId: string,
  onState: OnStateFn,
  onPresence?: OnPresenceFn
) {
  if (!socket) throw new Error("Socket not connected");
  // Register to receive match data
  socket.onmatchdata = (message) => {
    // message.data is ArrayBuffer or Uint8Array / or string; handle both
    let text = "";
    try {
      if (message.data instanceof ArrayBuffer) {
        text = new TextDecoder().decode(new Uint8Array(message.data));
      } else if (message.data instanceof Uint8Array) {
        text = new TextDecoder().decode(message.data);
      } else {
        text = message.data as unknown as string;
      }
      const parsed = JSON.parse(text);
      // server should send authoritative full state object { board, turn, finished, winner }
      onState(parsed as MatchState);
    } catch (err) {
      console.warn("Failed to decode match data:", err, message);
    }
  };

  socket.onmatchpresence = (matchPresence: MatchPresenceEvent) => {
    // optional: handle presence changes
    if (onPresence) onPresence(matchPresence);
  };

  const joinResp = await socket.joinMatch(matchId);
  // joinResp contains match_id, presences, tick_rate etc.
  console.log("Joined match:", joinResp.match_id);
  return joinResp;
}

/**
 * Send a move to the match (client sends an opcode and a payload).
 * The server's match handler will validate the move and then broadcast the updated authoritative state.
 */
export async function sendMove(matchId: string, r: number, c: number) {
  if (!socket) throw new Error("Socket not connected");
  const payload = JSON.stringify({ r, c });
  // use op code 1 for "move"
  await socket.sendMatchState(matchId, 1, new TextEncoder().encode(payload));
}

/**
 * Disconnect socket
 */
export async function disconnectSocket() {
  if (socket) {
    try {
      await socket.disconnect(true);
    } catch {}
    socket = null;
  }
}
