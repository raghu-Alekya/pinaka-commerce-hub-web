import { api } from './http';

export async function listStorePosPayments(storeId, { signal, merchantId } = {}) {
  if (!storeId) return { payments: [] };
  const requestUrl = `/api/v1/stores/${encodeURIComponent(storeId)}/pos/payment-records`;
  const headers = { 'x-store-id': storeId, ...(merchantId ? { 'x-merchant-id': String(merchantId) } : {}) };
  const response = await api.get(requestUrl, { signal, cache: 'no-store', headers, skipAuthRefresh: true });
  const payload = response?.data && typeof response.data === 'object' ? response.data : response;
  if (response?.success === false || payload?.success === false) {
    throw new Error(payload?.message || response?.message || 'Could not load payment records.');
  }
  if (!Array.isArray(payload?.payments)) throw new Error('Unexpected payment records response.');
  return payload;
}
 
