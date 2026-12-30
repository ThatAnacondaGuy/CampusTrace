import React, { createContext, useContext, useEffect, useState } from 'react';

export type Role = 'STUDENT' | 'SECURITY' | null;

/** Who the server says is logged in. The id is an email for students and a staff ID for security. */
export interface Identity {
  role: 'STUDENT' | 'SECURITY';
  id: string;
}

interface UserProfile {
  name: string;
  erp: string;
  email: string;
}

interface AuthContextType {
  userRole: Role;
  isLoading: boolean;
  profile: UserProfile;
  login: (identity: Identity) => void;
  logout: () => void;
  updateProfile: (data: Partial<UserProfile>) => void;
}

const EMPTY_PROFILE: UserProfile = { name: '', erp: '', email: '' };

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [userRole, setUserRole] = useState<Role>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [profile, setProfile] = useState<UserProfile>(EMPTY_PROFILE);

  const login = ({ role, id }: Identity) => {
    setUserRole(role);
    setProfile({ ...EMPTY_PROFILE, email: role === 'STUDENT' ? id : '' });
  };

  const logout = () => {
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUserRole(null);
    setProfile(EMPTY_PROFILE);
  };

  // The session lives in a cookie this code cannot read, so ask the server after a page reload.
  useEffect(() => {
    fetch('/api/auth/me')
      .then(async (res) => { if (res.ok) login(await res.json()); })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  const updateProfile = (data: Partial<UserProfile>) => {
    setProfile(prev => ({ ...prev, ...data }));
  };

  return (
    <AuthContext.Provider value={{ userRole, isLoading, profile, login, logout, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
