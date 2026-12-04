import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import api from '../api';

const AuthContext = createContext(null);

// Where each role lands after logging in
export const ROLE_HOME = { user: '/home', moderator: '/moderator', admin: '/admin' };

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // M2: if the account is banned while logged in, every request answers 403 { banned: true }.
  // Clear the user so ProtectedRoute sends them back to the login page.
  useEffect(() => {
    const id = api.interceptors.response.use(undefined, (error) => {
      if (error?.response?.status === 403 && error.response.data?.banned) setUser(null);
      return Promise.reject(error);
    });
    return () => api.interceptors.response.eject(id);
  }, []);

  // Restore an existing session on page load
  useEffect(() => {
    api.get('/auth/me')
      .then(({ data }) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      // Let ProtectedRoute redirect now, so the caller's navigate() (with the "logged out" notice) runs last
      flushSync(() => setUser(null));
    }
  }, []);

  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
