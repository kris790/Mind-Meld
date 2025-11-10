// hooks/useAuth.ts
import { useState, useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../services/firebaseService';
import { User, AuthStatus } from '../types';
import { USE_FIREBASE_AUTH } from '../config';
import { getLocalUser } from '../services/localStoreService';

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  useEffect(() => {
    if (USE_FIREBASE_AUTH) {
      if (!auth) {
        setStatus('unauthenticated');
        return;
      }
      const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
        setUser(firebaseUser);
        setStatus(firebaseUser ? 'authenticated' : 'unauthenticated');
      });
      return () => unsubscribe();
    } else {
      // --- LOCAL AUTH LOGIC ---
      const handleAuthChange = (event: Event) => {
        const customEvent = event as CustomEvent;
        const currentUser = customEvent.detail.user;
        setUser(currentUser);
        setStatus(currentUser ? 'authenticated' : 'unauthenticated');
      };

      // Initial state check
      const localUser = getLocalUser();
      setUser(localUser);
      setStatus(localUser ? 'authenticated' : 'unauthenticated');
      
      // Listen for our custom event for real-time updates
      window.addEventListener('localAuthChange', handleAuthChange);
      
      return () => {
        window.removeEventListener('localAuthChange', handleAuthChange);
      };
    }
  }, []);

  return { user, status };
};