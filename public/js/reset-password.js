'use strict';

// Reset-password page logic. Lives in an external file because the app CSP is
// script-src 'self' (no inline scripts) — the previous inline version never
// executed, leaving the page dead (2026-12 audit M8). Also fixed here:
// data.username rendered via textContent (no innerHTML), the 12-character
// password policy mirrored from src/services/auth.js, and inline error
// messages instead of window.alert.
(function () {
  const MIN_PASSWORD_LENGTH = 12;
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token');
  const isInvite = params.get('invite') === '1';
  // Keep the bearer token in memory, out of subsequent history/referrer URLs.
  if (token) window.history.replaceState(null, '', window.location.pathname);

  // Detect language from referrer cookie or browser
  const lang = (document.cookie.match(/dd_lang=(\w+)/) || [])[1]
    || (navigator.language.startsWith('ro') ? 'ro' : 'en');
  const isRo = lang === 'ro';

  const t = {
    loading: isRo ? 'Se valideaza token-ul...' : 'Validating token...',
    invalidToken: isRo ? 'Token invalid sau expirat. Solicitati un nou link.' : 'Invalid or expired token. Please request a new link.',
    resetTitle: isRo ? 'Reseteaza Parola' : 'Reset Password',
    inviteTitle: isRo ? 'Seteaza Parola' : 'Set Your Password',
    resetInfo: isRo ? 'Seteaza o parola noua pentru utilizatorul:' : 'Set a new password for user:',
    inviteInfo: isRo ? 'Bine ai venit! Seteaza parola pentru contul tau:' : 'Welcome! Set the password for your account:',
    newPw: isRo ? 'Parola noua' : 'New Password',
    confirmPw: isRo ? 'Confirma parola' : 'Confirm Password',
    submitReset: isRo ? 'Reseteaza Parola' : 'Reset Password',
    submitInvite: isRo ? 'Seteaza Parola' : 'Set Password',
    mismatch: isRo ? 'Parolele nu se potrivesc' : 'Passwords do not match',
    tooShort: isRo
      ? `Parola trebuie sa aiba cel putin ${MIN_PASSWORD_LENGTH} caractere`
      : `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    successReset: isRo ? 'Parola a fost resetata cu succes!' : 'Password has been reset successfully!',
    successInvite: isRo ? 'Parola a fost setata cu succes! Acum te poti autentifica.' : 'Password set successfully! You can now log in.',
    backToLogin: isRo ? 'Inapoi la autentificare' : 'Back to login',
    saving: isRo ? 'Se salveaza...' : 'Saving...',
    error: isRo ? 'Eroare' : 'Error',
  };

  const el = (id) => document.getElementById(id);
  el('loading-text').textContent = t.loading;
  el('back-login-err').textContent = t.backToLogin;
  el('back-login-ok').textContent = t.backToLogin;

  function showState(id) {
    ['loading-state', 'error-state', 'reset-form-state', 'success-state'].forEach((s) => {
      el(s).classList.toggle('hidden', s !== id);
    });
  }

  function showFormError(message) {
    const box = el('form-error');
    box.textContent = message;
    box.classList.toggle('hidden', !message);
  }

  if (!token) {
    el('error-msg').textContent = t.invalidToken;
    showState('error-state');
    return;
  }

  fetch('/api/auth/validate-reset-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  })
    .then((r) => r.json())
    .then((data) => {
      if (!data.valid) {
        el('error-msg').textContent = t.invalidToken;
        showState('error-state');
        return;
      }

      const actualInvite = data.type === 'invite' || isInvite;

      el('form-title').textContent = actualInvite ? t.inviteTitle : t.resetTitle;
      // Username is rendered as text + a styled badge — never through innerHTML.
      const info = el('user-info-msg');
      info.textContent = `${actualInvite ? t.inviteInfo : t.resetInfo} `;
      const badge = document.createElement('span');
      badge.className = 'user-badge';
      badge.textContent = String(data.username || '');
      info.appendChild(badge);
      el('lbl-new-pw').textContent = t.newPw;
      el('lbl-confirm-pw').textContent = t.confirmPw;
      el('submit-btn').textContent = actualInvite ? t.submitInvite : t.submitReset;
      showState('reset-form-state');

      el('reset-form').addEventListener('submit', function (e) {
        e.preventDefault();
        showFormError('');
        const pw = el('new-password').value;
        const confirm = el('confirm-password').value;

        if (pw !== confirm) { showFormError(t.mismatch); return; }
        if (pw.length < MIN_PASSWORD_LENGTH) { showFormError(t.tooShort); return; }

        const btn = el('submit-btn');
        btn.disabled = true;
        btn.textContent = '';
        const spin = document.createElement('span');
        spin.className = 'spinner';
        btn.appendChild(spin);
        btn.appendChild(document.createTextNode(' ' + t.saving));

        fetch('/api/auth/reset-password-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, newPassword: pw }),
        })
          .then((r) => r.json())
          .then((res) => {
            if (res.ok) {
              el('success-msg').textContent = actualInvite ? t.successInvite : t.successReset;
              showState('success-state');
            } else {
              btn.disabled = false;
              btn.textContent = actualInvite ? t.submitInvite : t.submitReset;
              showFormError(res.error || t.error);
            }
          })
          .catch(() => {
            btn.disabled = false;
            btn.textContent = actualInvite ? t.submitInvite : t.submitReset;
            showFormError(t.error);
          });
      });
    })
    .catch(() => {
      el('error-msg').textContent = t.invalidToken;
      showState('error-state');
    });
})();
