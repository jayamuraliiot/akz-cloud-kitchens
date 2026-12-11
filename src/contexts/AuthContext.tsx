import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import type { AppLanguage, UserProfile, UserRole } from '../types/akz';

const AUTHORIZED_HOMEMAKER_EMAILS = new Set([
  'vjayamuraliiot@gmail.com',
  'mumtazarif16@gmail.com',
  'sindhuja24.klay@gmail.com',
]);

export const USERNAME_EMAIL_DOMAIN = 'users.akzcloudkitchens.in';
const USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AuthModalMode = 'signin' | 'signup';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  code?: string;
}

export function normalizeLoginIdentifier(raw: string): {
  valid: boolean;
  email?: string;
  username?: string;
  isSyntheticUsername?: boolean;
  error?: string;
} {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) {
    return { valid: false, error: 'Please enter your username or email address.' };
  }
  if (cleaned.includes('@')) {
    if (!EMAIL_REGEX.test(cleaned) || cleaned.length > 200) {
      return { valid: false, error: 'Please enter a valid email address.' };
    }
    const isSynthetic = cleaned.endsWith(`@${USERNAME_EMAIL_DOMAIN}`);
    return {
      valid: true,
      email: cleaned,
      username: isSynthetic ? cleaned.split('@')[0] : undefined,
      isSyntheticUsername: isSynthetic,
    };
  }
  const stripped = cleaned.startsWith('@') ? cleaned.slice(1) : cleaned;
  if (!USERNAME_REGEX.test(stripped)) {
    return {
      valid: false,
      error: 'Username must be 3–30 characters using letters, numbers, dots, underscores, or hyphens.',
    };
  }
  return {
    valid: true,
    email: `${stripped}@${USERNAME_EMAIL_DOMAIN}`,
    username: stripped,
    isSyntheticUsername: true,
  };
}

export function formatUserIdentifier(profile: Pick<UserProfile, 'email' | 'username'> | null): string {
  if (!profile) return '';
  if (profile.username) return `@${profile.username}`;
  if (profile.email.endsWith(`@${USERNAME_EMAIL_DOMAIN}`)) {
    return `@${profile.email.split('@')[0]}`;
  }
  return profile.email;
}

