import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Lock, Mail, User, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import firebaseConfig from '../../../firebase-applet-config.json';
import { Button } from '../ui/primitives';

const AKZ_LOGO_SRC = '/assets/aistudio/AKZ_Cloud_Kitchens_Chef_Logo_67d24027.png';

export const AuthModal: React.FC = () => {
  const {
    authModalOpen,
    authModalMode,
    closeAuthModal,
    setAuthModalMode,
    signInWithGoogle,
    signInWithCredentials,
    signUpWithCredentials,
    sendPasswordReset,
    signingIn,
    activeLanguage,
  } = useAuth();

  const [displayName, setDisplayName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const isTa = activeLanguage === 'ta';

  useEffect(() => {
    if (authModalOpen) {
      setErrorMsg(null);
      setErrorCode(null);
      setInfoMsg(null);
    }
  }, [authModalOpen, authModalMode]);

  useEffect(() => {
    if (!authModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, closeAuthModal]);

  if (!authModalOpen) return null;

  const isSignUp = authModalMode === 'signup';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setErrorCode(null);
    setInfoMsg(null);

    if (isSignUp) {
      if (password !== confirmPassword) {
        setErrorMsg(isTa ? 'கடவுச்சொற்கள் பொருந்தவில்லை.' : 'Passwords do not match.');
        return;
      }
      const res = await signUpWithCredentials({
        displayName,
        identifier,
        password,
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not create account.');
        setErrorCode(res.code || null);
      } else {
        setDisplayName('');
        setIdentifier('');
        setPassword('');
        setConfirmPassword('');
      }
    } else {
      const res = await signInWithCredentials(identifier, password);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not sign in.');
        setErrorCode(res.code || null);
      } else {
        setPassword('');
      }
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setErrorCode(null);
    setInfoMsg(null);
    if (!identifier.trim()) {
      setErrorMsg(
        isTa
          ? 'கடவுச்சொல்லை மீட்டமைக்க உங்கள் மின்னஞ்சலை உள்ளிடவும்.'
          : 'Enter your registered email above, then click Forgot Password.'
      );
      return;
    }
    setResetting(true);
    const res = await sendPasswordReset(identifier);
    setResetting(false);
    if (res.ok) {
      setInfoMsg(
        isTa
          ? 'கடவுச்சொல் மீட்டமைப்பு இணைப்பு உங்கள் மின்னஞ்சலுக்கு அனுப்பப்பட்டது.'
          : 'Password reset link sent! Please check your inbox.'
      );
    } else {
      setErrorMsg(res.error || 'Could not send reset email.');
    }
  };

  const firebaseProvidersUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="akz-auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
    >
      <div className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl border border-sky-200 overflow-hidden max-h-[92vh] overflow-y-auto">
        {/* Top brand accent bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#0284C7] via-[#15803D] to-[#DB2777]" />

        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Close sign in dialog"
          className="absolute right-3.5 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="p-6">
          {/* Logo & Header */}
          <div className="flex flex-col items-center text-center mb-5">
            <img
              src={AKZ_LOGO_SRC}
              alt="AKZ Cloud Kitchens"
              className="h-16 w-auto object-contain mb-2"
            />
            <h2 id="akz-auth-modal-title" className="text-xl font-bold text-slate-900">
              {isSignUp
                ? isTa
                  ? 'AKZ கணக்கை உருவாக்கவும்'
                  : 'Create AKZ Account'
                : isTa
                  ? 'AKZ கணக்கில் உள்நுழையவும்'
                  : 'Sign In to AKZ Cloud Kitchens'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isTa
                ? 'பயனர் பெயர் / மின்னஞ்சல் & கடவுச்சொல் அல்லது Google மூலம் உள்நுழையவும்'
                : 'Use your Username or Email & Password, or continue with Google'}
            </p>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 rounded-xl bg-sky-50 p-1 border border-sky-200 mb-5">
            <button
              type="button"
              onClick={() => setAuthModalMode('signin')}
              className={`rounded-lg py-2 text-sm font-semibold transition-all cursor-pointer ${
                !isSignUp
                  ? 'bg-white text-[#0284C7] shadow-xs border border-sky-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isTa ? 'உள்நுழைக' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalMode('signup')}
              className={`rounded-lg py-2 text-sm font-semibold transition-all cursor-pointer ${
                isSignUp
                  ? 'bg-white text-[#0284C7] shadow-xs border border-sky-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isTa ? 'புதிய கணக்கு' : 'Create Account'}
            </button>
          </div>

          {/* Error / Info Alerts */}
          {errorMsg && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-800 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {errorCode === 'auth/operation-not-allowed' && (
                <a
                  href={firebaseProvidersUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#0284C7] underline hover:text-[#0369A1]"
                >
                  Open Firebase Console → Enable Email/Password
                </a>
              )}
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* Username / Email + Password Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {isSignUp && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isTa ? 'முழு பெயர்' : 'Full Name'}
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder={isTa ? 'எ.கா. பிரியா குமார்' : 'e.g. Priya Kumar'}
                    autoComplete="name"
                    className="w-full rounded-xl border border-sky-200 bg-white pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isTa ? 'பயனர் பெயர் அல்லது மின்னஞ்சல்' : 'Username or Email'}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={isTa ? 'எ.கா. priya_chef அல்லது priya@gmail.com' : 'e.g. priya_chef or priya@gmail.com'}
                  autoComplete="username"
                  className="w-full rounded-xl border border-sky-200 bg-white pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
              {isSignUp && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {isTa
                    ? 'பயனர் பெயர் (3–30 எழுத்துகள், எண்கள், _, .) அல்லது மின்னஞ்சல் முகவரி.'
                    : 'Pick a username (3–30 chars: letters, numbers, _, .) or enter your email.'}
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {isTa ? 'கடவுச்சொல்' : 'Password'}
                </label>
                {!isSignUp && (
                  <button
                    type="button"
                    onClick={handleForgotPassword}
                    disabled={resetting}
                    className="text-xs font-medium text-[#0284C7] hover:text-[#0369A1] cursor-pointer"
                  >
                    {resetting
                      ? isTa
                        ? 'அனுப்புகிறது...'
                        : 'Sending...'
                      : isTa
                        ? 'கடவுச்சொல் மறந்ததா?'
                        : 'Forgot Password?'}
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isTa ? 'குறைந்தது 6 எழுத்துகள்' : 'Minimum 6 characters'}
                  autoComplete={isSignUp ? 'new-password' : 'current-password'}
                  className="w-full rounded-xl border border-sky-200 bg-white pl-9 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {isSignUp && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isTa ? 'கடவுச்சொல்லை உறுதிப்படுத்தவும்' : 'Confirm Password'}
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={isTa ? 'கடவுச்சொல்லை மீண்டும் உள்ளிடவும்' : 'Re-enter your password'}
                    autoComplete="new-password"
                    className="w-full rounded-xl border border-sky-200 bg-white pl-9 pr-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>
              </div>
            )}

            <Button type="submit" disabled={signingIn} size="lg" className="w-full">
              {signingIn
                ? isTa
                  ? 'காத்திருக்கவும்...'
                  : 'Please wait...'
                : isSignUp
                  ? isTa
                    ? 'கணக்கை உருவாக்கவும்'
                    : 'Create Account'
                  : isTa
                    ? 'பயனர் பெயர் / கடவுச்சொல் உள்நுழைவு'
                    : 'Sign In with Password'}
            </Button>
          </form>

          {/* Divider */}
          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white px-3 text-slate-500 font-medium">
                {isTa ? 'அல்லது இதனுடன் தொடரவும்' : 'or continue with'}
              </span>
            </div>
          </div>

          {/* Google Sign-In */}
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={signingIn}
            className="w-full flex items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50 hover:border-slate-400 transition-colors disabled:opacity-50 cursor-pointer"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            <span>{isTa ? 'Google மூலம் தொடரவும்' : 'Continue with Google'}</span>
          </button>

          <p className="mt-4 text-center text-[11px] text-slate-500">
            {isTa
              ? 'நிர்வாகிகள் (Admin) தங்கள் அங்கீகரிக்கப்பட்ட Gmail மூலம் Google உள்நுழைவைப் பயன்படுத்தவும்.'
              : 'Authorized Admins can sign in directly with Google using their verified Gmail account.'}
          </p>
        </div>
      </div>
    </div>
  );
};
