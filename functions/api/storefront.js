import { PUBLIC_STATE_NAMES, dbFrom, ensureSchema, json, error, readState, ensureReviewsSeeded } from '../_lib.js';

export async function onRequestGet(context) {
  try {
    const db = dbFrom(context);
    await ensureSchema(db);
    const state = await readState(db, PUBLIC_STATE_NAMES);
    if (Array.isArray(state.data.products)) state.data.products = state.data.products.filter(p => !p.draft);
    await ensureReviewsSeeded(db, state.data);
    return json({ ok: true, ...state });
  } catch (cause) {
    return error('Storefront data is temporarily unavailable.', 503, cause.message);
  }
}
