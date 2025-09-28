import React, { useState } from 'react';
import UserProfileForm from '../components/UserProfileForm';

const Dashboard: React.FC = () => {
  const [user, setUser] = useState(() => {
    const u = localStorage.getItem('user');
    return u ? JSON.parse(u) : null;
  });

  const handleUpdate = (data: { name: string; phone: string; address: string }) => {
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

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh]">
      <h2 className="text-3xl font-bold mb-4">Welcome, {user.name}!</h2>
      <p className="text-stone-600 mb-6">Edit your profile details below.</p>
      <UserProfileForm user={user} onUpdate={handleUpdate} />
      <div className="bg-white rounded shadow p-6 w-full max-w-md mt-8">
        <div className="mb-2"><span className="font-semibold">Email:</span> {user.email}</div>
        <div className="mb-2"><span className="font-semibold">User ID:</span> {user.id}</div>
      </div>
    </div>
  );
};

export default Dashboard;
