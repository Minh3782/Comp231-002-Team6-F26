import { vi } from 'vitest';

/**
 * Shared mocks for page tests. The API module is replaced so no server is needed:
 * set answers per "METHOD /url" with mockApi({ 'GET /posts': [...] }).
 * A value that is a function is called with (body or config); throw from it to simulate a failed request.
 */
export const api = {
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  interceptors: { response: { use: vi.fn(), eject: vi.fn() } },
};

export const auth = { user: { id: 'u1', name: 'Emma User', email: 'user@demo.com', role: 'user' } };

export function mockApi(routes) {
  for (const method of ['get', 'post', 'put', 'delete']) {
    api[method].mockImplementation(async (url, arg) => {
      const key = `${method.toUpperCase()} ${url}`;
      if (!(key in routes)) throw Object.assign(new Error(`No mock for ${key}`), { response: { status: 404, data: {} } });
      const value = routes[key];
      const data = typeof value === 'function' ? await value(arg) : value;
      return { status: method === 'post' ? 201 : 200, data };
    });
  }
}

// What axios throws when the browser is offline: a request was sent but no response came back
export const networkError = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', request: {} });
export const httpError = (status, message) =>
  Object.assign(new Error(message), { response: { status, data: { message } } });
