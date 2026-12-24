import React, { useState } from 'react';
import { Activity, Cloud, Loader2 } from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

interface CloudAuthGateProps {
  loading?: boolean;
  loadingLabel?: string;
  errorMessage?: string;
  errorCode?: string;
  onRetry?: () => void;
  onSignOut?: () => void;
}

function mapAuthError(err: unknown): { message: string; code: string } {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return {
        message: 'A janela de login foi fechada antes de concluir. Tente novamente.',
        code,
      };
    case 'auth/popup-blocked':
      return {
        message:
          'O navegador bloqueou a janela de login do Google. Permita pop-ups para este site (ou abra o app em uma nova aba) e tente novamente.',
        code,
      };
    case 'auth/unauthorized-domain':
      return {
        message:
          'Este endereço ainda não está autorizado para login com Google no Firebase. Abra pelo link oficial do app ou autorize este domínio no console do Firebase.',
        code,
      };
    case 'auth/operation-not-allowed':
      return {
        message:
          'O login com Google não está ativado neste projeto Firebase. Ative o provedor Google em Authentication.',
        code,
      };
    case 'auth/network-request-failed':
      return {
        message: 'Sem conexão com o servidor de login. Verifique sua internet e tente novamente.',
        code,
      };
    case 'auth/web-storage-unsupported':
      return {
        message:
          'O navegador bloqueou o armazenamento necessário para o login. Desative o bloqueio de cookies de terceiros ou abra o app em uma nova aba.',
        code,
      };
    default:
      return {
        message: 'Não foi possível entrar com o Google agora. Tente novamente.',
        code,
      };
  }
}

export const CloudAuthGate: React.FC<CloudAuthGateProps> = ({
  loading = false,
  loadingLabel = 'Conectando...',
  errorMessage = '',
  errorCode = '',
  onRetry,
  onSignOut,
}) => {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState('');
  const [localErrorCode, setLocalErrorCode] = useState('');

  const handleSignIn = async () => {
    setError('');
    setLocalErrorCode('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Google Sign-In error:', err);
      const mapped = mapAuthError(err);
      setError(mapped.message);
      setLocalErrorCode(mapped.code);
    } finally {
      setSigningIn(false);
    }
  };

  const displayError = errorMessage || error;
  const displayCode = errorCode || localErrorCode;

  return (
    <div className="flex h-dvh w-screen items-center justify-center bg-[#f4f6f9] p-4 text-slate-900">
      <div className="surface-card w-full max-w-md rounded-2xl p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 shadow-sm ring-1 ring-white/15">
            <Activity className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">
              Apontamento PCP
            </h1>
            <p className="text-xs text-slate-500">Controle de produção na nuvem</p>
          </div>
        </div>

        <div className="mt-6 rounded-xl bg-slate-50 px-4 py-3.5 text-sm leading-relaxed text-slate-600">
          <div className="mb-1 flex items-center gap-2 font-medium text-slate-800">
            <Cloud className="h-4 w-4 text-blue-600" />
            Seus dados salvos com segurança
          </div>
          Entre com sua conta Google para manter suas ordens, apontamentos, máquinas e horários
          sempre salvos na nuvem — em qualquer computador, celular ou link.
        </div>

        {displayError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700">
            <div>{displayError}</div>
            {displayCode && (
              <div className="mt-1 font-mono text-[10px] text-red-600/80">
                Código: {displayCode}
              </div>
            )}
          </div>
        )}

        {onRetry && errorMessage ? (
          <div className="mt-6 space-y-2">
            <button
              type="button"
              onClick={onRetry}
              disabled={loading}
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-blue-600 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {loadingLabel}
                </>
              ) : (
                'Tentar novamente'
              )}
            </button>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                disabled={loading}
                className="flex w-full items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Trocar conta Google
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={handleSignIn}
            disabled={loading || signingIn}
            className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading || signingIn ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {loadingLabel}
              </>
            ) : (
              <>
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Entrar com Google
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
};
