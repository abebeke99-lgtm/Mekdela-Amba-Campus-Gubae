import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './services/api.js';

const BrandingContext = createContext(null);
const DEFAULT_LOGO = '/favicon.svg';

export function BrandingProvider({ children }) {
  const [logoUrl, setLogoUrl] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    api.publicLogo(controller.signal)
      .then((settings) => {
        if (!controller.signal.aborted) setLogoUrl(settings.logoUrl || null);
      })
      .catch((error) => {
        if (error?.name !== 'AbortError') {
          console.error('Unable to load public site branding.', error);
        }
      });
    return () => controller.abort();
  }, []);

  const updateLogoUrl = useCallback((value) => setLogoUrl(value || null), []);
  const value = useMemo(() => ({
    logoUrl,
    logoSrc: logoUrl ? api.assetUrl(logoUrl) : DEFAULT_LOGO,
    setLogoUrl: updateLogoUrl,
  }), [logoUrl, updateLogoUrl]);

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>;
}

export function useBranding() {
  const branding = useContext(BrandingContext);
  if (!branding) throw new Error('useBranding must be used within BrandingProvider.');
  return branding;
}
