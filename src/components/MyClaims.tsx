import React, { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle, Clock, RefreshCw, XCircle } from 'lucide-react';
import { CATEGORY_LABELS } from '../categories';
import PickupTicket from './PickupTicket';

interface MyClaim {
  id: string;
  category?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'COLLECTED';
  answer: string;
  submittedAt: string;
  pickupCode?: string;
}

const STATUS = {
  PENDING: { label: 'Waiting for security staff', icon: Clock, style: 'text-amber-700 bg-amber-50 border-amber-200' },
  APPROVED: { label: 'Approved: ready for pickup', icon: CheckCircle, style: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  REJECTED: { label: 'Rejected: ask at the security desk', icon: XCircle, style: 'text-red-700 bg-red-50 border-red-200' },
  COLLECTED: { label: 'Collected', icon: CheckCircle, style: 'text-slate-700 bg-slate-100 border-slate-200' },
};

export default function MyClaims({ onBack }: { onBack: () => void }) {
  const [claims, setClaims] = useState<MyClaim[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [ticket, setTicket] = useState<MyClaim | null>(null);

  const load = async () => {
    try {
      const res = await fetch('/api/claims/mine');
      if (!res.ok) throw new Error();
      setClaims(await res.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => { load(); }, []);

  if (ticket?.pickupCode) {
    return (
      <PickupTicket
        title={CATEGORY_LABELS[ticket.category || ''] || 'Item'}
        pickupCode={ticket.pickupCode}
        onBack={() => { setTicket(null); load(); }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans pb-24">
      <header className="bg-slate-900 text-white px-4 py-3 flex items-center gap-3">
        <button onClick={onBack} aria-label="Back" className="p-2 -ml-2 hover:bg-slate-800 rounded-full transition-colors">
          <ArrowLeft size={24} />
        </button>
        <h1 className="text-xl font-bold tracking-tight flex-1">My Claims</h1>
        <button onClick={load} aria-label="Refresh" className="p-2 hover:bg-slate-800 rounded-full transition-colors">
          <RefreshCw size={20} />
        </button>
      </header>
      <main className="p-5 max-w-md mx-auto space-y-4">
        {failed && <p role="alert" className="text-sm font-medium text-red-700">Your claims could not be loaded. Try again.</p>}
        {claims?.length === 0 && (
          <p className="text-sm text-slate-600">You have not claimed anything. Open an item in the feed to claim it.</p>
        )}
        {claims?.map((claim) => {
          const { label, icon: Icon, style } = STATUS[claim.status];
          return (
            <article key={claim.id} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <div>
                <h2 className="font-bold text-slate-900">{CATEGORY_LABELS[claim.category || ''] || 'Item'}</h2>
                <p className="text-xs text-slate-500 mt-0.5">Claimed {new Date(claim.submittedAt).toLocaleString()}</p>
              </div>
              <p className={`text-sm font-bold border rounded-xl px-3 py-2 flex items-center gap-2 ${style}`}><Icon size={16} /> {label}</p>
              <p className="text-sm text-slate-600 break-words">You wrote: {claim.answer}</p>
              {claim.pickupCode && (
                <button onClick={() => setTicket(claim)} className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl hover:bg-slate-800">
                  Show Pickup Code
                </button>
              )}
            </article>
          );
        })}
      </main>
    </div>
  );
}
