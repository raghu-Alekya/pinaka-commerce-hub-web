import Products from "./Products";
import { isUuid } from "../api/storeDetails";
import "../styles/menu-management.css";

export default function MenuManagement({
  merchantId,
  storeId,
  store,
}) {
  const resolvedStoreId = [
    store?.uuid,
    store?.id,
    storeId,
  ].find(isUuid);

  const resolvedMerchantId =
    merchantId ||
    store?.merchantId ||
    store?.merchant_id ||
    store?.merchant?.id;

  if (!resolvedStoreId) {
    return (
      <div className="alert alert-danger">
        Valid store UUID is unavailable.
      </div>
    );
  }

  return (
    <div className="store-menu-management-page">
      <Products
        key={resolvedStoreId}
        merchantId={resolvedMerchantId}
        storeId={resolvedStoreId}
        store={store}
        menuManagement={true}
        menuManagementView="items"
        embedded={true}
      />
    </div>
  );
}