/* The context module intentionally exports its provider and matching hook. */
/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useState } from 'react';

export const SESSION_KEY = 'inzemt-auth';
const AuthContext = createContext(null);

export function readAuthSession() {
    try {
        const session = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
        if (!session?.token || !session?.user) return null;
        if (!session.user.address) session.user.address = {};
        if (session.user.profileComplete === undefined) session.user.profileComplete = false;
        return session;
    } catch {
        return null;
    }
}

export function AuthProvider({ children }) {
    const [session, setSession] = useState(readAuthSession);

    const saveSession = useCallback((nextSession) => {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
        setSession(nextSession);
    }, []);

    const signOut = useCallback(() => {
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
