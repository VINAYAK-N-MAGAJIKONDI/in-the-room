import { ArrowRight, CheckCircle2, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { BRAND } from '../../shared/brand';
import type { TherapistProfile } from '../../shared/types';
import { loginTherapist, registerTherapist } from '../lib/api';

interface OnboardingModalProps {
  open: boolean;
  initialTab?: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: (therapist: TherapistProfile, workspaceId: string) => void;
}

const TRAINING_STAGES = [
  'Psychology / Counselling Student',
  'Clinical Intern',
  'Early-Career Therapist',
  'Practising Clinician',
];

const FOCUS_AREAS = [
  'Active listening & silence',
  'Open-ended exploration',
  'Multi-session continuity',
  'Working with resistance',
];

export function OnboardingModal({
  open,
  initialTab = 'login',
  onClose,
  onAuthenticated,
}: OnboardingModalProps) {
  const [tab, setTab] = useState<'login' | 'register'>(initialTab);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [trainingLevel, setTrainingLevel] = useState(TRAINING_STAGES[2]);
  const [focusArea, setFocusArea] = useState(FOCUS_AREAS[0]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdResult, setCreatedResult] = useState<{
    therapist: TherapistProfile;
    workspaceId: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setStep(1);
      setError(null);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await loginTherapist({ email, password });
      onAuthenticated(res.therapist, res.workspaceId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterComplete() {
    setLoading(true);
    setError(null);
    try {
      const res = await registerTherapist({
        name,
        email,
        password,
        trainingLevel,
        focusArea,
      });
      setCreatedResult(res);
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/75 px-4 py-8 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
    >
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-md border border-[#DEC0B8] bg-[#FDF8F5] p-5 text-[#1C1B19] shadow-xl sm:p-7">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-5 top-5 rounded-full p-1 text-[#57423C] hover:bg-[#F2EDE9] hover:text-[#1C1B19]"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Step Indicator */}
        {tab === 'register' && (
          <div className="font-mono-editorial mb-4 flex items-center gap-2 text-[11px] text-[#973311]">
            <span className={step === 1 ? 'font-bold underline' : 'text-[#8B716A]'}>
              01 ACCOUNT
            </span>
            <span className="text-[#DEC0B8]">·</span>
            <span className={step === 2 ? 'font-bold underline' : 'text-[#8B716A]'}>
              02 PRACTICE CONTEXT
            </span>
            <span className="text-[#DEC0B8]">·</span>
            <span className={step === 3 ? 'font-bold underline' : 'text-[#8B716A]'}>
              03 ORIENTATION
            </span>
          </div>
        )}

        {step === 1 && (
          <>
            <p className="font-mono-editorial text-[11px] uppercase tracking-widest text-[#973311]">
              {BRAND.name}
            </p>
            <h2 id="onboarding-title" className="mt-1 font-serif-editorial text-2xl text-[#1C1B19]">
              {tab === 'login' ? 'Welcome back to your workspace' : 'Create your therapist account'}
            </h2>
            <p className="mt-1.5 text-xs text-[#57423C]">
              {tab === 'login'
                ? 'Sign in to access your client sessions, transcripts, and scorecards.'
                : 'Your sessions and client memories are kept private to your account.'}
            </p>

            {/* Tabs */}
            <div className="mt-5 flex gap-2 border-b border-[#DEC0B8] pb-3">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  setError(null);
                }}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                  tab === 'login'
                    ? 'bg-[#973311] text-white'
                    : 'bg-[#F2EDE9] text-[#57423C] hover:text-[#1C1B19]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  setError(null);
                }}
                className={`rounded-full px-4 py-1.5 text-xs font-bold transition-colors ${
                  tab === 'register'
                    ? 'bg-[#973311] text-white'
                    : 'bg-[#F2EDE9] text-[#57423C] hover:text-[#1C1B19]'
                }`}
              >
                Create Account
              </button>
            </div>

            {tab === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="mt-5 space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#57423C]">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded border border-[#DEC0B8] bg-white px-3.5 py-2.5 text-sm text-[#1C1B19] focus:border-[#973311] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#57423C]">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded border border-[#DEC0B8] bg-white px-3.5 py-2.5 text-sm text-[#1C1B19] focus:border-[#973311] focus:outline-none"
                  />
                </div>
                {error && <p className="text-xs text-[#BA1A1A]">{error}</p>}
                <button
                  type="submit"
                  disabled={loading}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-[#973311] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#B84A27] disabled:opacity-60"
                >
                  {loading ? 'Signing in...' : 'Sign In'}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!name.trim() || !email.trim() || password.length < 6) {
                    setError('Please enter your name, email, and a password (6+ characters).');
                    return;
                  }
                  setError(null);
                  setStep(2);
                }}
                className="mt-5 space-y-3.5"
              >
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#57423C]">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Dr. Kavya Nair"
                    className="w-full rounded border border-[#DEC0B8] bg-white px-3.5 py-2.5 text-sm text-[#1C1B19] focus:border-[#973311] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#57423C]">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="kavya@example.com"
                    className="w-full rounded border border-[#DEC0B8] bg-white px-3.5 py-2.5 text-sm text-[#1C1B19] focus:border-[#973311] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#57423C]">
                    Password (6+ characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a password"
                    className="w-full rounded border border-[#DEC0B8] bg-white px-3.5 py-2.5 text-sm text-[#1C1B19] focus:border-[#973311] focus:outline-none"
                  />
                </div>
                {error && <p className="text-xs text-[#BA1A1A]">{error}</p>}
                <button
                  type="submit"
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-full bg-[#973311] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#B84A27]"
                >
                  Continue to Practice Context
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            )}
          </>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="font-serif-editorial text-2xl text-[#1C1B19]">
                Tailor your reflection scorecard
              </h2>
              <p className="mt-1 text-xs text-[#57423C]">
                Your training stage and focus help Gemini tailor post-session feedback—without
                altering how clients behave in the room.
              </p>
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold text-[#57423C]">
                Training Stage
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {TRAINING_STAGES.map((stage) => (
                  <button
                    key={stage}
                    type="button"
                    onClick={() => setTrainingLevel(stage)}
                    className={`rounded border px-3 py-2 text-left text-xs font-bold transition-colors ${
                      trainingLevel === stage
                        ? 'border-[#973311] bg-[#FCDCD3]/60 text-[#973311]'
                        : 'border-[#DEC0B8] bg-white text-[#57423C] hover:border-[#8B716A]'
                    }`}
                  >
                    {stage}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold text-[#57423C]">
                Primary Practice Focus
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {FOCUS_AREAS.map((area) => (
                  <button
                    key={area}
                    type="button"
                    onClick={() => setFocusArea(area)}
                    className={`rounded border px-3 py-2 text-left text-xs font-bold transition-colors ${
                      focusArea === area
                        ? 'border-[#973311] bg-[#FCDCD3]/60 text-[#973311]'
                        : 'border-[#DEC0B8] bg-white text-[#57423C] hover:border-[#8B716A]'
                    }`}
                  >
                    {area}
                  </button>
                ))}
              </div>
            </div>

            {error && <p className="text-xs text-[#BA1A1A]">{error}</p>}

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-full border border-[#DEC0B8] px-4 py-2 text-xs font-bold text-[#57423C]"
              >
                Back
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleRegisterComplete}
                className="inline-flex items-center gap-2 rounded-full bg-[#973311] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#B84A27] disabled:opacity-60"
              >
                {loading ? 'Creating account...' : 'Create Account & Continue'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {step === 3 && createdResult && (
          <div className="space-y-5">
            <div className="flex items-center gap-2.5 text-[#005C7A]">
              <CheckCircle2 className="h-5 w-5" />
              <span className="font-mono-editorial text-xs uppercase tracking-wider">
                Account Ready
              </span>
            </div>

            <h2 className="font-serif-editorial text-2xl text-[#1C1B19]">
              Welcome, {createdResult.therapist.name}
            </h2>

            <div className="space-y-3 rounded border border-[#DEC0B8] bg-white p-4 text-xs text-[#57423C]">
              <p>
                <strong className="text-[#1C1B19]">1. Listen before you start:</strong> Preview
                each client&apos;s background and pre-recorded voice intro.
              </p>
              <p>
                <strong className="text-[#1C1B19]">2. Speak naturally:</strong> Clients pause,
                hesitate, and remember what you actually discussed across sessions.
              </p>
              <p>
                <strong className="text-[#1C1B19]">3. Review & export:</strong> Inspect your
                transcript, Gemini reflection scorecard, and export a formatted PDF.
              </p>
            </div>

            <div className="flex items-start gap-2 rounded bg-[#F8F3EF] p-3 text-[11px] text-[#57423C]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#973311]" />
              <span>
                All clients are fictional AI simulations. Do not enter real patient information.
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                onAuthenticated(createdResult.therapist, createdResult.workspaceId);
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#973311] px-5 py-3 text-sm font-bold text-white hover:bg-[#B84A27]"
            >
              Enter Practice Desk
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
