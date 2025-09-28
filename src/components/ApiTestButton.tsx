import React from 'react';
import { placeOrder, Order, Customer, ProductUpdate } from '../api/excelApi';

export default function ApiTestButton() {
  const [msg, setMsg] = React.useState<string | null>(null);
  const handleTest = async () => {
  const order: any = {
      id: 'test',
      customerName: 'Test',
      email: 'test@test.com',
      phone: '123',
      product: 'Test',
      size: 'M',
      quantity: 1,
      price: 100,
      paymentStatus: 'Pending',
      deliveryAddress: 'Test',
      date: new Date().toISOString(),
    };
    const customer: Customer = {
      id: 'test',
      name: 'Test',
      email: 'test@test.com',
      phone: '123',
      address: 'Test',
      dateJoined: new Date().toISOString(),
    };
    const productUpdates: ProductUpdate[] = [];
    try {
      const result = await placeOrder(order, customer, productUpdates);
      setMsg(result.success ? 'API is working!' : 'API call failed.');
    } catch (e) {
      setMsg('API call failed: ' + String(e));
    }
    setTimeout(() => setMsg(null), 3000);
  };
  return (
    <button className="btn btn-primary m-4" onClick={handleTest}>
      Test Excel API
      {msg && <div className="mt-2 text-sm text-gray-700">{msg}</div>}
    </button>
  );
}
