import React from 'react';
import { placeOrder } from '../api/excelApi';

// Demo data for placing an order
const demoOrder = {
  id: 'ORD001',
  customerName: 'John Doe',
  email: 'john@example.com',
  phone: '9800000000',
  product: 'Red Arcteryx Jackets',
  size: 'M',
  quantity: 1,
  price: 1800,
  paymentStatus: 'Paid',
  deliveryAddress: 'Kathmandu, Nepal',
  date: new Date().toISOString(),
};

const demoCustomer = {
  id: 'CUST001',
  name: 'John Doe',
  email: 'john@example.com',
  phone: '9800000000',
  address: 'Kathmandu, Nepal',
  dateJoined: new Date().toISOString(),
};

const demoProductUpdates = [
  { productId: '1', newStock: 9 }, // Example: reduce stock by 1
];

export default function OrderDemo() {
  const [msg, setMsg] = React.useState<string | null>(null);
  const handleOrder = async () => {
    const result = await placeOrder(demoOrder as any, demoCustomer as any, demoProductUpdates as any);
    setMsg(result.success ? 'Order saved to Excel!' : 'Failed to save order.');
    setTimeout(() => setMsg(null), 3000);
  };

  return (
    <div className="p-6">
      <button className="btn btn-primary" onClick={handleOrder}>
        Place Demo Order (Excel)
      </button>
      {msg && <div className="mt-2 text-sm text-gray-700">{msg}</div>}
    </div>
  );
}
