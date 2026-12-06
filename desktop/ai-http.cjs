// Fixed-host HTTPS for AI providers. The renderer never chooses a host, path or header.
// Errors carry only a status and a provider error code, never request headers or bodies.
const https = require('node:https');
const { randomBytes } = require('node:crypto');

const HOSTS = new Set(['api.anthropic.com', 'api.openai.com', 'auth.openai.com']);

class ProviderHTTPError extends Error {
  constructor(status, body) {
    super(`provider-status-${status}`);
    this.status = status;
    const error = body && typeof body === 'object' ? (body.error && typeof body.error === 'object' ? body.error : body) : {};
    // Only short machine-readable fields survive; free text from the provider is not shown verbatim.
    this.code = typeof error.code === 'string' ? error.code.slice(0, 100) : typeof body?.error === 'string' ? body.error.slice(0, 100) : null;
    this.type = typeof error.type === 'string' ? error.type.slice(0, 100) : null;
    this.param = typeof error.param === 'string' ? error.param.slice(0, 100) : null;
    // For local diagnostics only (main-process log); never shown in the page verbatim.
    const description = typeof body?.error_description === 'string' ? body.error_description : typeof error.message === 'string' ? error.message : null;
    this.description = description ? description.replace(/[^\x20-\x7E]/g, ' ').slice(0, 300) : null;
  }
}

function parseJSON(buffer) {
  try { return JSON.parse(buffer.toString('utf8')); } catch { return null; }
}

// One SSE parser for streamed responses. Calls onEvent({ event, data }) for each complete event.
function sseParser(onEvent) {
  let pending = '';
  let event = null; let data = [];
  const flush = () => {
    if (data.length) onEvent({ event, data: data.join('\n') });
    event = null; data = [];
  };
  return {
    push(chunk) {
      pending += chunk;
      let index;
      while ((index = pending.search(/\r?\n/)) >= 0) {
        const line = pending.slice(0, index);
        pending = pending.slice(pending[index] === '\r' ? index + 2 : index + 1);
        if (line === '') flush();
        else if (line.startsWith(':')) continue;
        else if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
      }
    },
    end() { if (pending) { this.push('\n'); } flush(); },
  };
}

function multipart(fields) {
  const boundary = `----barbellistics${randomBytes(12).toString('hex')}`;
  const parts = [];
  for (const field of fields) {
    const head = field.filename
      ? `--${boundary}\r\nContent-Disposition: form-data; name="${field.name}"; filename="${field.filename}"\r\nContent-Type: ${field.type}\r\n\r\n`
      : `--${boundary}\r\nContent-Disposition: form-data; name="${field.name}"\r\n\r\n`;
    parts.push(Buffer.from(head), Buffer.isBuffer(field.value) ? field.value : Buffer.from(String(field.value)), Buffer.from('\r\n'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

/**
 * request({ host, path, method, headers, body, signal, timeout, maxBytes, stream })
 * Resolves { status, json } for JSON responses. With stream(event) set, a 200 response is
 * parsed as server-sent events and resolves { status, streamed: true }.
 * Rejects with ProviderHTTPError for non-200, or a plain Error with a `kind` of
 * 'timeout' | 'network' | 'too-large' | 'canceled' | 'unreadable'.
 */
function request({ host, path, method = 'GET', headers = {}, body = null, signal, timeout = 45000, maxBytes = 1024 * 1024, stream = null }) {
  if (!HOSTS.has(host) || typeof path !== 'string' || !path.startsWith('/')) throw new Error('Unsupported AI operation.');
  return new Promise((resolve, reject) => {
    const payload = body == null ? null : Buffer.isBuffer(body) ? body : Buffer.from(body);
    let timedOut = false; let settled = false;
    const fail = (kind) => { const error = new Error(kind); error.kind = kind; return error; };
    const done = (fn, value) => { if (!settled) { settled = true; fn(value); } };
    const outgoing = https.request({ hostname: host, port: 443, path, method, signal,
      headers: { ...headers, ...(payload ? { 'content-length': payload.length } : {}) } }, response => {
      const chunks = []; let size = 0;
      const streaming = stream && response.statusCode === 200;
      const parser = streaming ? sseParser(stream) : null;
      response.on('data', chunk => {
        size += chunk.length;
        if (size > maxBytes) { outgoing.destroy(fail('too-large')); return; }
        if (parser) {
          try { parser.push(chunk.toString('utf8')); }
          catch (error) { error.fromStream = true; outgoing.destroy(error); }
        } else chunks.push(chunk);
      });
      response.on('error', () => done(reject, fail('network')));
      response.on('end', () => {
        if (size > maxBytes) return done(reject, fail('too-large'));
        if (parser) {
          try { parser.end(); } catch (error) { error.fromStream = true; return done(reject, error); }
          return done(resolve, { status: 200, streamed: true });
        }
        const json = parseJSON(Buffer.concat(chunks));
        if (response.statusCode < 200 || response.statusCode >= 300) return done(reject, new ProviderHTTPError(response.statusCode, json));
        if (json === null && size) return done(reject, fail('unreadable'));
        done(resolve, { status: response.statusCode, json });
      });
    });
    const timer = setTimeout(() => { timedOut = true; outgoing.destroy(); }, timeout);
    outgoing.on('close', () => clearTimeout(timer));
    outgoing.on('error', error => {
      clearTimeout(timer);
      if (signal?.aborted) return done(reject, fail('canceled'));
      // Size limits and errors raised by the stream handler (provider failures) keep their meaning.
      if (error?.kind || error?.fromStream) return done(reject, error);
      done(reject, fail(timedOut ? 'timeout' : 'network'));
    });
    outgoing.end(payload);
  });
}

module.exports = { request, multipart, sseParser, ProviderHTTPError, HOSTS };
