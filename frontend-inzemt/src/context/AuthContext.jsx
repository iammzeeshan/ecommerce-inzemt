/* The context module intentionally exports its provider and matching hook. */
/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useState } from 'react';

export const SESSION_KEY = 'inzemt-auth';
const AuthContext = createContext(null);

export function readAuthSession() {
    try {
        const parseSession = (value) => {
            try { return JSON.parse(value || 'null'); }
            catch { return null; }
        };
        const savedSession = parseSession(localStorage.getItem(SESSION_KEY));
        const previousTabSession = parseSession(sessionStorage.getItem(SESSION_KEY));
        const session = savedSession?.token && savedSession?.user ? savedSession : previousTabSession;
        if (!session?.token || !session?.user) return null;

        if (!session.user.address) session.user.address = {};
        if (session.user.profileComplete === undefined) session.user.profileComplete = false;

        // Migrate the previous tab-only login once, then keep the browser-wide copy.
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
        sessionStorage.removeItem(SESSION_KEY);
        return session;
    } catch {
        return null;
    }
}

export function AuthProvider({ children }) {
    const [session, setSession] = useState(readAuthSession);

    const saveSession = useCallback((nextSession) => {
        localStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
        sessionStorage.removeItem(SESSION_KEY);
        setSession(nextSession);
    }, []);

    const signOut = useCallback(() => {
        localStorage.removeItem(SESSION_KEY);
        sessionStorage.removeItem(SESSION_KEY);
        setSession(null);
    }, []);

    return (
        <AuthContext.Provider value={{ session, saveSession, signOut }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used inside AuthProvider');
    return context;
}
