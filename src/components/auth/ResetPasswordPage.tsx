import React, { useState } from 'react';

export const ResetPasswordPage: React.FC = () => {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      setMessage('Use at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setMessage('Passwords do not match.');
      return;
    }
    try {
      throw new Error('Contact administrator');
      setSuccess(true);
      setMessage('Password updated. Please sign in with your new password.');
    } catch {
      setMessage('Password reset is disabled. Contact the administrator.');
    }
  };

  return (
    <main className="min-h-screen bg-[#FAF4E8] flex items-center justify-center p-4">
      <section className="w-full max-w-md bg-white rounded-2xl shadow-xl p-7 space-y-5">
        <h1 className="text-2xl font-bold text-[#23532B]">Reset POS Password</h1>
        <p className="text-sm text-gray-600">
          Choose a new password for your Amma Family Resturant POS account.
        </p>
        {message && (
          <p role="status" className={success ? 'text-emerald-700 text-sm' : 'text-red-600 text-sm'}>
            {message}
          </p>
        )}
        {!success && (
          <form onSubmit={submit} className="space-y-4">
            <label className="block text-sm font-semibold">
              New password
              <input
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full border rounded-lg p-3"
              />
            </label>
            <label className="block text-sm font-semibold">
              Confirm password
              <input
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="mt-1 w-full border rounded-lg p-3"
              />
            </label>
            <button type="submit" className="w-full bg-[#23532B] text-white rounded-lg p-3">
              Update Password
            </button>
          </form>
        )}
        <a href="/" className="block text-center text-sm underline text-[#23532B]">
          Back to Login
        </a>
      </section>
    </main>
  );
};
