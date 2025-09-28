import React, { useState, useEffect } from 'react';
import API_BASE from '../utils/apiBase';
import UserProfileForm from '../components/UserProfileForm';


const Dashboard = () => {
  const [user, setUser] = useState(() => {
    const u = localStorage.getItem('user');
    return u ? JSON.parse(u) : null;
  });

  const handleUpdate = (data) => {
    const updated = { ...user, ...data };
    setUser(updated);
    localStorage.setItem('user', JSON.stringify(updated));
  };

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <h2 className="text-2xl font-bold mb-4">Unauthorized</h2>
        <p className="text-stone-600">You must be logged in to view the dashboard.</p>
      </div>
    );
  }

  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [errorOrders, setErrorOrders] = useState(null);

  useEffect(() => {
    setLoadingOrders(true);
  fetch(`${API_BASE}/api/orders`)
      .then(res => res.json())
      .then(data => {
        setOrders(data.orders || []);
        setLoadingOrders(false);
      })
      .catch(err => {
        setErrorOrders('Failed to load orders');
        setLoadingOrders(false);
      });
  }, []);

  // Only show orders for this user and with paymentStatus 'Pending'
  const pendingOrders = orders.filter(
    o => o.Email === user.email && o['Payment Status'] === 'Pending'
  );

  return (
    <div className="max-w-2xl mx-auto py-12 px-4">
      <h1 className="text-3xl font-bold mb-8 text-emerald-600">User Dashboard</h1>
      <section className="mb-8 bg-white rounded shadow p-6">
        <h2 className="text-xl font-semibold mb-4">Profile Info</h2>
        <UserProfileForm user={user} onUpdate={handleUpdate} />
      </section>
      <section className="bg-white rounded shadow p-6">
        <h2 className="text-xl font-semibold mb-4">Orders</h2>
        {loadingOrders ? (
          <div className="text-stone-500">Loading orders...</div>
        ) : errorOrders ? (
          <div className="text-red-500">{errorOrders}</div>
        ) : pendingOrders.length === 0 ? (
          <div className="text-stone-500">No pending orders.</div>
        ) : (
          <table className="min-w-full text-sm border mt-2">
            <thead>
              <tr>
                <th className="border px-2 py-1">Order ID</th>
                <th className="border px-2 py-1">Product</th>
                <th className="border px-2 py-1">Quantity</th>
                <th className="border px-2 py-1">Price</th>
                <th className="border px-2 py-1">Status</th>
                <th className="border px-2 py-1">Date</th>
              </tr>
            </thead>
            <tbody>
              {pendingOrders.map(order => (
                <tr key={order['Order ID']}>
                  <td className="border px-2 py-1">{order['Order ID']}</td>
                  <td className="border px-2 py-1">{order['Product']}</td>
                  <td className="border px-2 py-1">{order['Quantity']}</td>
                  <td className="border px-2 py-1">{order['Price']}</td>
                  <td className="border px-2 py-1">{order['Payment Status']}</td>
                  <td className="border px-2 py-1">{order['Date'] ? new Date(order['Date']).toLocaleString() : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
};

export default Dashboard;
