export type WsEventHandler = (event: Record<string, unknown>) => void;

export class RealtimeClient {
  private ws: WebSocket | null = null;
  private token: string | null = null;
  private listeners = new Set<WsEventHandler>();
  private reconnectTimer: number | null = null;
  private closedManually = false;

  connect(token: string) {
    this.token = token;
    this.closedManually = false;
    this.openSocket();
  }

  private openSocket() {
    if (!this.token) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(this.token)}`;
    const socket = new WebSocket(url);
    this.ws = socket;

    socket.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data);
        for (const fn of this.listeners) {
          fn(parsed);
        }
      } catch {
        // ignore malformed frame
      }
    };

    socket.onclose = () => {
      this.ws = null;
      if (!this.closedManually && this.token) {
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 2500);
      }
    };
  }

  subscribe(handler: WsEventHandler): () => void {
    this.listeners.add(handler);
    return () => {
      this.listeners.delete(handler);
    };
  }

  disconnect() {
    this.closedManually = true;
    this.token = null;
    if (this.reconnectTimer) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}

export const realtimeClient = new RealtimeClient();
