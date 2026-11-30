# ADR 5: Server-Sent Events for live updates

**Status:** accepted

**Context.** Browsers need to learn about changes made by others. Updates only flow server → client.

**Decision.** `GET /orgs/:orgId/events/stream` streams `text/event-stream`. The worker publishes each
event to a Redis channel per organization; every API instance subscribes once and forwards to its
connected clients. Clients reconnect automatically and send `Last-Event-ID`; the API replays missed
events from the activity table. The browser then refetches the affected TanStack Query data.

**Consequences.**
- Plain HTTP: works through the BFF and nginx (buffering disabled), no extra protocol or library.
- Horizontal scaling works because of Redis pub/sub.
- One-directional only, which is all this feature needs. WebSockets would be the choice for collaborative typing or presence.
