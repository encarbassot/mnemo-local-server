import crypto from 'node:crypto';
import { TunnelAdapter } from './tunnelAdapter.js';

export class MockTunnelAdapter extends TunnelAdapter {
  constructor() {
    super();
    this._state = 'disconnected';
    this._handler = null;
    this._session = null;
  }

  async connect(config) {
    if (this._state === 'live') {
      return this._session;
    }

    this._state = 'connecting';
    await new Promise((resolve) => setTimeout(resolve, 700));

    this._session = {
      publicUrl: config.mockPublicUrl,
      token: crypto.randomBytes(18).toString('base64url'),
    };
    this._state = 'live';
    return this._session;
  }

  async disconnect() {
    this._state = 'disconnected';
    this._session = null;
  }

  onRequest(handler) {
    this._handler = handler;
  }

  status() {
    return this._state;
  }
}
