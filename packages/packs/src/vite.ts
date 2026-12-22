// Serves web handlers, (Request) => Response, from the website's own dev and preview servers, so there is no second process.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createPacksService } from './service.js';

export type WebHandler = (request: Request) => Promise<Response | null>;
export function serve(name: string, path: string, handle: WebHandler) {
  const middleware = (request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void) => {
    if (!request.url?.startsWith(path)) { next(); return; }
    void (async () => {
      const gone = new AbortController(); response.on('close', () => gone.abort());
      const headers = new Headers(); for (const [key, value] of Object.entries(request.headers)) if (value !== undefined && !key.startsWith(':')) headers.set(key, String(value));
      const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : Readable.toWeb(request) as ReadableStream;
      const answer = await handle(new Request(new URL(request.url!, `http://${request.headers.host ?? 'local'}`), { method: request.method, headers, body, signal: gone.signal, duplex: 'half' } as RequestInit));
      if (!answer) { next(); return; }
      response.statusCode = answer.status;
      answer.headers.forEach((value, key) => response.setHeader(key, value));
      if (!answer.body) { response.end(); return; }
      // Streamed rather than collected: an agent's answer can arrive as events.
      await pipeline(Readable.fromWeb(answer.body as Parameters<typeof Readable.fromWeb>[0]), response).catch(() => response.destroy());
    })().catch(next);
  };
  type Server = { middlewares: { use: (handler: typeof middleware) => unknown } };
  return { name, configureServer(server: Server) { server.middlewares.use(middleware); }, configurePreviewServer(server: Server) { server.middlewares.use(middleware); } };
}
export const packsApi = (service: WebHandler = createPacksService()) => serve('error402-packs-api', '/api/packs/', service);
