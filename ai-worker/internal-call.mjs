// Which requests came from inside the Worker, not from a browser.
//
// The owner's dashboard answers many sections in one request: it asks the
// questions module for «আগেও এসেছে», the articles module for the editor's list,
// and the suggestions module for the footer's queue. Each of those routes has
// its own password check and its own limiter check, which is right for a route a
// browser can call — and wrong for a route the Worker calls itself. A single
// dashboard load was spending four tokens of the owner's ten-a-minute limit, so
// an evening of work ended in 429 and a page that said «৩০ সেকেন্ড পরে আবার
// চেষ্টা হচ্ছে», on screens where nothing was wrong.
//
// The marker is a module-level WeakSet keyed by the Request object itself. A
// request that arrived from the network is a different object, so no header, body
// field or query string can claim to be internal: the only way in is for our own
// code to have built the Request and marked it. The password is still checked by
// the inner route — this only says «do not charge the owner twice for one press».
const internal = new WeakSet();

/** Mark a Request the Worker built itself. Returns it, so it can be called inline. */
export function markInternal(request) {
  if (request && typeof request === 'object') internal.add(request);
  return request;
}

/** True only for a Request this Worker built and marked in this isolate. */
export function isInternal(request) {
  return Boolean(request && typeof request === 'object' && internal.has(request));
}

/**
 * The limiter check an owner route should make: skipped for an internal call,
 * unchanged for a browser's.
 *
 * `check` is the route's own function (each module compares the limiter in its
 * own way); passing it in keeps the behaviour of every route exactly as it was
 * for a real request.
 */
export async function limitUnlessInternal(request, check) {
  if (isInternal(request)) return true;
  return await check();
}
