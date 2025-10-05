// API utility for Excel backend integration
// Type definitions
export interface OrderProduct {
  id: string;
  name: string;
  qty: number;
  price: number;
  subtotal: number;
  size?: string;
}

export interface Order {
  id: string;
  customerId?: string;
  customerName: string;
  email: string;
  phone: string;
  phoneNumber?: string; // optional duplicate for backend compatibility
  products: OrderProduct[];
  total: number;
  paymentStatus: string;
  deliveryAddress: string;
  deliveryLocation?: string; // optional for enriched backend model
  date: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  deliveryAddress?: string; // alias to help backend mapping
  dateJoined: string;
}

export interface ProductUpdate {
  productId: string;
  newStock: number;
}

import API_BASE from '../utils/apiBase';

export async function placeOrder(
  order: Order,
  customer: Customer,
  productUpdates: ProductUpdate[]
): Promise<{ success: boolean }> {
  const { csrfFetch } = await import('../utils/api');
  const primary = API_BASE ? `${API_BASE}/api/orders` : '/api/orders';
  const fallback = API_BASE ? `${API_BASE}/api/order` : '/api/order';
  let resp: Response | null = null;
  try {
    resp = await csrfFetch(primary, { method: 'POST', body: JSON.stringify({
      customerId: order.customerId,
      customerName: order.customerName,
  items: order.products.map(p => ({ productId: p.id, qty: p.qty, price: p.price, size: p.size })),
      total: order.total,
      status: order.paymentStatus,
  // size not tracked in OrderProduct interface; can be extended later
      deliveryLocation: order.deliveryLocation || order.deliveryAddress,
      phoneNumber: order.phoneNumber || order.phone
    }) });
    if (!resp.ok) throw new Error('primary failed');
    return resp.json();
  } catch (e) {
    // fallback to legacy route using original shape
    resp = await csrfFetch(fallback, { method: 'POST', body: JSON.stringify({ order, customer, productUpdates }) });
    return resp.json();
  }
}
