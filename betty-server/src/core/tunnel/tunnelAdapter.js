/**
 * @typedef {'disconnected' | 'connecting' | 'live'} TunnelState
 */

/**
 * @typedef {object} TunnelSession
 * @property {string} publicUrl
 * @property {string} token
 */

/**
 * Contract for pluggable tunnel adapters.
 */
export class TunnelAdapter {
  async connect(_config) {
    throw new Error('connect() must be implemented');
  }

  async disconnect() {
    throw new Error('disconnect() must be implemented');
  }

  onRequest(_handler) {
    throw new Error('onRequest() must be implemented');
  }

  status() {
    throw new Error('status() must be implemented');
  }
}
