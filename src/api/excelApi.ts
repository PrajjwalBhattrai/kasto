// API utility for Excel backend integration
// Type definitions
export interface OrderProduct {
  id: string;
  name: string;
  qty: number;
  price: number;
  subtotal: number;
}

export interface Order {
  id: string;
  customerId?: string;
  customerName: string;
  email: string;
  phone: string;
  products: OrderProduct[];
  total: number;
  paymentStatus: string;
  deliveryAddress: string;
  date: string;
}

export interface Customer {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  dateJoined: string;
}

export interface ProductUpdate {
  productId: string;
  newStock: number;
}

export async function placeOrder(
  order: Order,
  customer: Customer,
  productUpdates: ProductUpdate[]
): Promise<{ success: boolean }> {
  const API_BASE = (import.meta as any).env?.VITE_API_BASE || (window.location.hostname === 'localhost' ? 'http://localhost:3001' : '');
  const url = API_BASE ? `${API_BASE}/api/order` : '/api/order';
  // Use csrfFetch to include CSRF token and cookies for mutating request
  const { csrfFetch } = await import('../utils/api');
  const response = await csrfFetch(url, {
    method: 'POST',
    body: JSON.stringify({ order, customer, productUpdates }),
  });
  return response.json();
}