function mapFirebaseAuthError(error: unknown): { message: string; code?: string } {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        message: 'Invalid username/email or password. Please check your credentials and try again.',
      };
    case 'auth/email-already-in-use':
      return {
        code,
        message: 'That username or email is already registered. Please sign in instead.',
      };
    case 'auth/weak-password':
      return {
        code,
        message: 'Password is too weak. Please use at least 6 characters.',
      };
    case 'auth/invalid-email':
      return {
        code,
        message: 'Please enter a valid username or email address.',
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'Too many login attempts. Please wait a minute and try again.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'Username/Password sign-in needs to be enabled in Firebase Console (Authentication → Sign-in method → Email/Password).',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Network error. Please check your internet connection and try again.',
      };
    default: {
      const fallback = error instanceof Error ? error.message : 'Authentication failed. Please try again.';
      return { code: code || undefined, message: fallback };
    }
  }
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  authReady: boolean;
  signingIn: boolean;
  serverVerified: boolean;
  activeLanguage: AppLanguage;
  authModalOpen: boolean;
  authModalMode: AuthModalMode;
  openAuthModal: (mode?: AuthModalMode) => void;
  closeAuthModal: () => void;
  setAuthModalMode: (mode: AuthModalMode) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithCredentials: (identifier: string, password: string) => Promise<AuthActionResult>;
  signUpWithCredentials: (params: {
    displayName: string;
    identifier: string;
    password: string;
  }) => Promise<AuthActionResult>;
  sendPasswordReset: (identifier: string) => Promise<AuthActionResult>;
  signOutUser: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  toggleWishlist: (itemId: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasRole: (roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { i18n } = useTranslation();
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [serverVerified, setServerVerified] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin');
  const [activeLanguage, setActiveLanguage] = useState<AppLanguage>(
    i18n.language === 'ta' ? 'ta' : 'en'
  );

  // Carries freshly submitted registration fields into the immediate onAuthStateChanged callback
  const pendingSignupRef = useRef<{ displayName: string; username?: string } | null>(null);

  const openAuthModal = useCallback((mode: AuthModalMode = 'signin') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const syncUserProfile = useCallback(
    async (fbUser: FirebaseUser) => {
      const userRef = doc(db, 'users', fbUser.uid);
      const normalizedEmail = (fbUser.email || '').toLowerCase();
      // Bootstrapped admin auto-elevation strictly requires verified email (prevents unverified spoofing)
      const isBootstrappedAdmin =
        AUTHORIZED_HOMEMAKER_EMAILS.has(normalizedEmail) && fbUser.emailVerified;

      try {
        // 1. Verify Firebase ID token on our Express backend
        const idToken = await fbUser.getIdToken();
        try {
          const verifyRes = await fetch('/api/v1/auth/verify', {
            method: 'POST',
            headers: { Authorization: `Bearer ${idToken}` },
          });
          setServerVerified(verifyRes.ok);
        } catch {
          setServerVerified(false);
        }

        // 2. Fetch or create Firestore user profile
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          const effectiveRole: UserRole =
            isBootstrappedAdmin && data.role !== 'super_admin' ? 'super_admin' : data.role;
          if (isBootstrappedAdmin && data.role !== 'super_admin') {
            updateDoc(userRef, {
              role: 'super_admin',
              status: 'active',
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
          const nextProfile: UserProfile = {
            ...data,
            uid: fbUser.uid,
            role: effectiveRole,
          };
          setProfile(nextProfile);
          if (nextProfile.preferredLanguage && nextProfile.preferredLanguage !== i18n.language) {
            await i18n.changeLanguage(nextProfile.preferredLanguage);
            setActiveLanguage(nextProfile.preferredLanguage);
            window.localStorage.setItem('akz_lang', nextProfile.preferredLanguage);
          }
        } else {
          const initialLang: AppLanguage = i18n.language === 'ta' ? 'ta' : 'en';
          const pending = pendingSignupRef.current;
          pendingSignupRef.current = null;

          const derivedUsername =
            pending?.username ||
            (normalizedEmail.endsWith(`@${USERNAME_EMAIL_DOMAIN}`)
              ? normalizedEmail.split('@')[0]
              : undefined);

          const resolvedDisplayName = (
            pending?.displayName ||
            fbUser.displayName ||
            derivedUsername ||
            fbUser.email?.split('@')[0] ||
            'AKZ Guest'
          ).slice(0, 120);

          const newProfile: Record<string, unknown> = {
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: resolvedDisplayName,
            phone: fbUser.phoneNumber || '',
            photoURL: fbUser.photoURL || '',
            role: (isBootstrappedAdmin ? 'super_admin' : 'customer') as UserRole,
            status: 'active' as const,
            preferredLanguage: initialLang,
            kitchenId: 'akz_central_chennai',
            wishlist: [] as string[],
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (derivedUsername) {
            newProfile.username = derivedUsername.slice(0, 40);
          }

          await setDoc(userRef, newProfile);
          setProfile({
            uid: fbUser.uid,
            email: fbUser.email || '',
            username: derivedUsername,
            displayName: resolvedDisplayName,
            phone: fbUser.phoneNumber || '',
            photoURL: fbUser.photoURL || '',
            role: (isBootstrappedAdmin ? 'super_admin' : 'customer') as UserRole,
            status: 'active',
            preferredLanguage: initialLang,
            kitchenId: 'akz_central_chennai',
            wishlist: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `users/${fbUser.uid}`);
      }
    },
    [i18n]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        try {
          await syncUserProfile(fbUser);
        } catch (err) {
          console.error('Failed to sync profile:', err);
        }
      } else {
        setProfile(null);
        setServerVerified(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [syncUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setAuthModalOpen(false);
      toast.success('Signed in to AKZ Cloud Kitchens');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Sign-in cancelled';
      if (!msg.includes('popup-closed-by-user')) {
        toast.error(`Sign-in failed: ${msg}`);
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signInWithCredentials = useCallback(
    async (identifier: string, password: string): Promise<AuthActionResult> => {
      const normalized = normalizeLoginIdentifier(identifier);
      if (!normalized.valid || !normalized.email) {
        return { ok: false, error: normalized.error || 'Enter a valid username or email.' };
      }
      if (!password || password.length < 6) {
        return { ok: false, error: 'Please enter your password (minimum 6 characters).' };
      }

      setSigningIn(true);
      try {
        await signInWithEmailAndPassword(auth, normalized.email, password);
        setAuthModalOpen(false);
        toast.success('Signed in to AKZ Cloud Kitchens');
        return { ok: true };
      } catch (error) {
        const mapped = mapFirebaseAuthError(error);
        return { ok: false, error: mapped.message, code: mapped.code };
      } finally {
        setSigningIn(false);
      }
    },
    []
  );

  const signUpWithCredentials = useCallback(
    async (params: {
      displayName: string;
      identifier: string;
      password: string;
    }): Promise<AuthActionResult> => {
      const cleanName = params.displayName.trim();
      if (cleanName.length < 2) {
        return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
      }
      const normalized = normalizeLoginIdentifier(params.identifier);
      if (!normalized.valid || !normalized.email) {
        return { ok: false, error: normalized.error || 'Enter a valid username or email.' };
      }
      if (!params.password || params.password.length < 6) {
        return { ok: false, error: 'Password must be at least 6 characters long.' };
      }

      setSigningIn(true);
      pendingSignupRef.current = {
        displayName: cleanName,
        username: normalized.username,
      };
      try {
        const cred = await createUserWithEmailAndPassword(auth, normalized.email, params.password);
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
        setAuthModalOpen(false);
        toast.success('Account created! Welcome to AKZ Cloud Kitchens.');
        return { ok: true };
      } catch (error) {
        pendingSignupRef.current = null;
        const mapped = mapFirebaseAuthError(error);
        return { ok: false, error: mapped.message, code: mapped.code };
      } finally {
        setSigningIn(false);
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (identifier: string): Promise<AuthActionResult> => {
    const normalized = normalizeLoginIdentifier(identifier);
    if (!normalized.valid || !normalized.email) {
      return { ok: false, error: normalized.error || 'Enter your registered email address.' };
    }
    if (normalized.isSyntheticUsername) {
      return {
        ok: false,
        error:
          'Password reset links require a real email address. For username-only accounts, please contact AKZ Support at +91 98845 27447.',
      };
    }
    try {
      await sendPasswordResetEmail(auth, normalized.email);
      toast.success('Password reset link sent to your email.');
      return { ok: true };
    } catch (error) {
      const mapped = mapFirebaseAuthError(error);
      return { ok: false, error: mapped.message, code: mapped.code };
    }
  }, []);

  const signOutUser = useCallback(async () => {
    await signOut(auth);
    setProfile(null);
    setServerVerified(false);
    toast.success('Signed out');
  }, []);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const setLanguage = useCallback(
    async (lang: AppLanguage) => {
      await i18n.changeLanguage(lang);
      setActiveLanguage(lang);
      window.localStorage.setItem('akz_lang', lang);
      if (firebaseUser && profile) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid), {
            preferredLanguage: lang,
            updatedAt: serverTimestamp(),
          });
          setProfile((prev) => (prev ? { ...prev, preferredLanguage: lang } : prev));
        } catch (error) {
          console.error('Failed to persist language preference:', error);
        }
      }
    },
    [firebaseUser, profile, i18n]
  );

  const toggleWishlist = useCallback(
    async (itemId: string) => {
      if (!firebaseUser || !profile) {
        toast.info('Please sign in to save dishes to your wishlist.');
        openAuthModal('signin');
        return;
      }
      const current = profile.wishlist || [];
      const exists = current.includes(itemId);
      const next = exists ? current.filter((id) => id !== itemId) : [...current, itemId].slice(0, 50);
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          wishlist: next,
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => (prev ? { ...prev, wishlist: next } : prev));
        toast.success(exists ? 'Removed from wishlist' : 'Saved to wishlist');
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, profile, openAuthModal]
  );

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await syncUserProfile(firebaseUser);
    }
  }, [firebaseUser, syncUserProfile]);

  const hasRole = useCallback(
    (roles: UserRole[]) => {
      if (!profile) return false;
      if (profile.role === 'super_admin') return true;
      return profile.status === 'active' && roles.includes(profile.role);
    },
    [profile]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        authReady,
        signingIn,
        serverVerified,
        activeLanguage,
        authModalOpen,
        authModalMode,
        openAuthModal,
        closeAuthModal,
        setAuthModalMode,
        signInWithGoogle,
        signInWithCredentials,
        signUpWithCredentials,
        sendPasswordReset,
        signOutUser,
        getIdToken,
        setLanguage,
        toggleWishlist,
        refreshProfile,
        hasRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
