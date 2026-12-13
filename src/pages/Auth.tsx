import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';

export function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await signIn(email, password);
    setBusy(false);
    if (err) setError(err);
    else navigate(next);
  }

  return (
    <div className="container-page max-w-md py-16 sm:py-24">
      <div className="text-center mb-10">
        <p className="eyebrow mb-3">Welcome Back</p>
        <h1 className="font-serif text-3xl font-medium">Sign In</h1>
      </div>
      <form onSubmit={submit} className="space-y-5">
        <div>
          <label className="label-field">Email</label>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input-field" placeholder="you@example.com" />
        </div>
        <div>
          <label className="label-field">Password</label>
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="input-field" placeholder="Your password" />
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? <Loader2 size={15} className="animate-spin" /> : 'Sign In'}
        </button>
      </form>
      <div className="mt-6 flex items-center justify-between text-sm">
        <Link to="/forgot-password" className="text-charcoal/60 hover:text-bronze transition-colors">Forgot password?</Link>
        <Link to={`/signup?next=${encodeURIComponent(next)}`} className="text-bronze hover:text-bronze-dark transition-colors">
          Create account
        </Link>
      </div>
    </div>
  );
}

export function Signup() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next') ?? '/';

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await signUp(email, password, fullName);
    setBusy(false);
    if (err) setError(err);
    else navigate(next);
  }

  return (
    <div className="container-page max-w-md py-16 sm:py-24">
      <div className="text-center mb-10">
        <p className="eyebrow mb-3">Join Us</p>
        <h1 className="font-serif text-3xl font-medium">Create Account</h1>
      </div>
      <form onSubmit={submit} className="space-y-5">
        <div>
          <label className="label-field">Full Name</label>
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="input-field" placeholder="Your name" />
        </div>
        <div>
          <label className="label-field">Email</label>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input-field" placeholder="you@example.com" />
        </div>
        <div>
          <label className="label-field">Password</label>
          <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="input-field" placeholder="At least 6 characters" />
        </div>
        {error && <p className="text-sm text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? <Loader2 size={15} className="animate-spin" /> : 'Create Account'}
        </button>
      </form>
      <p className="mt-6 text-center text-sm">
        Already have an account?{' '}
        <Link to={`/login?next=${encodeURIComponent(next)}`} className="text-bronze hover:text-bronze-dark transition-colors">
          Sign in
        </Link>
      </p>
    </div>
  );
}

export function ForgotPassword() {
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await resetPassword(email);
    setBusy(false);
    if (err) setError(err);
    else setSent(true);
  }

  return (
    <div className="container-page max-w-md py-16 sm:py-24">
      <div className="text-center mb-10">
        <p className="eyebrow mb-3">Account Recovery</p>
        <h1 className="font-serif text-3xl font-medium">Reset Password</h1>
      </div>
      {sent ? (
        <p className="text-center text-sm leading-relaxed text-charcoal/70">
          If an account exists for {email}, a reset link has been sent. Check your inbox.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <div>
            <label className="label-field">Email</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input-field" placeholder="you@example.com" />
          </div>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={busy} className="btn-primary w-full">
            {busy ? <Loader2 size={15} className="animate-spin" /> : 'Send Reset Link'}
          </button>
        </form>
      )}
      <p className="mt-6 text-center text-sm">
        <Link to="/login" className="text-bronze hover:text-bronze-dark transition-colors">Back to sign in</Link>
      </p>
    </div>
  );
}
