import React, { useState } from 'react';
import { ShieldCheck, Lock, Building, ShieldAlert, ArrowRight, Eye, EyeOff, PhoneCall } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export default function LoginPortal() {
  const { login } = useAuth();
  const [activeTab, setActiveTab] = useState<'student' | 'security'>('student');
  
  // Student State
  const [studentEmailPrefix, setStudentEmailPrefix] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');

  // Security State
  const [staffId, setStaffId] = useState('');
  const [pin, setPin] = useState('');
  const [showSecurityPassword, setShowSecurityPassword] = useState(false);

  const [showPinHelp, setShowPinHelp] = useState(false);
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const email = `${studentEmailPrefix.trim()}@dypvp.edu.in`;

  /** Sends a login request. Returns the reply, or shows the server's error and returns null. */
  const post = async (path: string, body: object) => {
    setIsBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/auth/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => null);
      if (res.ok) return data;
      setError(data?.error || 'The server could not be reached. Please try again.');
    } catch {
      setError('The server could not be reached. Please try again.');
    } finally {
      setIsBusy(false);
    }
    return null;
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeSent) {
      if (await post('send-otp', { email })) setCodeSent(true);
      return;
    }
    const identity = await post('verify-otp', { email, otp: code });
    if (identity) login(identity);
  };

  const handleSecuritySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const identity = await post('staff-login', { staffId, pin });
    if (identity) login(identity);
  };

  const switchTab = (tab: 'student' | 'security') => {
    setActiveTab(tab);
    setError('');
  };

  const errorMessage = error && (
    <p role="alert" className="text-sm text-red-700 font-medium bg-red-50 border border-red-200 rounded-xl px-4 py-3">{error}</p>
  );

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md">
        {/* Header / Branding */}
        <div className="text-center mb-8 flex flex-col items-center gap-4">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 shadow-lg">
            <ShieldCheck size={32} className="text-emerald-400" />
          </div>
          <div>
            <h1 className="text-3xl font-bold text-slate-900 tracking-tight mb-2">CampusTrace</h1>
            <div className="inline-flex items-center gap-1.5 bg-emerald-100 border border-emerald-200 px-3 py-1 rounded-full">
              <Building size={14} className="text-emerald-700" />
              <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Verified Institution Portal</span>
            </div>
          </div>
        </div>

        {/* Main Card */}
        <div className="bg-white rounded-xl shadow-lg overflow-hidden border border-slate-200 flex flex-col">
          {showPinHelp ? (
            <div className="p-8 flex flex-col gap-6 animate-in fade-in duration-300">
              <div className="text-center space-y-2">
                <h2 className="text-xl font-bold text-slate-900">Enterprise Credential Recovery</h2>
                <p className="text-sm text-slate-500">Administrative access requires manual verification.</p>
              </div>

              <div className="bg-red-50 border border-red-200 p-5 rounded-xl flex flex-col items-center text-center gap-3">
                <ShieldAlert size={32} className="text-red-600" />
                <p className="text-sm text-red-900 font-medium leading-relaxed">
                  Security accounts are provisioned centrally. Please contact the Chief Security Officer (CSO) or Campus IT Desk at Extension 404 to request a master credential reset.
                </p>
                <a href="tel:404" className="mt-2 inline-flex items-center gap-2 bg-red-100 text-red-800 px-4 py-2 rounded-lg font-bold text-sm hover:bg-red-200 transition-colors">
                  <PhoneCall size={16} /> Call Ext. 404
                </a>
              </div>

              <button
                onClick={() => setShowPinHelp(false)}
                className="w-full bg-white text-slate-700 font-bold text-sm py-3 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors mt-2"
              >
                Return to Login
              </button>
            </div>
          ) : (
            <>
              {/* Tabs */}
              <div className="flex border-b border-slate-200 bg-slate-50">
                <button
                  onClick={() => switchTab('student')}
                  className={`flex-1 py-4 text-sm font-bold uppercase tracking-wider transition-colors ${
                    activeTab === 'student' 
                      ? 'bg-white text-slate-900 border-b-2 border-slate-900' 
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
                  }`}
                >
                  Student Portal
                </button>
                <button
                  onClick={() => switchTab('security')}
                  className={`flex-1 py-4 text-sm font-bold uppercase tracking-wider transition-colors ${
                    activeTab === 'security' 
                      ? 'bg-white text-slate-900 border-b-2 border-slate-900' 
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700'
                  }`}
                >
                  Security / Admin
                </button>
              </div>

              <div className="p-8 flex flex-col gap-6">
                {activeTab === 'student' ? (
                  <form onSubmit={handleStudentSubmit} className="flex flex-col gap-6 animate-in fade-in duration-300">
                    <div className="flex flex-col gap-2">
                      <label htmlFor="studentEmail" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Institutional Email</label>
                      <div className="flex bg-white border border-slate-300 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-slate-900 focus-within:border-transparent shadow-inner transition-shadow">
                        <input 
                          id="studentEmail"
                          type="text" 
                          value={studentEmailPrefix}
                          onChange={(e) => setStudentEmailPrefix(e.target.value)}
                          disabled={codeSent}
                          autoCapitalize="none"
                          placeholder="12345678.dit"
                          className="flex-1 px-4 py-3 outline-none text-slate-900 font-mono text-base min-w-0 disabled:text-slate-500"
                        />
                        <div className="bg-slate-100 px-4 py-3 text-slate-500 border-l border-slate-300 select-none font-mono text-sm sm:text-base flex items-center justify-center whitespace-nowrap">
                          @dypvp.edu.in
                        </div>
                      </div>
                    </div>

                    {codeSent && (
                      <div className="flex flex-col gap-2">
                        <label htmlFor="loginCode" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">6-Digit Code</label>
                        <input 
                          id="loginCode"
                          type="text" 
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          autoFocus
                          maxLength={6}
                          value={code}
                          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                          className="w-full bg-white border border-slate-300 rounded-xl px-4 py-3 outline-none focus:ring-2 focus:ring-slate-900 focus:border-transparent shadow-inner font-mono text-lg tracking-[0.2em] transition-shadow text-center"
                        />
                        <div className="flex items-center justify-between gap-3 mt-1">
                          <p className="text-sm text-slate-500">Check your email. The code lasts 10 minutes.</p>
                          <button 
                            type="button"
                            onClick={() => { setCodeSent(false); setCode(''); setError(''); }}
                            className="text-sm text-slate-500 hover:text-blue-500 transition-colors font-medium whitespace-nowrap"
                          >
                            Start again
                          </button>
                        </div>
                      </div>
                    )}

                    {errorMessage}

                    <button
                      type="submit"
                      disabled={isBusy || (codeSent ? code.length !== 6 : !studentEmailPrefix.trim())}
                      className="w-full bg-slate-900 text-white font-bold text-lg py-4 rounded-xl shadow-md hover:bg-slate-800 active:bg-black transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed mt-2"
                    >
                      {codeSent ? 'Log In' : 'Email Me a Code'} <ArrowRight size={20} />
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleSecuritySubmit} className="flex flex-col gap-6 animate-in fade-in duration-300">
                    <div className="bg-red-50 p-4 rounded-xl border border-red-100 flex items-start gap-3">
                      <ShieldAlert size={24} className="text-red-600 shrink-0" />
                      <div>
                        <h3 className="text-sm font-bold text-red-900 uppercase tracking-wider">Restricted Access</h3>
                        <p className="text-xs text-red-700 font-medium mt-1">
                          Unauthorized access attempts are logged and reported to campus administration.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col gap-4">
                      <div className="flex flex-col gap-2">
                        <label htmlFor="staffId" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                          Staff ID
                        </label>
                        <input
                          id="staffId"
                          type="text"
                          required
                          value={staffId}
                          onChange={(e) => setStaffId(e.target.value)}
                          className="w-full bg-white border border-slate-300 text-slate-900 text-lg rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-transparent font-mono shadow-inner transition-shadow"
                          placeholder="SEC-001"
                        />
                      </div>
                      
                      <div className="flex flex-col gap-2">
                        <label htmlFor="pin" className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                          Secure Access PIN / Password
                        </label>
                        <div className="relative">
                          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                            <Lock size={18} className="text-slate-400" />
                          </div>
                          <input
                            id="pin"
                            type={showSecurityPassword ? "text" : "password"}
                            required
                            value={pin}
                            onChange={(e) => setPin(e.target.value)}
                            className="w-full bg-white border border-slate-300 text-slate-900 text-2xl tracking-[0.3em] rounded-xl pl-12 pr-12 py-3 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-transparent font-mono shadow-inner transition-shadow"
                            placeholder="••••••"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSecurityPassword(!showSecurityPassword)}
                            className="absolute inset-y-0 right-0 pr-4 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                          >
                            {showSecurityPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                          </button>
                        </div>
                        <div className="flex justify-end mt-1">
                          <button 
                            type="button"
                            onClick={() => setShowPinHelp(true)}
                            className="text-sm text-slate-500 hover:text-blue-500 transition-colors font-medium"
                          >
                            Forgot Staff PIN?
                          </button>
                        </div>
                      </div>
                    </div>

                    {errorMessage}

                    <button
                      type="submit"
                      disabled={isBusy || !staffId || !pin}
                      className="w-full bg-slate-900 text-white font-bold text-lg py-4 rounded-xl shadow-md hover:bg-slate-800 active:bg-black transition-colors flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed mt-2"
                    >
                      <ShieldCheck size={22} />
                      Authenticate
                    </button>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
        
        <div className="mt-8 text-center">
          <p className="text-xs text-slate-500 font-medium">
            Dr. D.Y. Patil Institute of Technology<br/>
            CampusTrace Core System v2.5.0
          </p>
        </div>
      </div>
    </div>
  );
}
