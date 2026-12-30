import React, { useState } from 'react';
import { Shield, Lock, Loader2, Clock, X } from 'lucide-react';

interface Props {
  assetId: string;
  initialAnswer?: string;
  onClose: () => void;
  onViewClaims: () => void;
}

export default function ClaimVerificationModal({ assetId, initialAnswer = '', onClose, onViewClaims }: Props) {
  const [answer, setAnswer] = useState(initialAnswer);
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setError('');
    try {
      const res = await fetch(`/api/claims/${assetId}/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer })
      });
      if (res.ok) setIsSent(true);
      else setError((await res.json().catch(() => null))?.error || 'Your claim could not be sent. Try again.');
    } catch {
      setError('The server could not be reached. Your claim was not sent.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/80 backdrop-blur-sm flex items-center justify-center p-4 font-sans animate-in fade-in duration-200">
      <div role="dialog" aria-modal="true" aria-label="Claim this item" className="bg-white w-full max-w-md rounded-md shadow-2xl overflow-hidden flex flex-col border border-slate-200">
        <div className="bg-slate-900 text-white p-5 flex items-center gap-3">
          <Shield className="text-indigo-400" size={24} />
          <h2 className="text-lg font-bold tracking-wide">Claim This Item</h2>
          <button
            onClick={onClose}
            disabled={isSending}
            aria-label="Close"
            className="ml-auto text-slate-400 hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <X size={20} />
          </button>
        </div>

        {isSent ? (
          <div className="p-6 py-8 flex flex-col items-center text-center space-y-4">
            <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center">
              <Clock size={32} className="text-amber-600" />
            </div>
            <h3 className="text-xl font-bold text-slate-900">Sent to Security Staff</h3>
            <p className="text-sm text-slate-600 font-medium max-w-[300px]">
              They will compare your answer with what the finder wrote. If they approve it, your pickup code appears in My Claims.
            </p>
            <button
              onClick={onViewClaims}
              className="w-full py-4 bg-slate-900 text-white font-bold rounded-md hover:bg-slate-800 transition-colors text-sm"
            >
              See My Claims
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <label htmlFor="claimAnswer" className="block text-sm text-slate-700 font-medium leading-relaxed">
              Describe something about this item that only its owner would know, such as a mark, a sticker or what is inside.
            </label>
            <textarea
              id="claimAnswer"
              rows={4}
              maxLength={1000}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              placeholder="e.g., There is a faded Batman sticker on the bottom left, and a deep scratch near the camera."
              className="w-full border-2 border-slate-300 rounded-md p-4 text-slate-900 text-sm focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-600 resize-none transition-colors font-medium"
              disabled={isSending}
            />
            <p className="text-xs font-medium text-slate-600 flex items-start gap-1.5">
              <Lock size={14} className="flex-shrink-0 mt-0.5" />
              <span>Security staff read your answer and decide. You can claim each item only once, so be specific.</span>
            </p>
            {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
            <div className="flex flex-col gap-3">
              <button
                type="submit"
                disabled={isSending || !answer.trim()}
                className="w-full py-4 bg-indigo-700 text-white font-bold rounded-md hover:bg-indigo-800 transition-colors disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center gap-2 text-sm shadow-sm"
              >
                {isSending ? <><Loader2 size={18} className="animate-spin" /> Sending...</> : 'Send Claim to Security'}
              </button>
              <button
                type="button"
                onClick={onClose}
                disabled={isSending}
                className="w-full py-3 bg-slate-100 text-slate-700 font-bold rounded-md hover:bg-slate-200 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
