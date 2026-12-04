import { useEffect, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { StartupFalcon } from './StartupFalcon';

/** One stable startup view for both authentication verification and account loading. */
export function StartupLoading({ onRetry, onSignOut }: {
  onRetry: () => void;
  onSignOut: () => void;
}) {
  const [slow, setSlow] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 15000);
    return () => window.clearTimeout(timer);
  }, [retryCount]);
  return (
    <main dir="rtl" className="relative isolate flex min-h-screen min-h-[100dvh] w-full flex-col items-center justify-center overflow-hidden bg-[#06281F] px-6 text-white font-['Cairo',sans-serif]"
      style={{backgroundImage:'radial-gradient(ellipse at 50% 42%, #175142 0%, #06281F 53%, #031b15 100%)'}}>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[#D4AF37]/60 to-transparent" aria-hidden="true"/>
      <div className="flex w-full max-w-[280px] flex-col items-center gap-5 text-center">
        <StartupFalcon />
        <div dir="ltr" className="text-[34px] font-black leading-tight tracking-wide text-[#F1D78C]">TotiChat</div>
        <div role="status" aria-live="polite" className="flex flex-col items-center gap-3">
          <LoaderCircle className="h-7 w-7 animate-spin text-[#D4AF37] motion-reduce:animate-none" aria-hidden="true"/>
          <p className="text-sm font-medium text-[#E6EDE9]">جارٍ تجهيز التطبيق...</p>
        </div>
        {slow && <div className="flex flex-col items-center gap-2 text-xs text-[#C5D5CD]">
          <p>استغرق تجهيز الحساب وقتاً أطول من المعتاد.</p>
          <button type="button" className="rounded-lg border border-[#D4AF37]/50 px-5 py-2 text-[#F1D78C]" onClick={()=>{setSlow(false);setRetryCount(value=>value+1);onRetry();}}>إعادة المحاولة</button>
          <button type="button" className="px-3 py-2 text-[#C5D5CD]" onClick={onSignOut}>تسجيل الخروج</button>
        </div>}
      </div>
    </main>
  );
}
