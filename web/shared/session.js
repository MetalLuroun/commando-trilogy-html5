// Synchronous game-side exchange. The WebSocket and optional relay run
// independently. Simulation never waits for a peer or a network callback.
export class Session {
  constructor(role, transport, callbacks) {
    this.role = role
    this.transport = transport
    this.callbacks = callbacks
    this.sent = 0
    this.received = 0
  }
  on(name, receiver, handler) {
    if (typeof handler !== 'function') return false
    this.callbacks[name] = handler.bind(receiver)
    return true
  }
  c2config() { return this.transport.c2config?.() }
  c2frame(state, scene, shift) {
    this.sent++
    return shift === undefined ? this.transport.c2frame?.(state, scene) :
      this.transport.c2frame?.(state, scene, shift)
  }
  c2view(previous, misses, ...actor) {
    const frame = this.transport.c2view?.(previous, misses, ...actor)
    if (actor.length) this.sent++
    else if (frame) this.received++
    return frame
  }
}
