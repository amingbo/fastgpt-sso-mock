import crypto from 'node:crypto';
import http from 'node:http';
import { URL } from 'node:url';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '');
const SSO_PROVIDER_NAME = process.env.SSO_PROVIDER_NAME || 'mock-sso';
const DEFAULT_SSO_USERNAME = process.env.DEFAULT_SSO_USERNAME || 'mock_sso_user';
const DEFAULT_SSO_MEMBER_NAME = process.env.DEFAULT_SSO_MEMBER_NAME || '';
const DEFAULT_SSO_AVATAR = process.env.DEFAULT_SSO_AVATAR || '';
const DEFAULT_SSO_CONTACT = process.env.DEFAULT_SSO_CONTACT || '';
const AUTO_CALLBACK = String(process.env.AUTO_CALLBACK || 'false').toLowerCase() === 'true';
const CODE_TTL_MS = Number(process.env.CODE_TTL_MS || 5 * 60 * 1000);

const codeStore = new Map();

function cleanupExpiredCodes() {
  const now = Date.now();
  for (const [code, entry] of codeStore.entries()) {
    if (entry.expiresAt <= now) {
      codeStore.delete(code);
    }
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidHttpUrl(raw) {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getRequestPublicBaseUrl(req) {
  if (PUBLIC_BASE_URL) return PUBLIC_BASE_URL;
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`)
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

function issueCode({ username, memberName, avatar, contact }) {
  cleanupExpiredCodes();
  const code = crypto.randomBytes(16).toString('hex');
  const trimmedUsername = String(username || DEFAULT_SSO_USERNAME).trim() || DEFAULT_SSO_USERNAME;
  const trimmedMemberName = String(memberName || DEFAULT_SSO_MEMBER_NAME || trimmedUsername).trim();
  codeStore.set(code, {
    username: trimmedUsername,
    memberName: trimmedMemberName,
    avatar: String(avatar ?? DEFAULT_SSO_AVATAR),
    contact: String(contact ?? DEFAULT_SSO_CONTACT),
    expiresAt: Date.now() + CODE_TTL_MS
  });
  return code;
}

function buildCallbackRedirect(redirectUri, code, state) {
  const target = new URL(redirectUri);
  target.searchParams.set('code', code);
  if (state) {
    target.searchParams.set('state', state);
  }
  return target.toString();
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function sendHtml(res, statusCode, html) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html)
  });
  res.end(html);
}

function renderLoginPage({ redirectUri, state, defaultUsername }) {
  let rootLoginHref = '';
  try {
    const parsed = new URL(redirectUri);
    rootLoginHref = `${parsed.origin}/login?rootLogin=1`;
  } catch {
    rootLoginHref = '';
  }

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Mock Enterprise SSO Login</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #f3f6fb;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #111827;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: #ffffff;
      border-radius: 12px;
      padding: 28px;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
      box-sizing: border-box;
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      background: #e0ecff;
      color: #1d4ed8;
      font-size: 12px;
      font-weight: 600;
      margin-bottom: 12px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 20px;
    }
    p {
      margin: 0 0 20px;
      font-size: 13px;
      color: #4b5563;
      line-height: 1.5;
      word-break: break-all;
    }
    label {
      display: block;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 6px;
    }
    input[type="text"] {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid #d1d5db;
      border-radius: 8px;
      font-size: 14px;
      box-sizing: border-box;
      margin-bottom: 14px;
    }
    button {
      width: 100%;
      padding: 11px 16px;
      border: none;
      border-radius: 8px;
      background: #2563eb;
      color: #ffffff;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    button:hover {
      background: #1d4ed8;
    }
    .footer {
      margin-top: 16px;
      font-size: 12px;
      text-align: center;
      color: #6b7280;
    }
    .footer a {
      color: #2563eb;
      text-decoration: none;
    }
  </style>
</head>
<body>
  <main class="card" data-testid="mock-sso-login-page">
    <span class="badge">Mock Enterprise SSO</span>
    <h1>模拟企业统一身份认证</h1>
    <p>回调目标：<code>${escapeHtml(redirectUri)}</code></p>
    <form method="POST" action="/mock-login/submit">
      <input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri)}" />
      <input type="hidden" name="state" value="${escapeHtml(state || '')}" />
      <label for="sso-username">SSO 登录用户名</label>
      <input id="sso-username" name="username" type="text" value="${escapeHtml(defaultUsername)}" required />
      <label for="sso-member-name">显示名称（可选）</label>
      <input id="sso-member-name" name="memberName" type="text" value="${escapeHtml(DEFAULT_SSO_MEMBER_NAME)}" placeholder="留空默认与用户名一致" />
      <button type="submit" id="mock-sso-submit">确认 SSO 登录</button>
    </form>
    ${rootLoginHref ? `<div class="footer">需要本地密码登录？<a href="${escapeHtml(rootLoginHref)}">前往 /login?rootLogin=1</a></div>` : ''}
  </main>
</body>
</html>`;
}

function readRequestBody(req, maxBytes = 16 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      console.log(`[${new Date().toISOString()}] ${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - startedAt}ms)`);
    });

    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (req.method === 'GET' && (pathname === '/' || pathname === '/health' || pathname === '/test')) {
      return sendJson(res, 200, {
        status: 'ok',
        service: 'fastgpt-sso-mock',
        provider: SSO_PROVIDER_NAME,
        autoCallback: AUTO_CALLBACK
      });
    }

    if (req.method === 'GET' && pathname === '/login/oauth/config') {
      return sendJson(res, 200, {
        success: true,
        provider: SSO_PROVIDER_NAME
      });
    }

    if (req.method === 'GET' && pathname === '/login/oauth/getAuthURL') {
      const redirectUri = url.searchParams.get('redirect_uri') || '';
      const state = url.searchParams.get('state') || '';
      if (!redirectUri || !isValidHttpUrl(redirectUri)) {
        return sendJson(res, 400, {
          success: false,
          message: 'valid redirect_uri is required'
        });
      }

      if (AUTO_CALLBACK) {
        const code = issueCode({ username: DEFAULT_SSO_USERNAME });
        return sendJson(res, 200, {
          success: true,
          message: '',
          authURL: buildCallbackRedirect(redirectUri, code, state)
        });
      }

      const publicBase = getRequestPublicBaseUrl(req);
      const loginUrl = new URL('/mock-login', publicBase);
      loginUrl.searchParams.set('redirect_uri', redirectUri);
      if (state) {
        loginUrl.searchParams.set('state', state);
      }

      return sendJson(res, 200, {
        success: true,
        message: '',
        authURL: loginUrl.toString()
      });
    }

    if (req.method === 'GET' && pathname === '/mock-login') {
      const redirectUri = url.searchParams.get('redirect_uri') || '';
      const state = url.searchParams.get('state') || '';
      if (!redirectUri || !isValidHttpUrl(redirectUri)) {
        return sendHtml(res, 400, '<h1>Bad Request</h1><p>Missing or invalid redirect_uri</p>');
      }
      const requestedUser = url.searchParams.get('username') || DEFAULT_SSO_USERNAME;
      return sendHtml(
        res,
        200,
        renderLoginPage({ redirectUri, state, defaultUsername: requestedUser })
      );
    }

    if (req.method === 'POST' && pathname === '/mock-login/submit') {
      try {
        const rawBody = await readRequestBody(req);
        const form = new URLSearchParams(rawBody);
        const redirectUri = form.get('redirect_uri') || '';
        const state = form.get('state') || '';
        const username = form.get('username') || DEFAULT_SSO_USERNAME;
        const memberName = form.get('memberName') || '';

        if (!redirectUri || !isValidHttpUrl(redirectUri)) {
          return sendHtml(res, 400, '<h1>Bad Request</h1><p>Missing or invalid redirect_uri</p>');
        }

        const code = issueCode({ username, memberName });
        const location = buildCallbackRedirect(redirectUri, code, state);
        res.writeHead(302, { Location: location });
        res.end();
        return;
      } catch (err) {
        return sendJson(res, 400, { success: false, message: String(err?.message || err) });
      }
    }

    if (req.method === 'GET' && pathname === '/login/oauth/getUserInfo') {
      cleanupExpiredCodes();
      const code = url.searchParams.get('code') || '';
      if (!code) {
        return sendJson(res, 200, {
          success: false,
          message: 'code is required'
        });
      }
      const entry = codeStore.get(code);
      if (!entry) {
        return sendJson(res, 200, {
          success: false,
          message: 'Invalid or expired code'
        });
      }
      codeStore.delete(code);
      return sendJson(res, 200, {
        success: true,
        message: '',
        username: entry.username,
        memberName: entry.memberName,
        avatar: entry.avatar,
        contact: entry.contact
      });
    }

    return sendJson(res, 404, {
      success: false,
      message: `Not found: ${pathname}`
    });
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(
      `fastgpt-sso-mock listening on http://${HOST}:${PORT} (provider=${SSO_PROVIDER_NAME}, autoCallback=${AUTO_CALLBACK}, defaultUser=${DEFAULT_SSO_USERNAME})`
    );
  });
}
