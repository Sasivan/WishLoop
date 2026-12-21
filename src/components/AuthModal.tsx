import { useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { ArrowLeft, Check, Eye, EyeOff, Loader2, X } from 'lucide-react';
import {
  sendPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../firebase';
import {
  checkUsernameAvailability,
  claimUsername,
  isValidUsernameFormat,
  normalizeUsername,
} from '../services/wishloopService';

export type AuthModalMode = 'signin' | 'signup' | 'forgot';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthModalMode;
  onClose: () => void;
  onSuccess?: () => void;
}

type UsernameCheckState = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function getPasswordStrength(password: string): { score: number; label: string } {
  if (!password) return { score: 0, label: '' };
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password) || /[^a-zA-Z0-9]/.test(password)) score += 1;
  if (score <= 1) return { score: 1, label: 'Weak' };
  if (score === 2) return { score: 2, label: 'Fair' };
  if (score === 3) return { score: 3, label: 'Good' };
  return { score: 4, label: 'Strong' };
}

export function AuthModal({
  open,
  initialMode = 'signup',
  onClose,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameState, setUsernameState] = useState<UsernameCheckState>('idle');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [touched, setTouched] = useState<{
    name?: boolean;
    email?: boolean;
    password?: boolean;
  }>({});

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const dialogRef = useRef<HTMLDivElement>(null);
  const [leftPct, setLeftPct] = useState(44);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
      setInfoMsg('');
      setTouched({});
    }
  }, [open, initialMode]);

  // Live uniqueness check on username typing
  useEffect(() => {
    if (!open || mode !== 'signup') return;
    const raw = username.trim();
    if (!raw) {
      setUsernameState('idle');
      return;
    }

    const normalized = normalizeUsername(raw);
    if (!isValidUsernameFormat(normalized)) {
      setUsernameState('invalid');
      return;
    }

    let cancelled = false;
    setUsernameState('checking');
    const timer = window.setTimeout(async () => {
      const res = await checkUsernameAvailability(normalized);
      if (cancelled) return;
      if (!res.valid) {
        setUsernameState('invalid');
      } else {
        setUsernameState(res.available ? 'available' : 'taken');
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, mode, username]);

  const cleanName = displayName.trim();
  const cleanEmail = email.trim();
  const nameValid = cleanName.length >= 2 && cleanName.length <= 80;
  const emailValid = EMAIL_PATTERN.test(cleanEmail);
  const passwordValid = password.length >= 6 && password.length <= 128;
  const strength = useMemo(() => getPasswordStrength(password), [password]);

  if (!open) return null;

  const formatAuthError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    if (raw.includes('auth/email-already-in-use')) {
      return 'An account with this email already exists.';
    }
    if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
      return 'Incorrect email or password.';
    }
    if (raw.includes('auth/user-not-found')) {
      return 'No account found with that email.';
    }
    if (raw.includes('auth/weak-password')) {
      return 'Password must be at least 6 characters.';
    }
    if (raw.includes('auth/invalid-email')) {
      return 'Enter a valid email address.';
    }
    if (raw.includes('auth/operation-not-allowed')) {
      return 'Enable Email/Password sign-in in Firebase Console, or use Google.';
    }
    if (raw.includes('auth/popup-closed-by-user')) {
      return 'Sign-in popup was closed.';
    }
    return raw;
  };

  const handleGoogle = async () => {
    setError('');
    setInfoMsg('');
    setBusy(true);
    try {
      await signInWithGoogle();
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setTouched({ name: true, email: true, password: true });

    if (mode === 'forgot') {
      if (!emailValid) {
        setError('Enter a valid email address.');
        return;
      }
      setBusy(true);
      try {
        await sendPasswordReset(cleanEmail);
        setInfoMsg('Password reset link sent. Check your inbox.');
      } catch (err) {
        setError(formatAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!emailValid) {
      setError('Enter a valid email address.');
      return;
    }

    if (mode === 'signup') {
      if (!nameValid) {
        setError('Full name must be 2–80 characters.');
        return;
      }
      const normalized = normalizeUsername(username);
      if (!isValidUsernameFormat(normalized)) {
        setUsernameState('invalid');
        setError('Username requires 3–24 chars (a-z, 0-9, _).');
        return;
      }
      if (!passwordValid) {
        setError('Password must be at least 6 characters.');
        return;
      }
      const latestCheck = await checkUsernameAvailability(normalized);
      if (!latestCheck.available) {
        setUsernameState('taken');
        return;
      }

      setBusy(true);
      try {
        const createdUser = await signUpWithEmail(cleanEmail, password, cleanName);
        await claimUsername(createdUser, normalized);
        onSuccess?.();
        onClose();
      } catch (err) {
        setError(formatAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!password) {
      setError('Enter your password.');
      return;
    }

    // Sign In
    setBusy(true);
    try {
      await signInWithEmail(cleanEmail, password);
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const usernameInputClass = (() => {
    const base =
      'w-full pl-8 pr-20 h-10 text-sm rounded-lg bg-zinc-50 dark:bg-[#121216] text-zinc-900 dark:text-white border focus:outline-none transition-colors font-mono';
    if (usernameState === 'available') {
      return `${base} border-[#FF2469] ring-2 ring-[#FF2469]/20 focus:border-[#FF2469]`;
    }
    if (usernameState === 'taken' || usernameState === 'invalid') {
      return `${base} border-red-500 ring-2 ring-red-500/20 focus:border-red-500`;
    }
    return `${base} border-zinc-200 dark:border-white/15 focus:border-[#FF2469]`;
  })();

  const switchMode = (next: AuthModalMode) => {
    setMode(next);
    setError('');
    setInfoMsg('');
    setTouched({});
  };

  const handleAuthResizeStart = (e: ReactMouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startPct = leftPct;
    const rectWidth = dialogRef.current?.getBoundingClientRect().width || 672;

    const onMove = (moveEvent: MouseEvent) => {
      const deltaPct = ((moveEvent.clientX - startX) / rectWidth) * 100;
      setLeftPct(Math.max(20, Math.min(58, Math.round((startPct + deltaPct) * 10) / 10)));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-2xl bg-white dark:bg-[#0B0B0E] border border-zinc-200 dark:border-white/12 rounded-2xl shadow-2xl overflow-hidden flex flex-col sm:flex-row min-h-[480px]"
      >
        {/* Left Column: Pure Empty Pink Panel */}
        <div
          style={{ ['--auth-left-w' as string]: `${leftPct}%` }}
          className="bg-[#FF2469] min-h-[72px] w-full sm:w-[var(--auth-left-w)] sm:min-h-full sm:shrink-0"
          aria-hidden="true"
        />

        {/* Hover-highlighted Splitter */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize panel"
          title="Drag to resize · Double-click to reset"
          onMouseDown={handleAuthResizeStart}
          onDoubleClick={() => setLeftPct(44)}
          className="hidden sm:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center group select-none bg-transparent hover:bg-[#FF2469]/15 transition-colors"
        >
          <span className="w-[2px] h-12 rounded-full bg-transparent group-hover:bg-[#FF2469] transition-colors" />
        </div>

        {/* Right Column: Auth Form */}
        <div className="flex-1 min-w-0 p-6 sm:p-7 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            {/* Top Mode Switcher + Close */}
            <div className="flex items-center justify-between gap-2">
              {mode === 'forgot' ? (
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Reset password</span>
                </button>
              ) : (
                <div className="inline-flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-white/8 border border-zinc-200/70 dark:border-white/8">
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      mode === 'signin'
                        ? 'bg-white dark:bg-white/15 text-zinc-900 dark:text-white shadow-2xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      mode === 'signup'
                        ? 'bg-white dark:bg-white/15 text-zinc-900 dark:text-white shadow-2xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    Sign up
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                aria-label="Close authentication modal"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Compact Heading */}
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-white tracking-tight">
                {mode === 'signup'
                  ? 'Create your account'
                  : mode === 'forgot'
                  ? 'Recover access'
                  : 'Welcome back'}
              </h2>
            </div>

            {mode !== 'forgot' && (
              <>
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={busy}
                  className="w-full h-10 px-3 rounded-lg border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#121216] hover:bg-zinc-50 dark:hover:bg-white/8 text-xs font-semibold text-zinc-900 dark:text-white flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </button>

                <div className="flex items-center gap-3">
                  <span className="h-px flex-1 bg-zinc-200 dark:bg-white/10" />
                  <span className="text-[11px] font-medium text-zinc-400">or</span>
                  <span className="h-px flex-1 bg-zinc-200 dark:bg-white/10" />
                </div>
              </>
            )}

            <form onSubmit={handleSubmit} className="space-y-3" noValidate>
              {mode === 'signup' && (
                <>
                  {/* Full Name with length constraint */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <label htmlFor="auth-name" className="font-medium text-zinc-600 dark:text-zinc-300">
                        Name
                      </label>
                      {touched.name && !nameValid && (
                        <span className="text-red-500">Min 2 chars</span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={80}
                        autoComplete="name"
                        value={displayName}
                        onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Maya Lin"
                        className={`w-full pl-3.5 pr-8 h-10 text-sm rounded-lg border bg-zinc-50 dark:bg-[#121216] text-zinc-900 dark:text-white focus:outline-none transition-colors ${
                          touched.name && !nameValid
                            ? 'border-red-500 focus:border-red-500'
                            : 'border-zinc-200 dark:border-white/15 focus:border-[#FF2469]'
                        }`}
                      />
                      {nameValid && (
                        <Check className="w-3.5 h-3.5 text-emerald-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      )}
                    </div>
                  </div>

                  {/* Unique Username — pink border valid, red border + inset grey taken compartment on right wall, ZERO helper below */}
                  <div className="space-y-1">
                    <label htmlFor="auth-username" className="block text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                      Username
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-zinc-400 pointer-events-none select-none font-mono">
                        @
                      </span>
                      <input
                        id="auth-username"
                        type="text"
                        required
                        minLength={3}
                        maxLength={24}
                        autoComplete="username"
                        value={username}
                        onChange={(e) =>
                          setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase())
                        }
                        placeholder="username"
                        aria-label="Username"
                        className={usernameInputClass}
                      />
                      {usernameState === 'taken' && (
                        <span className="absolute inset-y-px right-px px-3 flex items-center bg-zinc-100/95 dark:bg-white/[0.06] border-l border-zinc-200 dark:border-white/10 rounded-r-[7px] text-[11px] font-medium text-zinc-500 dark:text-zinc-400 pointer-events-none select-none">
                          taken
                        </span>
                      )}
                      {usernameState === 'invalid' && username.trim().length > 0 && (
                        <span className="absolute inset-y-px right-px px-2.5 flex items-center bg-zinc-100/80 dark:bg-white/[0.04] border-l border-zinc-200 dark:border-white/10 rounded-r-[7px] text-[11px] font-mono text-zinc-400 pointer-events-none select-none">
                          3–24
                        </span>
                      )}
                      {usernameState === 'checking' && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* Email */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <label htmlFor="auth-email" className="font-medium text-zinc-600 dark:text-zinc-300">
                    Email
                  </label>
                  {touched.email && !emailValid && (
                    <span className="text-red-500">Invalid email</span>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-email"
                    type="email"
                    required
                    maxLength={254}
                    autoComplete="email"
                    value={email}
                    onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className={`w-full pl-3.5 pr-8 h-10 text-sm rounded-lg border bg-zinc-50 dark:bg-[#121216] text-zinc-900 dark:text-white focus:outline-none transition-colors ${
                      touched.email && !emailValid
                        ? 'border-red-500 focus:border-red-500'
                        : 'border-zinc-200 dark:border-white/15 focus:border-[#FF2469]'
                    }`}
                  />
                  {emailValid && (
                    <Check className="w-3.5 h-3.5 text-emerald-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  )}
                </div>
              </div>

              {/* Password with strength/length constraints */}
              {mode !== 'forgot' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <label htmlFor="auth-password" className="font-medium text-zinc-600 dark:text-zinc-300">
                      Password
                    </label>
                    {mode === 'signin' ? (
                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-zinc-500 dark:text-zinc-400 hover:text-[#FF2469] cursor-pointer"
                      >
                        Forgot password?
                      </button>
                    ) : (
                      <span
                        className={`font-mono text-[10px] ${
                          passwordValid
                            ? 'text-zinc-500 dark:text-zinc-400'
                            : touched.password
                            ? 'text-red-500'
                            : 'text-zinc-400'
                        }`}
                      >
                        {password.length > 0 ? strength.label : '6+ chars'}
                      </span>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={128}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onBlur={() => setTouched((t) => ({ ...t, password: true }))}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'At least 6 characters' : 'Password'}
                      className={`w-full pl-3.5 pr-10 h-10 text-sm rounded-lg border bg-zinc-50 dark:bg-[#121216] text-zinc-900 dark:text-white focus:outline-none transition-colors ${
                        mode === 'signup' && touched.password && !passwordValid
                          ? 'border-red-500 focus:border-red-500'
                          : 'border-zinc-200 dark:border-white/15 focus:border-[#FF2469]'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {mode === 'signup' && password.length > 0 && (
                    <div className="grid grid-cols-4 gap-1 pt-0.5">
                      {[1, 2, 3, 4].map((seg) => (
                        <span
                          key={seg}
                          className={`h-1 rounded-full transition-colors ${
                            strength.score >= seg
                              ? strength.score >= 3
                                ? 'bg-[#FF2469]'
                                : 'bg-amber-500'
                              : 'bg-zinc-200 dark:bg-white/10'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {error && (
                <p className="text-xs text-red-600 dark:text-red-400 pt-0.5">{error}</p>
              )}
              {infoMsg && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 pt-0.5">{infoMsg}</p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full h-10 px-4 rounded-lg bg-[#FF2469] hover:bg-[#E11D58] text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'signup'
                  ? 'Create account'
                  : mode === 'forgot'
                  ? 'Send reset link'
                  : 'Sign in'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
