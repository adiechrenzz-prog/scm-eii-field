import { useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import logoSinerco from '../assets/logo_sinerco.png';
import { signInWithGoogle } from '../services/authService';
import { PWAInstallButton } from '../components/PWAInstallButton';

export function AuthPage() {
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setErrorMessage(null);
    setIsLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-b from-[#F1F6FD] to-[#E5EFFC] p-5">
      {/* Subtle Top Hero Accent */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-56 rounded-b-[48px] bg-gradient-to-br from-[#1554B5] via-[#2573E8] to-[#0E9F8B] opacity-90" />

      <div className="relative z-10 w-full max-w-md rounded-[28px] border border-[#D5E2F4] bg-white/95 p-8 text-center shadow-2xl backdrop-blur-sm">
        <div className="mx-auto inline-flex rounded-2xl bg-white p-2">
          <img
            src={logoSinerco}
            alt="Logo Sinerco"
            className="h-14 w-auto object-contain"
          />
        </div>

        <div className="mx-auto my-5 h-px w-16 bg-[#D5E2F4]" />

        <span className="inline-block rounded-full border border-[#D6E6FF] bg-[#EAF2FF] px-4 py-1.5 text-xs font-bold tracking-wider text-[#1554B5]">
          SCM dan EII Departemen • V1.0
        </span>

        <h1 className="mt-3.5 text-xl font-extrabold tracking-wide text-[#1554B5]">
          SCM &amp; EII Field
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-[#526684]">
          Masuk menggunakan akun Google yang sama dengan aplikasi Android E&amp;I Team Anda untuk akses data real-time.
        </p>

        {errorMessage && (
          <div className="mt-4 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] p-3 text-left text-xs font-medium text-[#E11D48]">
            {errorMessage}
          </div>
        )}

        <button
          type="button"
          disabled={isLoading}
          onClick={handleGoogleLogin}
          className="mt-7 flex w-full items-center justify-center gap-3 rounded-2xl bg-[#1554B5] px-5 py-3.5 text-sm font-bold text-white shadow-md transition hover:bg-[#2573E8] disabled:opacity-60"
        >
          {isLoading ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#FFFFFF"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81"
              />
            </svg>
          )}
          {isLoading ? 'Menghubungkan Akun Google...' : 'Masuk dengan Google'}
        </button>

        <div className="mt-4 flex justify-center">
          <PWAInstallButton className="w-full" />
        </div>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-[#7D90AC]">
          <ShieldCheck className="h-4 w-4 text-[#0E9F8B]" />
          <span>Terhubung langsung ke Firebase Firestore Android</span>
        </div>
      </div>
    </div>
  );
}
