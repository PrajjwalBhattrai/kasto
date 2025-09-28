import React, { useState } from 'react';
import useFormValidation from '../hooks/useFormValidation';

interface UserProfileFormProps {
  user: { id: string; name: string; email: string; phone?: string; address?: string };
  onUpdate: (data: { name: string; phone: string; address: string }) => void;
}

const UserProfileForm: React.FC<UserProfileFormProps> = ({ user, onUpdate }) => {
  const [name, setName] = useState(user.name || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [address, setAddress] = useState(user.address || '');
  const [success, setSuccess] = useState('');
  const { errors, validateField, validateAll, clearAll } = useFormValidation();

  const rules = {
    name: (v: string) => (!v || v.trim().length < 2 ? 'Name is required' : null),
    phone: (v: string) => { const p = String(v || '').replace(/[^0-9]/g, ''); return (!p || p.length !== 10 || !p.startsWith('98')) ? 'Phone must be 10 digits and start with 98' : null; },
    address: (v: string) => (!v || v.trim().length < 3 ? 'Please enter your location/address' : null),
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateAll({ name, phone, address }, rules as any);
    if (Object.keys(errs).length > 0) return;
    onUpdate({ name, phone, address });
    setSuccess('Profile updated!');
    setTimeout(() => setSuccess(''), 1500);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 w-full max-w-md mx-auto">
      <div>
        <label className="block text-sm font-medium mb-1">Name</label>
        <input
          type="text"
          className={`input input-bordered w-full ${errors.name ? 'border-red-500' : ''}`}
          value={name}
          onChange={e => { setName(e.target.value); validateField('name', e.target.value, rules as any); }}
          required
        />
        {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
      </div>
      <div>
        <label className="block text-sm font-medium mb-1">Contact Number</label>
        <input
          type="tel"
          className={`input input-bordered w-full ${errors.phone ? 'border-red-500' : ''}`}
          value={phone}
          onChange={e => { setPhone(e.target.value); validateField('phone', e.target.value, rules as any); }}
          placeholder="98XXXXXXXX"
        />
        {errors.phone && <p className="text-red-500 text-xs mt-1">{errors.phone}</p>}
      </div>
      <div>
        <label className="block text-sm font-medium mb-1">Location/Address</label>
        <input
          type="text"
          className={`input input-bordered w-full ${errors.address ? 'border-red-500' : ''}`}
          value={address}
          onChange={e => { setAddress(e.target.value); validateField('address', e.target.value, rules as any); }}
          placeholder="Kathmandu, Nepal"
        />
        {errors.address && <p className="text-red-500 text-xs mt-1">{errors.address}</p>}
      </div>
  <button type="submit" disabled={Object.keys(errors).some(k => errors[k])} className={`btn btn-primary w-full ${Object.keys(errors).some(k => errors[k]) ? 'opacity-60 cursor-not-allowed' : ''}`}>Save Changes</button>
      {success && <div className="text-green-600 text-center text-sm font-semibold">{success}</div>}
    </form>
  );
};

export default UserProfileForm;
