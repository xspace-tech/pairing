// Live pairing status: records the real connection states of each pairing
// attempt so the pages can show a truthful connection log. Entries live
// in memory only and expire after 10 minutes. The token is a random
// 16-character id handed to the browser; it is not a secret, but it is
// unguessable, so one visitor cannot read another visitor's status.
const store = new Map();
const TTL_MS = 10 * 60 * 1000;

function prune() {
    const cutoff = Date.now() - TTL_MS;
    for (const [key, value] of store) {
        if (value.createdAt < cutoff) store.delete(key);
    }
}

function ensure(token) {
    prune();
    if (!store.has(token)) {
        store.set(token, { events: [], qrImage: null, createdAt: Date.now() });
    }
    return store.get(token);
}

function log(token, state, detail) {
    const record = ensure(token);
    record.events.push({ state, detail: detail || '', at: new Date().toISOString() });
}

function setQr(token, dataUrl) {
    ensure(token).qrImage = dataUrl;
}

function get(token) {
    prune();
    return store.get(token) || null;
}

module.exports = { log, setQr, get };
