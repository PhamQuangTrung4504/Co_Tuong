import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  onAuthStateChanged,
  signInAnonymously,
  type Auth,
  type User,
} from 'firebase/auth';
import { doc, getDoc, getFirestore, setDoc, type Firestore } from 'firebase/firestore';
import type { UserDoc } from './types';

export const firebaseConfig = {
  apiKey: 'AIzaSyB2exjNaXUj6IKrErdV0yppG6wmxZjXp7I',
  authDomain: 'co-tuong-953b0.firebaseapp.com',
  projectId: 'co-tuong-953b0',
  storageBucket: 'co-tuong-953b0.firebasestorage.app',
  messagingSenderId: '476601259091',
  appId: '1:476601259091:web:debce2fbd293f5f4bda2a6',
};

const DISPLAY_NAME_KEY = 'ky_dao_online_name';

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

function getFirebaseApp(): FirebaseApp {
  if (!appInstance) {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  }
  return appInstance;
}

export function getOnlineAuth(): Auth {
  if (!authInstance) {
    authInstance = getAuth(getFirebaseApp());
  }
  return authInstance;
}

export function getOnlineDb(): Firestore {
  if (!dbInstance) {
    dbInstance = getFirestore(getFirebaseApp());
  }
  return dbInstance;
}

export function loadSavedDisplayName(): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    return localStorage.getItem(DISPLAY_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveDisplayName(name: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const cleaned = name.trim().slice(0, 24);
    if (cleaned) {
      localStorage.setItem(DISPLAY_NAME_KEY, cleaned);
    }
  } catch {
    // Storage quota or privacy mode; ignore safely
  }
}

function waitForInitialAuth(auth: Auth): Promise<User | null> {
  if (auth.currentUser) {
    return Promise.resolve(auth.currentUser);
  }
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        unsub();
        resolve(user);
      },
      () => {
        unsub();
        resolve(null);
      },
    );
  });
}

export async function ensureAnonymousAuth(
  requestedDisplayName?: string,
): Promise<{ uid: string; displayName: string }> {
  const auth = getOnlineAuth();
  let user = await waitForInitialAuth(auth);
  if (!user) {
    const cred = await signInAnonymously(auth);
    user = cred.user;
  }

  const trimmed = requestedDisplayName?.trim().slice(0, 24) ?? '';
  const saved = loadSavedDisplayName().trim().slice(0, 24);
  const fallback = `Kỳ thủ ${user.uid.slice(0, 4).toUpperCase()}`;
  const displayName = trimmed || saved || fallback;
  saveDisplayName(displayName);

  const db = getOnlineDb();
  const payload: UserDoc = {
    displayName,
    lastSeen: Date.now(),
  };
  await setDoc(doc(db, 'users', user.uid), payload, { merge: true });

  return { uid: user.uid, displayName };
}

export async function fetchUserDisplayName(uid: string): Promise<string | null> {
  try {
    const db = getOnlineDb();
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<UserDoc>;
    return typeof data.displayName === 'string' && data.displayName.trim()
      ? data.displayName.trim()
      : null;
  } catch {
    return null;
  }
}
