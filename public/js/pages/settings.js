/* ═══════════════════════════════════════════════════
   pages/settings.js — Settings & Admin
   ═══════════════════════════════════════════════════ */
'use strict';

const SettingsPage = {
  _tab: 'profile',
  _user: null,
  _notificationTests: new Map(),
  _notificationChannelUses: { all: 'notificationUsageAll', general: 'notificationUsageGeneral', scheduled_scans: 'notificationUsageScheduled' },

  async render(container, params = {}) {
    this._user = App.user;
    this._notificationTests = new Map();
    const isAdmin = this._user?.role === 'admin';

    container.innerHTML = `
      <div class="page-header">
        <h2><i class="fas fa-cog"></i> ${i18n.t('pages.settings.title')}</h2>
        <div class="page-actions">
          <button class="prune-help-btn" id="settings-help" title="${i18n.t('pages.settings.helpTooltip')}">?</button>
        </div>
      </div>
      <div class="tabs" id="settings-tabs">
        <button class="tab active" data-tab="profile">${i18n.t('pages.settings.tabProfile')}</button>
        ${isAdmin ? `<button class="tab" data-tab="users">${i18n.t('pages.settings.tabUsers')}</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="access"><i class="fas fa-user-shield" style="margin-right:4px"></i> ${i18n.t('pages.settings.access.tab')}</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="webhooks">${i18n.t('pages.settings.tabWebhooks')}</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="registries">${i18n.t('pages.settings.registriesTitle')}</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="git-credentials"><i class="fab fa-git-alt" style="margin-right:4px"></i> Git</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="notifications"><i class="fas fa-bell" style="margin-right:4px"></i> Notifications</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="workflows"><i class="fas fa-cogs" style="margin-right:4px"></i> Workflows</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="secrets"><i class="fas fa-key" style="margin-right:4px"></i> Secrets</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="log-forwarding"><i class="fas fa-share-alt" style="margin-right:4px"></i> Log Forwarding</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="ldap"><i class="fas fa-sitemap" style="margin-right:4px"></i> LDAP / AD</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="ai"><i class="fas fa-robot" style="margin-right:4px"></i> AI</button>` : ''}
        ${isAdmin ? `<button class="tab" data-tab="general">${i18n.t('pages.settings.tabGeneral')}</button>` : ''}
      </div>
      <div id="settings-content"></div>
    `;

    container.querySelector('#settings-help').addEventListener('click', () => this._showHelp());

    container.querySelectorAll('.tab').forEach(t => {
      t.addEventListener('click', () => {
        container.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
        t.classList.add('active');
        this._tab = t.dataset.tab;
        this._renderTab();
      });
    });
    const tabs = [...container.querySelectorAll('#settings-tabs [data-tab]')];
    this._tab = tabs.find(tab => tab.dataset.tab === (params.id || this._tab))?.dataset.tab || 'profile';
    tabs.forEach(tab => tab.classList.toggle('active', tab.dataset.tab === this._tab));

    await this._renderTab();
  },

  async _renderTab() {
    const el = document.getElementById('settings-content');
    if (!el) return;

    try {
      if (this._tab === 'profile') this._renderProfile(el);
      else if (this._tab === 'users') await this._renderUsers(el);
      else if (this._tab === 'access') await this._renderAccess(el);
      else if (this._tab === 'webhooks') await this._renderWebhooks(el);
      else if (this._tab === 'registries') await this._renderRegistries(el);
      else if (this._tab === 'git-credentials') await this._renderGitCredentials(el);
      else if (this._tab === 'notifications') await this._renderNotificationChannels(el);
      else if (this._tab === 'workflows') await this._renderWorkflows(el);
      else if (this._tab === 'secrets') await this._renderSecrets(el);
      else if (this._tab === 'log-forwarding') await this._renderLogForwarding(el);
      else if (this._tab === 'ldap') await this._renderLdap(el);
      else if (this._tab === 'ai') await this._renderAiSettings(el);
      else if (this._tab === 'general') await this._renderGeneral(el);
    } catch (err) {
      el.innerHTML = `<div class="empty-msg">Error: ${err.message}</div>`;
    }
  },

  _renderProfile(el) {
    el.innerHTML = `
      <div class="card" style="max-width:500px">
        <div class="card-header"><h3>${i18n.t('pages.settings.yourProfile')}</h3></div>
        <div class="card-body">
          <table class="info-table">
            <tr><td>${i18n.t('pages.settings.username')}</td><td>${Utils.escapeHtml(this._user?.username || '')}</td></tr>
            <tr><td>${i18n.t('pages.settings.role')}</td><td><span class="badge badge-info">${this._user?.role || ''}</span></td></tr>
          </table>
          <hr class="divider">
          <h4>${i18n.t('pages.settings.changePassword')}</h4>
          <form id="pw-form">
            <div class="form-group">
              <label>${i18n.t('pages.settings.currentPassword')}</label>
              <input type="password" id="pw-current" class="form-control" required>
            </div>
            <div class="form-group">
              <label>${i18n.t('pages.settings.newPassword')}</label>
              <input type="password" id="pw-new" class="form-control" required minlength="8">
            </div>
            <div class="form-group">
              <label>${i18n.t('pages.settings.confirmPassword')}</label>
              <input type="password" id="pw-confirm" class="form-control" required>
            </div>
            <button type="submit" class="btn btn-primary">${i18n.t('pages.settings.changePassword')}</button>
          </form>
        </div>
      </div>
      <section class="card" id="profile-passkeys" style="max-width:650px"></section>
    `;

    el.querySelector('#pw-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const current = el.querySelector('#pw-current').value;
      const newPw = el.querySelector('#pw-new').value;
      const confirm = el.querySelector('#pw-confirm').value;

      if (newPw !== confirm) { Toast.error(i18n.t('pages.settings.passwordsMismatch')); return; }
      if (newPw.length < 8) { Toast.error(i18n.t('pages.settings.passwordTooShort')); return; }

      try {
        await Api.changePassword(current, newPw);
        Toast.success(i18n.t('pages.settings.passwordChanged'));
        el.querySelector('#pw-form').reset();
      } catch (err) { Toast.error(err.message); }
    });
    void Passkeys.profile(el.querySelector('#profile-passkeys'));
  },

  // Users tab moved to public/js/pages/settings-users.js.
  async _renderWebhooks(el) {
    const data = await Api.getWebhooks();
    const items = data.webhooks || data || [];

    el.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h3>${i18n.t('pages.settings.webhooks')}</h3>
          <button class="btn btn-sm btn-primary" id="wh-create"><i class="fas fa-plus"></i> ${i18n.t('pages.settings.newWebhook')}</button>
        </div>
        <div class="card-body">
          ${items.length === 0 ? `<div class="empty-msg">${i18n.t('pages.settings.noWebhooks')}</div>` : `
          <table class="data-table">
            <thead><tr><th>${i18n.t('common.name')}</th><th>${i18n.t('pages.settings.url')}</th><th>${i18n.t('pages.settings.events')}</th><th>${i18n.t('common.status')}</th><th>${i18n.t('common.actions')}</th></tr></thead>
            <tbody>${items.map(w => `
              <tr>
                <td>${Utils.escapeHtml(w.name)}</td>
                <td class="mono text-sm">${Utils.escapeHtml((w.url || '').substring(0, 50))}</td>
                <td class="text-sm">${Utils.escapeHtml(w.events || '')}</td>
                <td>${w.is_active ? `<span class="text-green">${i18n.t('common.active')}</span>` : `<span class="text-muted">${i18n.t('common.inactive')}</span>`}</td>
                <td>
                  <div class="action-btns">
                    <button class="action-btn" data-action="test-webhook" data-id="${w.id}" title="${i18n.t('common.test')}"><i class="fas fa-paper-plane"></i></button>
                    <button class="action-btn danger" data-action="delete-webhook" data-id="${w.id}" title="${i18n.t('common.delete')}"><i class="fas fa-trash"></i></button>
                  </div>
                </td>
              </tr>
            `).join('')}</tbody>
          </table>`}
        </div>
      </div>
    `;

    el.querySelector('#wh-create')?.addEventListener('click', () => this._createWebhookDialog());

    el.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.dataset.action;
      const id = parseInt(btn.dataset.id);
      if (action === 'test-webhook') this._testWebhook(id);
      else if (action === 'delete-webhook') this._deleteWebhook(id);
    });
  },

  async _createWebhookDialog() {
    const result = await Modal.form(`
      <div class="form-group"><label>${i18n.t('common.name')}</label><input type="text" id="wh-name" class="form-control" required></div>
      <div class="form-group"><label>${i18n.t('pages.settings.url')}</label><input type="url" id="wh-url" class="form-control" required placeholder="${i18n.t('pages.settings.urlPlaceholder')}"></div>
      <div class="form-group"><label>${i18n.t('pages.settings.eventsLabel')}</label><input type="text" id="wh-events" class="form-control" value="container.start,container.stop,alert.triggered"></div>
      <div class="form-group"><label>${i18n.t('pages.settings.secretLabel')}</label><input type="password" id="wh-secret" class="form-control" autocomplete="new-password"></div>
    `, {
      title: i18n.t('pages.settings.createWebhookTitle'),
      width: '480px',
      onSubmit: (content) => {
        const name = content.querySelector('#wh-name').value.trim();
        const url = content.querySelector('#wh-url').value.trim();
        if (!name || !url) { Toast.warning(i18n.t('pages.settings.nameUrlRequired')); return false; }
        return {
          name, url,
          events: content.querySelector('#wh-events').value,
          secret: content.querySelector('#wh-secret').value || undefined,
          is_active: 1,
        };
      }
    });

    if (result) {
      try {
        await Api.createWebhook(result);
        Toast.success(i18n.t('pages.settings.webhookCreated'));
        await this._renderTab();
      } catch (err) { Toast.error(err.message); }
    }
  },

  async _testWebhook(id) {
    try {
      await Api.testWebhook(id);
      Toast.success(i18n.t('pages.settings.testSent'));
    } catch (err) { Toast.error(err.message); }
  },

  async _deleteWebhook(id) {
    const ok = await Modal.confirm(i18n.t('pages.settings.deleteWebhookConfirm'), { danger: true, confirmText: i18n.t('common.delete') });
    if (!ok) return;
    try {
      await Api.deleteWebhook(id);
      Toast.success(i18n.t('pages.settings.webhookDeleted'));
      await this._renderTab();
    } catch (err) { Toast.error(err.message); }
  },

  // Registries tab moved to public/js/pages/settings-registries.js.
  async _renderNotificationChannels(el) {
    try {
      const [channels, providers] = await Promise.all([
        Api.getNotificationChannels(),
        Api.getNotificationProviders(),
      ]);
      const tests = this._notificationTests;
      const t = key => i18n.t('pages.settings.' + key);
      const esc = Utils.escapeHtml;
      const channelById = new Map(channels.map(channel => [channel.id, channel]));
      const providerById = new Map(providers.map(provider => [provider.id, provider]));
      for (const id of tests.keys()) if (!channelById.has(id)) tests.delete(id);

      const providerIcons = { discord: 'fab fa-discord', slack: 'fab fa-slack', telegram: 'fab fa-telegram', ntfy: 'fas fa-bell', gotify: 'fas fa-bell', email: 'fas fa-envelope', webhook: 'fas fa-globe' };

      el.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3><i class="fas fa-bell" style="margin-right:8px"></i>${i18n.t('pages.settings.notificationChannelsTitle')}</h3>
            <button class="btn btn-sm btn-primary" id="nc-create"><i class="fas fa-plus"></i> ${i18n.t('pages.settings.addChannel')}</button>
          </div>
          <div class="card-body" style="padding:0">
            ${channels.length === 0 ? '<div class="empty-msg">' + i18n.t('pages.settings.noChannels') + '</div>' : `
            <table class="data-table">
              <thead><tr><th style="text-align:left">Name</th><th>Provider</th><th>${esc(t('notificationUsageColumn'))}</th><th>Status</th><th></th></tr></thead>
              <tbody>${channels.map(c => `
                <tr data-nc-row="${c.id}" data-nc-provider="${esc(c.provider)}" data-nc-active="${Boolean(c.is_active)}">
                  <td style="text-align:left"><i class="${providerIcons[c.provider] || 'fas fa-bell'}" style="margin-right:8px;color:var(--accent)"></i><strong>${Utils.escapeHtml(c.name)}</strong></td>
                  <td>
                    <span class="badge badge-info">${esc(providerById.get(c.provider)?.name || c.provider)}</span>
                    ${providerById.get(c.provider)?.settings === 'smtp'
                      ? `<button type="button" class="btn btn-sm btn-secondary" data-action="smtp-nc">${i18n.t('pages.settings.notificationSmtpSettings')}</button>`
                      : ''}
                  </td>
                  <td data-nc-usage>${esc(t(this._notificationChannelUses[c.usage] || this._notificationChannelUses.all))}</td>
                  <td>${c.is_active ? '<span class="text-green">Active</span>' : '<span class="text-muted">Inactive</span>'}
                    <div class="text-sm text-muted" data-nc-test-status role="status"></div>
                    <span data-nc-result hidden><button type="button" class="btn btn-sm btn-secondary" data-action="result-nc" data-id="${c.id}">${esc(t('notificationTestDetails'))}</button></span>
                  </td>
                  <td>
                    <div class="action-btns">
                      <button type="button" class="action-btn" data-action="toggle-nc" data-id="${c.id}" title="${esc(t(c.is_active ? 'notificationPause' : 'notificationActivate'))}" aria-label="${esc(t(c.is_active ? 'notificationPause' : 'notificationActivate'))}"><i class="fas fa-${c.is_active ? 'pause' : 'play'}" aria-hidden="true"></i></button>
                      <button type="button" class="action-btn" data-action="edit-nc" data-id="${c.id}" title="${i18n.t('common.edit')}" aria-label="${i18n.t('common.edit')}"><i class="fas fa-edit" aria-hidden="true"></i></button>
                      <button type="button" class="action-btn" data-action="test-nc" data-id="${c.id}" title="${esc(t(c.is_active ? 'notificationTestRun' : 'notificationTestInactive'))}" aria-label="${esc(t(c.is_active ? 'notificationTestRun' : 'notificationTestInactive'))}" ${c.is_active ? '' : 'disabled'}><i class="fas fa-paper-plane" aria-hidden="true"></i></button>
                      <button class="action-btn danger" data-action="delete-nc" data-id="${c.id}" title="Delete"><i class="fas fa-trash"></i></button>
                    </div>
                  </td>
                </tr>
              `).join('')}</tbody>
            </table>`}
          </div>
        </div>
      `;

      el.querySelector('#nc-create')?.addEventListener('click', () => this._openNotificationChannel(providers));

      const paintTest = channel => {
        const row = el.querySelector(`[data-nc-row="${channel.id}"]`);
        if (!row) return;
        const state = tests.get(channel.id);
        const button = row.querySelector('[data-action="test-nc"]');
        button.disabled = !channel.is_active || Boolean(state?.pending);
        button.setAttribute('aria-busy', String(Boolean(state?.pending)));
        button.querySelector('i').className = state?.pending ? 'fas fa-spinner fa-spin' : 'fas fa-paper-plane';
        const result = state?.result;
        row.querySelector('[data-nc-result]').hidden = !result || state.pending;
        const status = row.querySelector('[data-nc-test-status]');
        status.textContent = state?.pending ? t('sendingTest') : result
          ? [t(result.ok ? 'notificationTestAccepted' : 'notificationTestFailedTitle'), this._notificationTestDate(result.testedAt)].filter(Boolean).join(' · ')
          : '';
      };
      channels.forEach(paintTest);

      const showResult = (channel, result) => {
        this._showNotificationTestResult(channel, providerById.get(channel.provider), result, {
          retry: button => runTest(channel, button),
          edit: () => this._openNotificationChannel(providers, channel),
          smtp: () => this._openNotificationSmtpSettings(true),
        });
      };
      const runTest = async (channel, trigger) => {
        if (!channel.is_active || tests.get(channel.id)?.pending) return;
        const previous = tests.get(channel.id)?.result;
        const delay = previous?.details?.retryAfterSeconds;
        const remaining = Number.isFinite(delay) ? Math.ceil((Date.parse(previous.testedAt) + delay * 1000 - Date.now()) / 1000) : 0;
        if (remaining > 0) {
          Toast.warning(i18n.t('pages.settings.notificationRetryWait', { seconds: remaining }));
          return;
        }
        const attempt = { pending: true };
        tests.set(channel.id, attempt);
        trigger.disabled = true;
        if (trigger.id === 'nc-test-retry') trigger.textContent = t('sendingTest');
        paintTest(channel);
        let result;
        try {
          result = await Api.testNotificationChannel(channel.id);
          if (typeof result?.ok !== 'boolean') throw new Error(t('notificationTestUnavailable'));
        }
        catch (err) { result = { ok: false, error: err.message }; }
        if (tests.get(channel.id) !== attempt) return;
        result.testedAt ||= new Date().toISOString();
        tests.set(channel.id, { result });
        paintTest(channel);
        if (!trigger.isConnected || trigger.closest('[inert]') || this._tab !== 'notifications') return;
        trigger.disabled = false;
        const retry = trigger.id === 'nc-test-retry';
        if (retry || (!result.ok && document.getElementById('modal-overlay')?.classList.contains('hidden'))) showResult(channel, result);
      };

      el.querySelectorAll('[data-action]').forEach(btn => btn.addEventListener('click', async () => {
        const id = parseInt(btn.dataset.id);
        const channel = channelById.get(id);
        if (btn.dataset.action === 'smtp-nc') {
          await this._openNotificationSmtpSettings();
        } else if (btn.dataset.action === 'toggle-nc' && channel) {
          btn.disabled = true;
          try {
            await Api.updateNotificationChannel(id, { is_active: !channel.is_active });
            tests.delete(id);
            await this._renderTab();
          } catch (err) {
            Toast.error(err.message);
            btn.disabled = false;
          }
        } else if (btn.dataset.action === 'edit-nc') {
          if (channel) await this._openNotificationChannel(providers, channel);
        } else if (btn.dataset.action === 'test-nc') {
          if (channel) await runTest(channel, btn);
        } else if (btn.dataset.action === 'result-nc') {
          const result = tests.get(id)?.result;
          if (channel && result) showResult(channel, result);
        } else if (btn.dataset.action === 'delete-nc') {
          const ok = await Modal.confirm(i18n.t('pages.settings.deleteChannelConfirm'), { danger: true });
          if (!ok) return;
          try {
            await Api.deleteNotificationChannel(id);
            tests.delete(id);
            Toast.success(i18n.t('pages.settings.channelDeleted'));
            this._renderTab();
          } catch (err) { Toast.error(err.message); }
        }
      }));
    } catch (err) {
      el.innerHTML = `<div class="empty-msg">Error: ${Utils.escapeHtml(err.message)}</div>`;
    }
  },

  _notificationTestDate(timestamp) {
    const date = new Date(timestamp || '');
    return Number.isFinite(date.getTime()) ? date.toLocaleString() : '';
  },

  _showNotificationTestResult(channel, provider, result, { retry, edit, smtp }) {
    const t = key => i18n.t('pages.settings.' + key);
    const esc = Utils.escapeHtml;
    const close = esc(i18n.t('common.close'));
    const details = result.details || {};
    const summary = [channel.name, provider?.name || channel.provider].filter(Boolean).join(' · ');
    const entries = [
      ['notificationTestTime', this._notificationTestDate(result.testedAt)],
      ['notificationTestDuration', Number.isFinite(result.durationMs) ? `${result.durationMs} ms` : ''],
      ['notificationTestReason', details.reason],
      ['notificationTestCode', details.code],
      ['notificationTestCommand', details.command],
      ['notificationTestSmtpStatus', [details.smtpStatus, details.smtpEnhancedStatus].filter(Boolean).join(' ')],
      ['notificationTestHttpStatus', details.httpStatus],
      ['notificationTestRetryAfter', Number.isFinite(details.retryAfterSeconds) ? `${details.retryAfterSeconds} s` : ''],
      ['notificationTestRecipients', Number.isFinite(details.rejectedRecipients)
        ? i18n.t('pages.settings.notificationTestRecipientCounts', { accepted: details.acceptedRecipients, rejected: details.rejectedRecipients }) : ''],
      ['notificationTestResponse', details.response || (details.responseOmitted ? t('notificationTestResponseOmitted') : '')],
    ].filter(([, value]) => value !== undefined && value !== '');
    const text = [summary, result.ok ? t('notificationTestAcceptedNote') : result.error,
      ...entries.map(([label, value]) => `${t(label)}: ${value}`)].filter(Boolean).join('\n');
    Modal.open(`
      <div class="modal-header">
        <h3>${esc(t(result.ok ? 'notificationTestAccepted' : 'notificationTestFailedTitle'))}</h3>
        <button type="button" class="modal-close-btn" data-nc-test-close aria-label="${close}"><i class="fas fa-times"></i></button>
      </div>
      <div class="modal-body">
        <pre id="nc-test-details" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(text)}</pre>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" id="nc-test-copy">${esc(i18n.t('common.copy'))}</button>
        ${!result.ok ? `<button type="button" class="btn btn-secondary" id="nc-test-edit">${esc(i18n.t('common.edit'))}</button>` : ''}
        ${!result.ok && provider?.settings === 'smtp' ? `<button type="button" class="btn btn-secondary" id="nc-test-smtp">${esc(t('notificationSmtpSettings'))}</button>` : ''}
        ${!result.ok && channel.is_active ? `<button type="button" class="btn btn-secondary" id="nc-test-retry">${esc(t('notificationTestRetry'))}</button>` : ''}
        <button type="button" class="btn btn-primary" data-nc-test-close>${close}</button>
      </div>`, { width: '560px' });
    Modal._content.querySelectorAll('[data-nc-test-close]').forEach(button => button.addEventListener('click', () => Modal.close()));
    Modal._content.querySelector('#nc-test-edit')?.addEventListener('click', edit);
    Modal._content.querySelector('#nc-test-smtp')?.addEventListener('click', smtp);
    Modal._content.querySelector('#nc-test-retry')?.addEventListener('click', event => {
      retry(event.currentTarget);
    });
    Modal._content.querySelector('#nc-test-copy').addEventListener('click', async () => {
      try { await Utils.copyToClipboard(text); Toast.success(i18n.t('common.copied')); }
      catch (err) { Toast.error(err.message); }
    });
  },

  async _openNotificationChannel(providers, channel = null) {
    const esc = Utils.escapeHtml;
    const t = key => i18n.t('pages.settings.' + key);
    const options = providers.map(p => `<option value="${esc(p.id)}" ${p.id === channel?.provider ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    const saved = await Modal.form(`
      <div class="form-group">
        <label for="nc-name">Name *</label>
        <input type="text" id="nc-name" class="form-control" value="${esc(channel?.name || '')}" required>
      </div>
      <div class="form-group">
        <label for="nc-provider">Provider *</label>
        <select id="nc-provider" class="form-control" ${channel ? 'disabled' : ''}>${options}</select>
      </div>
      <div class="form-group">
        <label for="nc-usage">${esc(t('notificationUsageLabel'))}</label>
        <select id="nc-usage" class="form-control" aria-describedby="nc-usage-hint">
          ${Object.entries(this._notificationChannelUses).map(([value, label]) => `<option value="${value}" ${value === (channel?.usage || 'all') ? 'selected' : ''}>${esc(t(label))}</option>`).join('')}
        </select>
        <p id="nc-usage-hint" class="text-sm text-muted">${esc(t('notificationUsageHint'))}</p>
      </div>
      <div id="nc-fields"></div>
    `, {
      title: t(channel ? 'editChannelTitle' : 'addChannelTitle'),
      width: '480px',
      onMount: content => {
        const select = content.querySelector('#nc-provider');
        const fields = content.querySelector('#nc-fields');
        const renderFields = () => {
          const provider = providers.find(p => p.id === select.value);
          fields.innerHTML = (provider?.fields || []).map(field => {
            const secret = field.secret || field.type === 'password';
            const stored = secret && channel?.configuredSecrets?.includes(field.key);
            const value = secret ? '' : channel?.config?.[field.key];
            const key = esc(field.key);
            return `<div class="form-group">
              <label for="nc-config-${key}">${esc(field.label)}${field.required ? ' *' : ''}</label>
              <input id="nc-config-${key}" type="${esc(field.type || 'text')}" data-config-key="${key}"
                class="form-control" value="${esc(Array.isArray(value) ? value.join(',') : value || '')}"
                placeholder="${esc(stored ? t('channelSecretUnchanged') : field.placeholder || '')}"
                ${secret ? 'data-secret autocomplete="new-password"' : ''}
                ${field.type === 'email' ? 'multiple' : ''} ${field.required && !stored ? 'required' : ''}>
              ${stored && !field.required ? `<label class="text-sm"><input type="checkbox" data-clear-secret="${key}"> ${esc(t('channelClearSecret'))}</label>` : ''}
            </div>`;
          }).join('') + (provider?.settings === 'smtp' ? `
            <p class="text-sm text-muted">${esc(t('notificationSmtpHint'))}</p>
            <button type="button" class="btn btn-sm btn-secondary" data-nc-smtp>${esc(t('notificationSmtpSettings'))}</button>` : '');
          for (const clear of fields.querySelectorAll('[data-clear-secret]')) {
            const input = fields.querySelector('#nc-config-' + CSS.escape(clear.dataset.clearSecret));
            clear.addEventListener('change', () => { input.disabled = clear.checked; });
          }
          fields.querySelector('[data-nc-smtp]')?.addEventListener('click', () => this._openNotificationSmtpSettings(true));
        };
        select.addEventListener('change', renderFields);
        renderFields();
      },
      onSubmit: async content => {
        const name = content.querySelector('#nc-name').value.trim();
        const provider = content.querySelector('#nc-provider').value;
        const usage = content.querySelector('#nc-usage').value;
        if (!name) { Toast.warning(t('nameRequired')); return false; }
        const config = {};
        for (const input of content.querySelectorAll('[data-config-key]')) {
          const key = input.dataset.configKey;
          if (input.disabled) { config[key] = null; continue; }
          if (input.type !== 'password') input.value = input.value.trim();
          if (!input.reportValidity()) return false;
          if (!channel || (input.hasAttribute('data-secret') ? input.value : input.value !== input.defaultValue)) {
            config[key] = input.value;
          }
        }
        const submit = content.querySelector('#modal-submit');
        submit.disabled = true;
        try {
          if (channel) await Api.updateNotificationChannel(channel.id, { name, usage, configPatch: config });
          else await Api.createNotificationChannel({ name, provider, usage, config });
          return true;
        } catch (err) {
          Toast.error(err.message);
          submit.disabled = false;
          return false;
        }
      },
    });
    if (saved) {
      if (channel) this._notificationTests.delete(channel.id);
      Toast.success(t(channel ? 'channelUpdated' : 'channelCreated'));
      await this._renderTab();
    }
  },

  async _openNotificationSmtpSettings(nested = false) {
    const esc = Utils.escapeHtml;
    const t = key => esc(i18n.t('pages.settings.' + key));
    const closeLabel = esc(i18n.t('common.close'));
    const markup = `
      <div class="modal-header">
        <h3 id="nc-smtp-title">${t('notificationSmtpSettings')}</h3>
        <button type="button" class="modal-close-btn" data-nc-smtp-close aria-label="${closeLabel}"><i class="fas fa-times"></i></button>
      </div>
      <div class="modal-body" id="nc-smtp-body">${esc(i18n.t('common.loading'))}</div>`;
    const close = () => nested ? Modal.closeSub() : Modal.close();
    if (!nested) Modal.open(markup, { width: '550px' });
    const content = nested ? Modal.openSub(markup, { width: '550px' }) : Modal._content;
    content.closest('[role="dialog"]')?.setAttribute('aria-labelledby', 'nc-smtp-title');
    content.querySelector('[data-nc-smtp-close]').addEventListener('click', close);
    const body = content.querySelector('#nc-smtp-body');
    try {
      const { mode, server, external } = await Api.getNotificationSmtpSettings();
      const cfg = external || {};
      body.innerHTML = `
        <p class="text-sm text-muted">${t('notificationSmtpScope')}</p>
        <form id="nc-smtp-form">
          <div class="form-group">
            <label for="nc-smtp-mode">${t('notificationSmtpMode')}</label>
            <select id="nc-smtp-mode" class="form-control">
              <option value="server">${t('notificationSmtpServer')}</option>
              <option value="external" ${mode === 'external' ? 'selected' : ''}>${t('notificationSmtpExternal')}</option>
            </select>
          </div>
          <div id="nc-smtp-server">
            <p class="text-sm"><strong>${t('notificationSmtpHost')}:</strong> ${esc(server.host || '—')} · <strong>${t('notificationSmtpPort')}:</strong> ${esc(server.port)}</p>
            <p class="text-sm"><strong>${t('notificationSmtpFrom')}:</strong> ${esc(server.fromEmail || '—')}</p>
            <p class="text-sm text-muted">${t('notificationSmtpServerHint')}</p>
          </div>
          <fieldset id="nc-smtp-external" style="border:0;margin:0;padding:0">
            <div class="form-group"><label for="nc-smtp-host">${t('notificationSmtpHost')} *</label>
              <input id="nc-smtp-host" class="form-control" value="${esc(cfg.host || '')}" placeholder="smtp.example.com" required></div>
            <div class="form-group"><label for="nc-smtp-security">${t('notificationSmtpSecurity')}</label>
              <select id="nc-smtp-security" class="form-control">
                <option value="starttls">STARTTLS</option>
                <option value="tls" ${cfg.security === 'tls' ? 'selected' : ''}>TLS</option>
                <option value="none" ${cfg.security === 'none' ? 'selected' : ''}>${t('notificationSmtpNone')}</option>
              </select>
              <p id="nc-smtp-relay-hint" class="text-sm text-muted" hidden>${t('notificationSmtpRelayHint')}</p></div>
            <div class="form-group"><label for="nc-smtp-port">${t('notificationSmtpPort')} *</label>
              <input id="nc-smtp-port" type="number" class="form-control" min="1" max="65535" value="${esc(cfg.port || 587)}" required></div>
            <div class="form-group"><label for="nc-smtp-user">${t('notificationSmtpUsername')}</label>
              <input id="nc-smtp-user" class="form-control" autocomplete="off" value="${esc(cfg.user || '')}"></div>
            <div class="form-group"><label for="nc-smtp-password">${t('notificationSmtpPassword')}</label>
              <input id="nc-smtp-password" type="password" class="form-control" autocomplete="new-password"
                placeholder="${cfg.passwordConfigured ? t('channelSecretUnchanged') : ''}"></div>
            <div class="form-group"><label for="nc-smtp-from">${t('notificationSmtpFrom')} *</label>
              <input id="nc-smtp-from" type="email" class="form-control" value="${esc(cfg.fromEmail || '')}" required></div>
            <div class="form-group"><label for="nc-smtp-from-name">${t('notificationSmtpFromName')}</label>
              <input id="nc-smtp-from-name" class="form-control" value="${esc(cfg.fromName ?? server.fromName ?? '')}"></div>
          </fieldset>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-nc-smtp-cancel>${esc(i18n.t('common.cancel'))}</button>
            <button type="submit" class="btn btn-primary">${esc(i18n.t('common.save'))}</button>
          </div>
        </form>`;
      const form = body.querySelector('#nc-smtp-form');
      const input = key => form.querySelector('#nc-smtp-' + key);
      const toggle = () => {
        const externalMode = input('mode').value === 'external';
        input('server').hidden = externalMode;
        input('external').hidden = input('external').disabled = !externalMode;
      };
      input('mode').addEventListener('change', toggle);
      const defaultPorts = { starttls: '587', tls: '465', none: '25' };
      let security = input('security').value;
      const updateAuthentication = () => {
        const relay = security === 'none';
        input('user').disabled = input('password').disabled = relay;
        input('relay-hint').hidden = !relay;
      };
      input('security').addEventListener('change', () => {
        const nextSecurity = input('security').value;
        if (input('port').value === defaultPorts[security]) input('port').value = defaultPorts[nextSecurity];
        security = nextSecurity;
        updateAuthentication();
      });
      form.querySelector('[data-nc-smtp-cancel]').addEventListener('click', close);
      toggle();
      updateAuthentication();
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const data = { mode: input('mode').value };
        if (data.mode === 'external') Object.assign(data, {
          host: input('host').value, port: Number(input('port').value), security: input('security').value,
          user: input('user').disabled ? '' : input('user').value,
          password: input('password').disabled ? '' : input('password').value,
          fromEmail: input('from').value, fromName: input('from-name').value,
        });
        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        try {
          await Api.saveNotificationSmtpSettings(data);
          for (const row of document.querySelectorAll('[data-nc-provider="email"]')) {
            this._notificationTests.delete(Number(row.dataset.ncRow));
            row.querySelector('[data-nc-result]').hidden = true;
            row.querySelector('[data-nc-test-status]').textContent = '';
            const test = row.querySelector('[data-action="test-nc"]');
            test.disabled = row.dataset.ncActive !== 'true';
            test.setAttribute('aria-busy', 'false');
            test.querySelector('i').className = 'fas fa-paper-plane';
          }
          Toast.success(i18n.t('pages.settings.notificationSmtpSaved'));
          close();
        } catch (err) {
          Toast.error(err.message);
          submit.disabled = false;
        }
      });
    } catch (err) {
      body.textContent = err.message;
    }
  },

  // Git Credentials tab moved to public/js/pages/settings-git.js.
  // Workflows tab moved to public/js/pages/settings-workflows.js.
  async _renderSecrets(el) {
    try {
      const secrets = await Api.get('/secrets');
      el.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h3><i class="fas fa-key" style="margin-right:8px"></i>Secrets Vault</h3>
            <button class="btn btn-sm btn-primary" id="secret-create"><i class="fas fa-plus"></i> Add Secret</button>
          </div>
          <div class="card-body">
            <p class="text-muted mb-md">Centralized encrypted secrets store. Values are encrypted at rest with AES-256-GCM.</p>
            ${secrets.length === 0
              ? '<div class="empty-msg">No secrets yet. Click "Add Secret" to create one.</div>'
              : `<table class="data-table">
                <thead><tr><th>Name</th><th>Description</th><th>Updated</th><th>Actions</th></tr></thead>
                <tbody>${secrets.map(s => `
                  <tr data-secret-row="${s.id}">
                    <td class="mono">${Utils.escapeHtml(s.name)}</td>
                    <td class="text-sm">${s.description ? Utils.escapeHtml(s.description) : '<span class="text-muted">-</span>'}</td>
                    <td class="text-sm">${Utils.timeAgo(s.updated_at || s.created_at)}</td>
                    <td>
                      <div class="action-btns">
                        <button class="action-btn" data-action="copy-secret" data-id="${s.id}" title="Copy value"><i class="fas fa-copy"></i></button>
                        <button class="action-btn" data-action="edit-secret" data-id="${s.id}" data-name="${Utils.escapeHtml(s.name)}" data-desc="${Utils.escapeHtml(s.description || '')}" title="Edit"><i class="fas fa-edit"></i></button>
                        <button class="action-btn danger" data-action="delete-secret" data-id="${s.id}" data-name="${Utils.escapeHtml(s.name)}" title="Delete"><i class="fas fa-trash"></i></button>
                      </div>
                    </td>
                  </tr>
                `).join('')}</tbody>
              </table>`}
            ${secrets.length ? '<div class="empty-msg hidden" id="sec-no-match">No matching secrets.</div>' : ''}
          </div>
        </div>
      `;

      el.querySelector('#secret-create').addEventListener('click', () => this._openSecret());
      if (secrets.length) {
        const search = document.createElement('input');
        search.type = 'search';
        search.className = 'form-control';
        search.placeholder = 'Search secrets';
        search.setAttribute('aria-label', 'Search secret names and descriptions');
        el.querySelector('.data-table').before(search);
        const rows = [...el.querySelectorAll('[data-secret-row]')];
        search.addEventListener('input', () => {
          const term = search.value.trim().toLowerCase();
          rows.forEach((row, index) => {
            const secret = secrets[index];
            row.classList.toggle('hidden', ![secret.name, secret.description].some(value => value?.toLowerCase().includes(term)));
          });
          el.querySelector('#sec-no-match').classList.toggle('hidden', rows.some(row => !row.classList.contains('hidden')));
        });
      }

      el.querySelector('.card').addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        const id = parseInt(btn.dataset.id);

        if (btn.dataset.action === 'copy-secret') {
          btn.disabled = true;
          try {
            const secret = await Api.get('/secrets/' + id);
            await Utils.copyToClipboard(secret.value);
            Toast.success('Secret value copied to clipboard');
          } catch (err) { Toast.error(err.message); }
          finally { btn.disabled = false; }
        } else if (btn.dataset.action === 'edit-secret') {
          await this._openSecret({ id, name: btn.dataset.name, description: btn.dataset.desc });
        } else if (btn.dataset.action === 'delete-secret') {
          const ok = await Modal.confirm('Delete secret "' + btn.dataset.name + '"? This cannot be undone.', { danger: true });
          if (!ok) return;
          try {
            await Api.delete('/secrets/' + id);
            Toast.success('Secret deleted');
            this._renderTab();
          } catch (err) { Toast.error(err.message); }
        }
      });
    } catch (err) {
      el.innerHTML = `<div class="empty-msg">Error: ${Utils.escapeHtml(err.message)}</div>`;
    }
  },

  async _openSecret(secret = null) {
    const esc = Utils.escapeHtml;
    const saved = await Modal.form(`
      <div class="form-group"><label for="sec-name">Name</label>
        <input type="text" id="sec-name" class="form-control" value="${esc(secret?.name || '')}" placeholder="MY_SECRET_KEY" pattern="[a-zA-Z0-9_\\-]+" required></div>
      <div class="form-group"><label for="sec-value">${secret ? 'New Value (leave empty to keep current)' : 'Value'}</label>
        <textarea id="sec-value" class="form-control" rows="3" autocomplete="off" spellcheck="false" ${secret ? '' : 'required'}></textarea></div>
      <div class="form-group"><label for="sec-desc">Description (optional)</label>
        <input type="text" id="sec-desc" class="form-control" value="${esc(secret?.description || '')}"></div>
    `, {
      title: secret ? 'Edit Secret' : 'Add Secret',
      onSubmit: async content => {
        const name = content.querySelector('#sec-name');
        name.value = name.value.trim();
        const value = content.querySelector('#sec-value');
        if (!name.reportValidity() || !value.reportValidity()) return false;
        const data = { name: name.value, description: content.querySelector('#sec-desc').value.trim() };
        if (value.value) data.value = value.value;
        const submit = content.querySelector('#modal-submit');
        submit.disabled = true;
        try {
          if (secret) await Api.put('/secrets/' + secret.id, data);
          else await Api.post('/secrets', data);
          return true;
        } catch (err) {
          Toast.error(err.message);
          submit.disabled = false;
          return false;
        }
      },
    });
    if (saved) {
      Toast.success(secret ? 'Secret updated' : 'Secret created');
      await this._renderTab();
    }
  },

  // ─── Log Forwarding Tab ─────────────────────────────────
  // Log Forwarding tab moved to public/js/pages/settings-logforwarding.js.
  async _renderGeneral(el) {
    el.innerHTML = `
      <div class="card" style="max-width:600px">
        <div class="card-header"><h3>${i18n.t('pages.settings.generalSettings')}</h3></div>
        <div class="card-body">
          <p class="text-muted">${i18n.t('pages.settings.generalDesc')} ${i18n.t('pages.settings.currentEnv')}: <strong>${location.hostname.includes('dev') ? 'DEV' : location.hostname.includes('staging') ? 'STAGING' : 'PRODUCTION'}</strong></p>
          <hr class="divider">
          <table class="info-table">
            <tr><td>${i18n.t('pages.settings.appVersion')}</td><td><a href="#/whatsnew" style="color:var(--accent);text-decoration:none" id="settings-version">...</a></td></tr>
            <tr><td>${i18n.t('pages.settings.webSocket')}</td><td>${WS.isConnected ? `<span class="text-green">${i18n.t('pages.settings.wsConnected')}</span>` : `<span class="text-red">${i18n.t('pages.settings.wsDisconnected')}</span>`}</td></tr>
          </table>
        </div>
      </div>

      <div class="card" style="max-width:600px;margin-top:16px">
        <div class="card-header"><h3><i class="fas fa-arrow-up" style="color:var(--accent);margin-right:8px"></i>${i18n.t('updates.settingTitle')}</h3></div>
        <div class="card-body">
          <p class="text-muted text-sm" style="margin-bottom:14px">${i18n.t('updates.settingDesc')}</p>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-bottom:14px">
            <input type="checkbox" id="upd-enabled">
            <span>${i18n.t('updates.settingEnabled')}</span>
          </label>
          <div id="upd-status-row" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--text-dim)">
            <span id="upd-status-text">…</span>
            <button class="btn btn-sm" id="upd-check-now"><i class="fas fa-sync"></i> ${i18n.t('updates.checkNow')}</button>
          </div>
        </div>
      </div>
      ${this._user?.role === 'admin' ? `
      <div class="card" style="max-width:600px;margin-top:16px">
        <div class="card-header"><h3><i class="fas fa-arrow-circle-up" style="color:var(--yellow);margin-right:8px"></i>${Utils.escapeHtml(i18n.t('imageUpdates.settingsTitle'))}</h3></div>
        <div class="card-body">
          <p class="text-muted text-sm" style="margin-bottom:14px">${Utils.escapeHtml(i18n.t('imageUpdates.settingsDesc'))}</p>
          <label style="display:flex;align-items:center;gap:10px;cursor:pointer;margin-bottom:14px">
            <input type="checkbox" id="imgupd-enabled">
            <span>${Utils.escapeHtml(i18n.t('imageUpdates.enabled'))}</span>
          </label>
          <label style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
            <span>${Utils.escapeHtml(i18n.t('imageUpdates.interval'))}</span>
            <input type="number" class="form-control" id="imgupd-interval" min="1" max="168" step="1" style="width:90px">
            <span class="text-muted">${Utils.escapeHtml(i18n.t('imageUpdates.hours'))}</span>
          </label>
          <label for="imgupd-ignore" style="display:block;margin-bottom:4px">${Utils.escapeHtml(i18n.t('imageUpdates.ignoreList'))}</label>
          <textarea class="form-control" id="imgupd-ignore" rows="4" style="width:100%;font-family:var(--mono, monospace)" placeholder="nginx:latest"></textarea>
          <p class="text-muted text-xs" style="margin:4px 0 14px">${Utils.escapeHtml(i18n.t('imageUpdates.ignoreHelp'))}</p>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
            <span id="imgupd-status" class="text-sm text-muted" style="color:var(--text-dim)">…</span>
            <span style="display:flex;gap:8px">
              <button class="btn btn-sm" id="imgupd-check-now"><i class="fas fa-sync"></i> ${Utils.escapeHtml(i18n.t('imageUpdates.checkNow'))}</button>
              <button class="btn btn-sm btn-primary" id="imgupd-save">${Utils.escapeHtml(i18n.t('common.save'))}</button>
            </span>
          </div>
        </div>
      </div>` : ''}
    `;

    // Fetch version dynamically
    Api.get('/health').then(h => {
      const vEl = el.querySelector('#settings-version');
      if (vEl && h.version) vEl.innerHTML = `v${h.version} <i class="fas fa-bullhorn" style="font-size:10px"></i>`;
    }).catch(() => {});

    this._initImageUpdates(el);

    // Update-check section (v7.3.0)
    const renderUpdStatus = (status) => {
      const text = el.querySelector('#upd-status-text');
      if (!text || !status) return;
      const last = status.lastChecked
        ? new Date(status.lastChecked).toLocaleString()
        : i18n.t('updates.never');
      if (status.hasUpdate) {
        text.innerHTML = `<a href="#" id="upd-open-modal" style="color:var(--accent)"><i class="fas fa-arrow-up"></i> ${i18n.t('updates.modalTitle')}: ${Utils.escapeHtml(status.latest)}</a> · ${i18n.t('updates.lastChecked')}: ${Utils.escapeHtml(last)}`;
        text.querySelector('#upd-open-modal')?.addEventListener('click', (e) => {
          e.preventDefault();
          window.UpdateNotifier?.openModal();
        });
      } else if (status.enabled) {
        text.innerHTML = `<i class="fas fa-check" style="color:var(--green)"></i> ${i18n.t('updates.upToDate')} · ${i18n.t('updates.lastChecked')}: ${Utils.escapeHtml(last)}`;
      } else {
        text.innerHTML = `<i class="fas fa-pause" style="color:var(--text-dim)"></i> ${i18n.t('common.disabled')}`;
      }
    };

    try {
      const status = await Api.get('/system/update-check');
      el.querySelector('#upd-enabled').checked = !!status.enabled;
      renderUpdStatus(status);
    } catch { /* anonymous-only? unlikely on a settings page */ }

    el.querySelector('#upd-enabled').addEventListener('change', async (e) => {
      const enabled = e.target.checked;
      try {
        await window.UpdateNotifier.setEnabled(enabled);
        Toast.success(enabled ? i18n.t('common.enabled') : i18n.t('common.disabled'));
        const status = await Api.get('/system/update-check');
        renderUpdStatus(status);
      } catch (err) { Toast.error(err.message); }
    });

    el.querySelector('#upd-check-now').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const original = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${i18n.t('updates.checking')}`;
      try {
        const result = await window.UpdateNotifier.forceRefresh();
        renderUpdStatus(result.status);
        Toast.success(i18n.t('updates.refreshed'));
      } catch (err) {
        Toast.error(`${i18n.t('updates.checkFailed')}: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.innerHTML = original;
      }
    });
  },

  // Image update detection card (General tab, admin only)
  async _initImageUpdates(el) {
    const enabledEl = el.querySelector('#imgupd-enabled');
    if (!enabledEl) return;
    const intervalEl = el.querySelector('#imgupd-interval');
    const ignoreEl = el.querySelector('#imgupd-ignore');
    const statusEl = el.querySelector('#imgupd-status');
    const checkBtn = el.querySelector('#imgupd-check-now');
    const renderStatus = (sum) => {
      if (!sum) { statusEl.textContent = ''; return; }
      const last = sum.lastCheckedAt ? new Date(sum.lastCheckedAt).toLocaleString() : i18n.t('updates.never');
      statusEl.textContent = `${i18n.t('imageUpdates.statusLine', { count: Number(sum.updates) || 0 })} · ${i18n.t('updates.lastChecked')}: ${last}`;
      checkBtn.disabled = !!sum.running;
    };
    try {
      const [cfg, sum] = await Promise.all([Api.get('/images/updates/settings'), Api.get('/images/updates/summary')]);
      enabledEl.checked = !!cfg.enabled;
      intervalEl.value = cfg.intervalHours;
      ignoreEl.value = (cfg.ignoreList || []).join('\n');
      renderStatus(sum);
    } catch (err) { statusEl.textContent = err.message; }

    el.querySelector('#imgupd-save').addEventListener('click', async () => {
      const hours = parseInt(intervalEl.value, 10);
      if (!Number.isInteger(hours) || hours < 1 || hours > 168) { Toast.error(i18n.t('imageUpdates.intervalInvalid')); return; }
      const ignoreList = ignoreEl.value.split('\n').map(l => l.trim()).filter(Boolean);
      try {
        await Api.put('/images/updates/settings', { enabled: enabledEl.checked, intervalHours: hours, ignoreList });
        Toast.success(i18n.t('imageUpdates.saved'));
      } catch (err) { Toast.error(err.message); }
    });

    checkBtn.addEventListener('click', async () => {
      const original = checkBtn.innerHTML;
      checkBtn.disabled = true;
      checkBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${Utils.escapeHtml(i18n.t('updates.checking'))}`;
      try {
        await Api.post('/images/updates/check', {});
        renderStatus(await Api.get('/images/updates/summary'));
        Toast.success(i18n.t('imageUpdates.checkDone'));
      } catch (err) {
        if (err.status === 409) Toast.info(i18n.t('imageUpdates.alreadyRunning'));
        else Toast.error(err.message);
      } finally {
        checkBtn.innerHTML = original;
        checkBtn.disabled = false;
      }
    });
  },

  _showHelp() {
    const html = `
      <div class="modal-header">
        <h3><i class="fas fa-info-circle" style="color:var(--accent);margin-right:8px"></i> ${i18n.t('pages.settings.help.title')}</h3>
        <button class="modal-close-btn" id="modal-x"><i class="fas fa-times"></i></button>
      </div>
      <div class="modal-body prune-help-content">
        <p>${i18n.t('pages.settings.help.intro')}</p>

        <h4><i class="fas fa-user"></i> ${i18n.t('pages.settings.help.profileTitle')}</h4>
        <p>${i18n.t('pages.settings.help.profileBody')}</p>

        <h4><i class="fas fa-users"></i> ${i18n.t('pages.settings.help.usersTitle')}</h4>
        <p>${i18n.t('pages.settings.help.usersBody')}</p>
        <p>${i18n.t('pages.settings.help.oidcGroupsBody')}</p>
        <p>${i18n.t('pages.settings.help.oidcTransportBody')}</p>
        <p>${i18n.t('pages.settings.help.apiKeySecurityBody')}</p>

        <h4><i class="fas fa-bell"></i> ${i18n.t('pages.settings.help.webhooksTitle')}</h4>
        <p>${i18n.t('pages.settings.help.webhooksBody')}</p>

        <h4><i class="fas fa-sliders-h"></i> ${i18n.t('pages.settings.help.generalTitle')}</h4>
        <p>${i18n.t('pages.settings.help.generalBody')}</p>

        <div class="tip-box">
          <i class="fas fa-lightbulb"></i>
          ${i18n.t('pages.settings.help.tipText')}
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-primary" id="modal-ok">${i18n.t('common.understood')}</button>
      </div>
    `;
    Modal.open(html, { width: '620px' });
    Modal._content.querySelector('#modal-x').addEventListener('click', () => Modal.close());
    Modal._content.querySelector('#modal-ok').addEventListener('click', () => Modal.close());
  },

  // LDAP/AD tab moved to public/js/pages/settings-ldap.js (v8.2.x further-split).
  // AI Settings tab moved to public/js/pages/settings-ai.js (v8.2.x further-split).

  destroy() {},
};

// v8.2.x further-split: merge 7 extracted tab modules. settings.js dropped
// from 2037 → 572 LOC. Order alphabetical for readability.
if (typeof SettingsPageAccess !== 'undefined') Object.assign(SettingsPage, SettingsPageAccess);
if (typeof SettingsPageAi !== 'undefined') Object.assign(SettingsPage, SettingsPageAi);
if (typeof SettingsPageGit !== 'undefined') Object.assign(SettingsPage, SettingsPageGit);
if (typeof SettingsPageLdap !== 'undefined') Object.assign(SettingsPage, SettingsPageLdap);
if (typeof SettingsPageLogforwarding !== 'undefined') Object.assign(SettingsPage, SettingsPageLogforwarding);
if (typeof SettingsPageRegistries !== 'undefined') Object.assign(SettingsPage, SettingsPageRegistries);
if (typeof SettingsPageUsers !== 'undefined') Object.assign(SettingsPage, SettingsPageUsers);
if (typeof SettingsPageWorkflows !== 'undefined') Object.assign(SettingsPage, SettingsPageWorkflows);

window.SettingsPage = SettingsPage;
