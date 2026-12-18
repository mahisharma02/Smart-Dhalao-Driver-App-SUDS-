// The route selects a backend for the lifetime of the document, not the email.
export const isDemoMode = typeof window !== 'undefined' && /^\/demo(?:\/|$)/.test(window.location.pathname)
export const demoNamespace = isDemoMode ? 'demo-' + Date.now() + '-' : ''
