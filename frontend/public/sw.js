// Wraps Angular's service worker. When the home server is down, the tunnel answers the update
// check with its own error (404, 502, 530, ...). Angular would then stop opening the saved app,
// so such an answer is reported as 504, which Angular treats as "offline".
const originalFetch = self.fetch.bind(self);
self.fetch = async (input, init) => {
  const response = await originalFetch(input, init);
  const { pathname } = new URL(input instanceof Request ? input.url : input, self.location.href);
  const failedUpdateCheck = pathname.endsWith('/ngsw.json') && !response.ok;
  return failedUpdateCheck ? new Response(null, { status: 504 }) : response;
};
importScripts('./ngsw-worker.js');
