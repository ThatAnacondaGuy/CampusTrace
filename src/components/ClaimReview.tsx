import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle, ClipboardCheck, KeyRound, Lock, User, XCircle } from 'lucide-react';
import { CATEGORY_LABELS } from '../categories';

interface ReviewClaim {
  id: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'COLLECTED';
  claimant: string;
  answer: string;
  submittedAt: string;
  decidedBy?: string;
  decidedAt?: string;
  handedOverBy?: string;
  handedOverAt?: string;
  item: { id: string; category: string; tags: string[]; secretKey?: string; foundAt: string; hasImage: boolean };
}

const when = (date?: string) => (date ? new Date(date).toLocaleString() : '');

/** Security staff compare each answer with the finder's secret and decide. */
export default function ClaimReview() {
  const [claims, setClaims] = useState<ReviewClaim[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = async () => {
    try {
      const res = await fetch('/api/review');
      if (!res.ok) throw new Error();
      setClaims(await res.json());
    } catch {
      setError('Claims could not be loaded. Check the server and try again.');
    }
  };

  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, []);

  const send = async (claimId: string, action: 'decision' | 'handover', body: object) => {
    setBusy(claimId);
    setError('');
    try {
      const res = await fetch(`/api/review/${claimId}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) setError((await res.json().catch(() => null))?.error || 'That did not work. Try again.');
      await load();
    } catch {
      setError('The server could not be reached. Nothing was changed.');
    } finally {
      setBusy('');
    }
  };

  const withStatus = (...statuses: ReviewClaim['status'][]) => (claims || []).filter((c) => statuses.includes(c.status));
  const pending = withStatus('PENDING').reverse(); // Oldest first
  const approved = withStatus('APPROVED');
  const closed = withStatus('REJECTED', 'COLLECTED');

  return (
    <div className="min-h-screen bg-slate-900 text-slate-200 font-sans pb-24">
      <header className="bg-slate-950 text-white px-5 py-6 border-b border-slate-800 flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <ClipboardCheck className="text-emerald-500" />
            Claims
          </h1>
          <p className="text-slate-400 text-sm mt-1">You decide who gets an item back.</p>
        </div>
        <span className="text-sm font-bold text-emerald-400 bg-emerald-950/50 border border-emerald-800/50 px-3 py-1 rounded-sm whitespace-nowrap">
          {pending.length} waiting
        </span>
      </header>

      <main className="p-5 max-w-3xl mx-auto space-y-8">
        {error && (
          <p role="alert" className="bg-red-950/60 border border-red-800/60 text-red-200 text-sm font-medium p-4 rounded-sm flex gap-2">
            <AlertTriangle size={18} className="flex-shrink-0" /> {error}
          </p>
        )}

        <section className="space-y-4">
          <h2 className="text-sm font-bold text-slate-300">Waiting for a decision</h2>
          {claims && pending.length === 0 && <p className="text-sm text-slate-400">No claims are waiting.</p>}
          {pending.map((claim) => (
            <article key={claim.id} className="bg-slate-950 border border-slate-800 rounded-sm overflow-hidden">
              <ItemPhoto claim={claim} />
              <div className="p-4 space-y-4">
                <ClaimHeading claim={claim} />
                <div className="grid sm:grid-cols-2 gap-3">
                  <Statement icon={<Lock size={14} />} label="Finder's secret" text={claim.item.secretKey || 'The finder left no secret.'} />
                  <Statement icon={<User size={14} />} label="Student's answer" text={claim.answer} />
                </div>
                <p className="text-xs text-slate-400">Does the answer prove they know this item? If you are not sure, reject it and ask them to come to the desk.</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => send(claim.id, 'decision', { decision: 'REJECT' })}
                    disabled={busy !== ''}
                    className="py-3 bg-red-950/50 text-red-300 border border-red-900/60 font-bold rounded-sm hover:bg-red-900/50 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    <XCircle size={18} /> Reject
                  </button>
                  <button
                    onClick={() => send(claim.id, 'decision', { decision: 'APPROVE' })}
                    disabled={busy !== ''}
                    className="py-3 bg-emerald-700 text-white font-bold rounded-sm hover:bg-emerald-600 disabled:opacity-50 flex items-center justify-center gap-2"
                  >
                    <CheckCircle size={18} /> Approve
                  </button>
                </div>
              </div>
            </article>
          ))}
        </section>

        <section className="space-y-4">
          <h2 className="text-sm font-bold text-slate-300">Approved, waiting for pickup</h2>
          {claims && approved.length === 0 && <p className="text-sm text-slate-400">Nothing is waiting for pickup.</p>}
          {approved.map((claim) => (
            <div key={claim.id}>
              <Handover
                claim={claim}
                busy={busy !== ''}
                onHandOver={(pickupCode) => send(claim.id, 'handover', { pickupCode })}
                onReject={() => send(claim.id, 'decision', { decision: 'REJECT' })}
              />
            </div>
          ))}
        </section>

        {closed.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-bold text-slate-300">Closed</h2>
            <ul className="bg-slate-950 border border-slate-800 rounded-sm divide-y divide-slate-800">
              {closed.map((claim) => (
                <li key={claim.id} className="p-4 text-sm">
                  <p className="font-bold text-slate-200 break-all">
                    {CATEGORY_LABELS[claim.item.category] || 'Other'} · {claim.claimant}
                  </p>
                  <p className={claim.status === 'COLLECTED' ? 'text-emerald-400' : 'text-red-300'}>
                    {claim.status === 'COLLECTED'
                      ? `Handed over by ${claim.handedOverBy}, ${when(claim.handedOverAt)}`
                      : `Rejected by ${claim.decidedBy}, ${when(claim.decidedAt)}`}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}

function ItemPhoto({ claim }: { claim: ReviewClaim }) {
  if (!claim.item.hasImage) return null;
  return <img src={`/api/claims/${claim.item.id}/image`} alt="The found item" className="w-full h-64 object-contain bg-black" />;
}

function ClaimHeading({ claim }: { claim: ReviewClaim }) {
  return (
    <div>
      <h3 className="font-bold text-slate-100 break-all">{claim.claimant}</h3>
      <p className="text-xs text-slate-400 mt-1">
        {CATEGORY_LABELS[claim.item.category] || 'Other'} found {when(claim.item.foundAt)} · claimed {when(claim.submittedAt)}
      </p>
    </div>
  );
}

function Statement({ icon, label, text }: { icon: React.ReactNode; label: string; text: string }) {
  return (
    <div className="bg-slate-900 border border-slate-700 rounded-sm p-3">
      <p className="text-xs font-bold text-slate-400 flex items-center gap-1.5 mb-1.5">{icon} {label}</p>
      <p className="text-sm text-slate-100 whitespace-pre-wrap break-words">{text}</p>
    </div>
  );
}

function Handover({ claim, busy, onHandOver, onReject }: {
  claim: ReviewClaim;
  busy: boolean;
  onHandOver: (pickupCode: string) => void;
  onReject: () => void;
}) {
  const [code, setCode] = useState('');
  const [idChecked, setIdChecked] = useState(false);

  return (
    <article className="bg-slate-950 border border-slate-800 rounded-sm p-4 space-y-4">
      <ClaimHeading claim={claim} />
      <p className="text-xs text-slate-400">Approved by {claim.decidedBy}, {when(claim.decidedAt)}</p>
      <label className="flex items-start gap-3 text-sm text-slate-200 cursor-pointer">
        <input type="checkbox" checked={idChecked} onChange={(e) => setIdChecked(e.target.checked)} className="mt-0.5 w-5 h-5 accent-emerald-600" />
        I checked the student's ID card and it matches {claim.claimant}.
      </label>
      <form
        className="flex flex-col sm:flex-row gap-3"
        onSubmit={(e) => { e.preventDefault(); onHandOver(code); }}
      >
        <label className="flex-1 relative">
          <span className="sr-only">Student's pickup code</span>
          <KeyRound size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Student's pickup code"
            autoComplete="off"
            maxLength={12}
            className="w-full pl-10 pr-4 py-3 bg-slate-900 border border-slate-700 rounded-sm uppercase placeholder:normal-case font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
          />
        </label>
        <button
          type="submit"
          disabled={busy || !idChecked || !code.trim()}
          className="px-5 py-3 bg-emerald-700 text-white font-bold rounded-sm hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Hand Over
        </button>
      </form>
      <button onClick={onReject} disabled={busy} className="text-sm font-bold text-red-300 hover:text-red-200 disabled:opacity-50">
        ID does not match: cancel this approval
      </button>
    </article>
  );
}
