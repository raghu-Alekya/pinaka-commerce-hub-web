import Products from "./Products";
import "../styles/menu-management.css";

export default function MenuManagement({ merchantId, storeId, store }) {
  return (
    <div className="store-menu-management-page">
      <Products
        merchantId={merchantId}
        storeId={storeId}
        store={store}
        menuManagement
        menuManagementView="items"
        embedded
      />
    </div>
  );
}
