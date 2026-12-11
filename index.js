const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return json({ ok: true, service: "LiveChat" });
    if (url.pathname === "/api/create" && request.method === "POST") {
      const code = Array.from({ length: 6 }, () => CHARS[Math.floor(Math.random() * CHARS.length)]).join("");
      return json({ code });
    }
    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("WebSocket required", { status: 426 });
      const room = (url.searchParams.get("room") || "").toUpperCase();
      const name = (url.searchParams.get("name") || "کاربر").trim().replace(/[<>]/g, "").slice(0, 24);
      if (!/^[A-Z0-9]{6}$/.test(room)) return new Response("کد اتاق معتبر نیست", { status: 400 });
      if (!name) return new Response("نام کاربری را وارد کنید", { status: 400 });
      // Pass room/name through the request URL. Durable Object fetch() receives
      // a single Request argument; extra positional arguments are not forwarded.
      return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
    }
    return env.ASSETS.fetch(request);
  }
};

export class ChatRoom {
  constructor(ctx) {
    this.ctx = ctx;
    this.clients = new Map();
    this.ready = ctx.storage.get("messages").then(value => { this.messages = value || []; });
  }
  send(socket, event, data) { try { socket.send(JSON.stringify({ event, data })); } catch {} }
  broadcast(event, data) { for (const socket of this.clients.keys()) this.send(socket, event, data); }
  members() { return [...this.clients.values()].map(user => ({ id: user.id, name: user.name })); }
  async fetch(request) {
    await this.ready;
    const url = new URL(request.url);
    const room = (url.searchParams.get("room") || "").toUpperCase();
    const name = (url.searchParams.get("name") || "کاربر").trim().replace(/[<>]/g, "").slice(0, 24);
    if (!/^[A-Z0-9]{6}$/.test(room) || !name) {
      return new Response("اطلاعات اتاق معتبر نیست", { status: 400 });
    }
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    server.accept();
    const user = { id: crypto.randomUUID(), name };
    this.clients.set(server, user);
    this.send(server, "joined", { id: user.id, room, messages: this.messages, members: this.members() });
    this.broadcast("presence", { members: this.members() });
    this.system(`${user.name} وارد اتاق شد`);
    server.addEventListener("message", event => this.onMessage(server, event.data));
    server.addEventListener("close", () => this.remove(server));
    server.addEventListener("error", () => this.remove(server));
    return new Response(null, { status: 101, webSocket: client });
  }
  async system(text) {
    const message = { id: crypto.randomUUID(), type: "system", text, time: Date.now() };
    this.messages.push(message);
    this.messages = this.messages.slice(-100);
    await this.ctx.storage.put("messages", this.messages);
    this.broadcast("message", message);
  }
  async onMessage(socket, raw) {
    const user = this.clients.get(socket);
    if (!user) return;
    let payload;
    try { payload = JSON.parse(raw); } catch { return; }
    if (payload.event === "chat") {
      const text = String(payload.data?.text || "").trim().slice(0, 1500);
      if (!text) return;
      const message = { id: crypto.randomUUID(), type: "chat", userId: user.id, name: user.name, text, time: Date.now() };
      this.messages.push(message);
      this.messages = this.messages.slice(-100);
      await this.ctx.storage.put("messages", this.messages);
      this.broadcast("message", message);
    } else if (payload.event === "typing") {
      this.broadcast("typing", { id: user.id, name: user.name, active: !!payload.data?.active });
    }
  }
  async remove(socket) {
    const user = this.clients.get(socket);
    if (!user) return;
    this.clients.delete(socket);
    this.broadcast("presence", { members: this.members() });
    await this.system(`${user.name} از اتاق خارج شد`);
  }
}
