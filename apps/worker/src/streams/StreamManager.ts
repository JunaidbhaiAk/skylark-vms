import { StreamSession } from "./StreamSession.js";
import { StreamState } from "@skylark/shared-types";

class StreamManager {
  private sessions = new Map<string, StreamSession>();

  async start(cameraId: string, rtspUrl: string): Promise<StreamState> {
    let session = this.sessions.get(cameraId);
    if (!session) {
      session = new StreamSession(cameraId);
      this.sessions.set(cameraId, session);
    }
    await session.start(rtspUrl);
    return session.state;
  }

  stop(cameraId: string): StreamState {
    const session = this.sessions.get(cameraId);
    if (!session) return "idle";
    session.stop();
    const state = session.state;
    this.sessions.delete(cameraId);
    return state;
  }

  getState(cameraId: string): StreamState {
    return this.sessions.get(cameraId)?.state ?? "idle";
  }

  getStats(cameraId: string) {
    const session = this.sessions.get(cameraId);
    if (!session) return null;
    return { ...session.stats, state: session.state, cameraId };
  }

  listAll() {
    return Array.from(this.sessions.entries()).map(([id, s]) => ({
      cameraId: id,
      state: s.state,
      ...s.stats,
    }));
  }
}

export const streamManager = new StreamManager();
