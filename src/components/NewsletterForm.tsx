import React, { useState } from 'react';
import useFormValidation from '../hooks/useFormValidation';

const NewsletterForm: React.FC = () => {
  const [email, setEmail] = useState('');
  const [success, setSuccess] = useState(false);
  const { errors, validateField, validateAll } = useFormValidation();

  const rules = {
    email: (v: string) => (!v || !v.includes('@') ? 'Please enter a valid email' : null),
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateAll({ email }, rules as any);
    if (Object.keys(errs).length > 0) return;
    setSuccess(true);
    setEmail('');
    setTimeout(() => setSuccess(false), 3000);
  };

  return (
    <form className="flex flex-col sm:flex-row w-full overflow-hidden" onSubmit={handleSubmit}>
      <input
        type="email"
        placeholder="Enter your email"
        className={`flex-1 px-4 py-3 rounded-t-md sm:rounded-t-none sm:rounded-l-md border bg-stone-800 text-white placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 w-full ${errors.email ? 'border-red-500' : 'border-stone-700'}`}
        value={email}
        onChange={e => { setEmail(e.target.value); validateField('email', e.target.value, rules as any); }}
        required
      />
      {errors.email && <p className="text-red-500 text-xs mt-1">{errors.email}</p>}
      <button
        type="submit"
        disabled={Object.keys(errors).some(k => errors[k])}
        className={`px-6 py-3 bg-emerald-500 text-white font-semibold rounded-b-md sm:rounded-b-none sm:rounded-r-md hover:bg-emerald-600 transition w-full sm:w-auto ${Object.keys(errors).some(k => errors[k]) ? 'opacity-60 cursor-not-allowed' : ''}`}
      >
        Subscribe
      </button>
      {success && (
        <span className="block w-full text-center text-emerald-400 mt-2">Thank you for subscribing!</span>
      )}
    </form>
  );
};

export default NewsletterForm;
