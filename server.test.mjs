import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from './server.mjs';

test('FastGPT Pro SSO protocol flow works end-to-end', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. config probe
    const cfgRes = await fetch(`${baseUrl}/login/oauth/config`);
    assert.equal(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.equal(cfg.success, true);
    assert.equal(cfg.provider, 'mock-sso');

    // 2. getAuthURL returns mock login page URL
    const redirectUri = 'https://fastgpt-qa2.sealoshzh.site/login/provider';
    const authRes = await fetch(
      `${baseUrl}/login/oauth/getAuthURL?redirect_uri=${encodeURIComponent(redirectUri)}`
    );
    assert.equal(authRes.status, 200);
    const auth = await authRes.json();
    assert.equal(auth.success, true);
    assert.ok(auth.authURL.startsWith(`${baseUrl}/mock-login?`));

    // 3. mock login page renders HTML
    const pageRes = await fetch(auth.authURL);
    assert.equal(pageRes.status, 200);
    const html = await pageRes.text();
    assert.ok(html.includes('Mock Enterprise SSO'));
    assert.ok(html.includes('/login?rootLogin=1'));

    // 4. submit form issues one-time code and redirects back
    const submitRes = await fetch(`${baseUrl}/mock-login/submit`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        redirect_uri: redirectUri,
        username: 'qa2_cust_sim_190523',
        memberName: 'QA2 Customer Sim'
      })
    });
    assert.equal(submitRes.status, 302);
    const location = submitRes.headers.get('location');
    assert.ok(location?.startsWith(`${redirectUri}?code=`));
    const code = new URL(location).searchParams.get('code');
    assert.ok(code);

    // 5. getUserInfo consumes code and returns user profile
    const userRes = await fetch(
      `${baseUrl}/login/oauth/getUserInfo?code=${encodeURIComponent(code)}`
    );
    const user = await userRes.json();
    assert.equal(user.success, true);
    assert.equal(user.username, 'qa2_cust_sim_190523');
    assert.equal(user.memberName, 'QA2 Customer Sim');

    // 6. second use of same code fails
    const replayRes = await fetch(
      `${baseUrl}/login/oauth/getUserInfo?code=${encodeURIComponent(code)}`
    );
    const replay = await replayRes.json();
    assert.equal(replay.success, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
