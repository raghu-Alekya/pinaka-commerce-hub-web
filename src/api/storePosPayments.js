import { api } from './http';

const paymentReadCache = new Map();
 
const orderApiBase = (import.meta.env.VITE_ORDER_API_BASE_URL || '/connector/api/v1')
  .replace(/\/+$/, '');
 
export async function listStorePosPayments(storeId, { signal } = {}) {
  if (!storeId) return { payments: [] };
  const requestUrl = new URL(
    `${orderApiBase}/stores/${encodeURIComponent(storeId)}/pos/payment-records`,
    window.location.origin,
  ).toString();
  if (signal) {
    return api.get(requestUrl, { signal, cache: 'no-store', headers: { 'x-store-id': storeId }, skipAuthRefresh: true });
  }

  const cacheKey = requestUrl;
  const cached = paymentReadCache.get(cacheKey);
  if (cached) return cached;

  const promise = api.get(
    requestUrl,
    { cache: 'no-store', headers: { 'x-store-id': storeId }, skipAuthRefresh: true },
  );
  paymentReadCache.set(cacheKey, promise);
  promise.catch(() => {
    if (paymentReadCache.get(cacheKey) === promise) paymentReadCache.delete(cacheKey);
  });
  return promise;
}
 
