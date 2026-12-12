import { useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { api, type Session } from '../../lib/portal';
import { Navbar } from './Navbar';
import { HeroShowcase } from './HeroShowcase';
import { FeaturesBento } from './FeaturesBento';
import { WorkflowSection } from './WorkflowSection';
import { TrustAndPricingSection } from './TrustAndPricingSection';
import { BottomCtaAndAuth } from './BottomCtaAndAuth';
import { Footer } from './Footer';

export function LandingPage({
  onLogin,
  initialError,
}: {
  onLogin: (session: Session) => void;
  initialError: string;
}) {
  const [canRegister, setCanRegister] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [accessError, setAccessError] = useState(initialError);
  const usernameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    api<{ canRegister: boolean }>('/access')
      .then((result) => {
        if (active) setCanRegister(result.canRegister);
      })
      .catch((err) => {
        if (active && !initialError) setAccessError(String(err));
      });
    return () => {
      active = false;
    };
  }, [initialError]);

  function openPortal(mode: 'login' | 'register' = 'login') {
    setAuthMode(mode === 'register' && canRegister ? 'register' : 'login');
    const accessSection = document.getElementById('access');
    accessSection?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      usernameInputRef.current?.focus({ preventScroll: true });
    }, 420);
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="sc-landing">
        <Navbar onOpenPortal={openPortal} />
        <main>
          <HeroShowcase canRegister={canRegister} onStartWorkspace={openPortal} />
          <FeaturesBento />
          <WorkflowSection />
          <TrustAndPricingSection />
          <BottomCtaAndAuth
            canRegister={canRegister}
            authMode={authMode}
            onAuthModeChange={setAuthMode}
            onLogin={onLogin}
            initialError={accessError}
            usernameInputRef={usernameInputRef}
          />
        </main>
        <Footer onOpenPortal={() => openPortal('login')} />
      </div>
    </MotionConfig>
  );
}
