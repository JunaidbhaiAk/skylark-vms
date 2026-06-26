interface WsClient {
  cameraIds: Set<string>;
  send: (data: string) => void;
}

const clients = new Map<string, WsClient>();

export const broadcaster = {
  register(id: string, client: WsClient) {
    clients.set(id, client);
  },

  unregister(id: string) {
    clients.delete(id);
  },

  update(id: string, cameraIds: Set<string>) {
    const client = clients.get(id);
    if (client) client.cameraIds = cameraIds;
  },

  broadcast(cameraId: string, message: object) {
    const payload = JSON.stringify(message);
    for (const client of clients.values()) {
      if (client.cameraIds.has(cameraId) || client.cameraIds.has("*")) {
        try {
          client.send(payload);
        } catch {}
      }
    }
  },

  broadcastAll(message: object) {
    const payload = JSON.stringify(message);
    for (const client of clients.values()) {
      try {
        client.send(payload);
      } catch {}
    }
  },

  size() {
    return clients.size;
  },
};
