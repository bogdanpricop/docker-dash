/* Reverse Proxy visibility: Traefik routers -> services -> containers -> networks, certificates and findings. Read-only. */
'use strict';

const ReverseProxyPage = {
  _container: null,
  _tab: 'overview',
  _instances: [],
  _hostNames: {},
  _hostList: [],
  _selectedId: null,
  _snapshots: {},      // instanceId -> routers response
  _filters: { routers: '', certs: '' },
  _certSortAsc: true,
  _showResolved: false,
  _busy: {},           // instanceId -> true while scanning
  _detecting: false,
  _seq: 0,             // guards against stale async renders

  _canOperate() { return ['admin', 'operator'].includes(App.user?.role); },
  _isAdmin() { return App.user?.role === 'admin'; },
  _t(key, params) { return i18n.t('reverseProxy.' + key, params); },
  _esc(value) { return Utils.escapeHtml(value === null || value === undefined ? '' : String(value)); },
  _sel() { return this._instances.find(i => i.id === this._selectedId) || this._instances[0] || null; },

  _sevClass(sev) { return { critical: 'badge-danger', warning: 'badge-warning', info: 'badge-secondary' }[sev] || 'badge-secondary'; },
  _stateClass(state) { return { ok: 'badge-success', warning: 'badge-warning', critical: 'badge-danger', unknown: 'badge-secondary' }[state] || 'badge-secondary'; },
  _stateLabel(state) { return ['ok', 'warning', 'critical', 'unknown'].includes(state) ? this._t('state.' + state) : this._t('state.unknown'); },
  _kindLabel(kind) {
    const key = 'reverseProxy.finding.' + kind;
    const label = i18n.t(key);
    return label === key ? String(kind) : label;
  },
  _sourceLabel(source) {
    const key = 'reverseProxy.source.' + source;
    const label = i18n.t(key);
    return label === key ? String(source || '') : label;
  },
  _fmtDate(value) {
    if (!value) return '';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
  },
  _loading() { return `<div class="empty-msg"><i class="fas fa-spinner fa-spin"></i>${this._esc(i18n.t('common.loading'))}</div>`; },
  _errorHtml(err) { return `<div class="empty-msg is-error"><i class="fas fa-exclamation-triangle"></i>${this._esc(err && err.message ? err.message : this._t('errors.load'))}</div>`; },
  _emptyHtml(text, icon) { return `<div class="empty-msg"><i class="fas ${icon || 'fa-random'}"></i>${this._esc(text)}</div>`; },

  async render(container) {
    this._container = container;
    this._seq++;
    const tabs = ['overview', 'routers', 'certificates', 'findings'];
    container.innerHTML = `<div class="page-header"><div><h1><i class="fas fa-random"></i> ${this._esc(this._t('title'))}</h1><div class="text-muted text-sm">${this._esc(this._t('subtitle'))}</div></div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button id="rp-refresh" class="btn btn-sm btn-secondary"><i class="fas fa-sync"></i> ${this._esc(this._t('actions.refresh'))}</button></div></div><div class="tabs" id="rp-tabs" style="display:flex;gap:6px;margin-bottom:14px;flex-wrap:wrap">${tabs.map(tab => `<button type="button" class="btn btn-sm ${tab === this._tab ? 'btn-primary' : 'btn-secondary'}" data-tab="${tab}">${this._esc(this._t('tabs.' + tab))}</button>`).join('')}</div><div id="rp-content"></div>`;
    container.querySelector('#rp-refresh').addEventListener('click', () => this._reload());
    container.querySelectorAll('#rp-tabs [data-tab]').forEach(btn => btn.addEventListener('click', () => {
      this._tab = btn.getAttribute('data-tab');
      container.querySelectorAll('#rp-tabs [data-tab]').forEach(b => {
        const active = b.getAttribute('data-tab') === this._tab;
        b.classList.toggle('btn-primary', active);
        b.classList.toggle('btn-secondary', !active);
      });
      this._renderTab();
    }));
    await this._reload();
  },

  async _reload() {
    const target = this._container?.querySelector('#rp-content');
    if (!target) return;
    target.innerHTML = this._loading();
    const seq = ++this._seq;
    try {
      const [res, hosts] = await Promise.all([
        Api.get('/reverse-proxy/instances'),
        Api.getHosts().catch(() => []),
      ]);
      if (seq !== this._seq || !this._container) return;
      this._instances = res.instances || [];
      this._hostNames = {};
      (hosts || []).forEach(h => { this._hostNames[h.id] = h.name; });
      this._hostList = hosts || [];
      this._snapshots = {};
      if (!this._instances.some(i => i.id === this._selectedId)) this._selectedId = this._instances[0]?.id ?? null;
      await this._renderTab();
    } catch (err) {
      if (seq === this._seq && this._container) target.innerHTML = this._errorHtml(err);
    }
  },

  async _renderTab() {
    const target = this._container?.querySelector('#rp-content');
    if (!target) return;
    const seq = ++this._seq;
    if (this._tab === 'overview') return this._renderOverview(target);
    if (!this._instances.length) { target.innerHTML = this._overviewEmpty(); this._bindDetectAll(target); return; }
    target.innerHTML = `<div id="rp-selector"></div><div id="rp-tab-body">${this._loading()}</div>`;
    this._renderSelector(target.querySelector('#rp-selector'));
    const body = target.querySelector('#rp-tab-body');
    try {
      const html = await this._tabHtml(this._tab);
      if (seq !== this._seq || !this._container) return;
      body.innerHTML = html;
      this._bindTab(body);
    } catch (err) {
      if (seq === this._seq && this._container) body.innerHTML = this._errorHtml(err);
    }
  },

  _renderSelector(el) {
    if (!el || this._instances.length < 2) return;
    el.innerHTML = `<label class="text-muted text-sm" style="display:inline-block;margin-bottom:10px">${this._esc(this._t('instance.select'))} <select id="rp-instance" class="form-control" style="width:auto;display:inline-block">${this._instances.map(i => `<option value="${this._esc(i.id)}"${i.id === this._selectedId ? ' selected' : ''}>${this._esc(i.containerName)} · ${this._esc(this._hostNames[i.hostId] || i.hostId)}</option>`).join('')}</select></label>`;
    el.querySelector('#rp-instance').addEventListener('change', ev => {
      const raw = ev.target.value;
      const found = this._instances.find(i => String(i.id) === raw);
      this._selectedId = found ? found.id : this._selectedId;
      this._renderTab();
    });
  },

  async _tabHtml(tab) {
    const inst = this._sel();
    if (!inst) return this._emptyHtml(this._t('overview.emptyTitle'));
    const id = encodeURIComponent(inst.id);
    if (tab === 'routers') {
      const snap = await this._loadSnapshot(inst.id);
      return this._routersHtml(snap);
    }
    if (tab === 'certificates') {
      const res = await Api.get(`/reverse-proxy/instances/${id}/certificates`);
      this._certs = res.certificates || [];
      return this._certsShellHtml();
    }
    const res = await Api.get(`/reverse-proxy/instances/${id}/findings${this._showResolved ? '?include_resolved=1' : ''}`);
    this._findings = res.findings || [];
    return this._findingsHtml();
  },

  async _loadSnapshot(instanceId) {
    if (!this._snapshots[instanceId]) this._snapshots[instanceId] = await Api.get(`/reverse-proxy/instances/${encodeURIComponent(instanceId)}/routers`);
    return this._snapshots[instanceId];
  },

  _bindTab(body) {
    if (this._tab === 'routers') {
      const input = body.querySelector('#rp-filter');
      input.addEventListener('input', () => {
        this._filters.routers = input.value;
        this._applyRouterFilter(body);
      });
      this._applyRouterFilter(body);
    } else if (this._tab === 'certificates') {
      const input = body.querySelector('#rp-filter');
      input.addEventListener('input', () => { this._filters.certs = input.value; this._redrawCerts(body); });
      this._redrawCerts(body);
    } else if (this._tab === 'findings') {
      body.querySelector('#rp-show-resolved')?.addEventListener('change', ev => { this._showResolved = ev.target.checked === true; this._renderTab(); });
      body.querySelectorAll('[data-ack]').forEach(btn => btn.addEventListener('click', () => this._acknowledge(btn)));
    }
  },

  /* ---------- Overview ---------- */

  _overviewEmpty() {
    return `<div class="card" style="padding:24px;text-align:center"><i class="fas fa-random" style="font-size:28px;opacity:.5"></i><h3 style="margin:10px 0 6px">${this._esc(this._t('overview.emptyTitle'))}</h3><div class="text-muted" style="max-width:560px;margin:0 auto 14px">${this._esc(this._t('overview.emptyText'))}</div>${this._canOperate() ? `<button id="rp-detect-all" class="btn btn-primary"${this._detecting ? ' disabled' : ''}><i class="fas fa-search"></i> ${this._esc(this._detecting ? this._t('actions.detecting') : this._t('actions.detectAll'))}</button>` : ''}</div>`;
  },

  _bindDetectAll(root) {
    root.querySelector('#rp-detect-all')?.addEventListener('click', () => this._detectAll());
  },

  async _detectAll() {
    if (!this._canOperate() || this._detecting) return;
    this._detecting = true;
    this._renderTab();
    let found = 0;
    try {
      const hosts = (this._hostList || []).filter(h => h.isActive !== false);
      for (const host of hosts) {
        try {
          const res = await Api.post(`/reverse-proxy/hosts/${encodeURIComponent(host.id)}/detect`);
          found += (res.detected || []).length;
        } catch (err) { Toast.error(`${host.name}: ${err.message}`); }
      }
      Toast.success(this._t('overview.detectDone', { count: found }));
    } finally {
      this._detecting = false;
    }
    await this._reload();
  },

  async _renderOverview(target) {
    if (!this._instances.length) { target.innerHTML = this._overviewEmpty(); this._bindDetectAll(target); return; }
    const seq = this._seq;
    // Critical findings are fetched per instance that reports any (small payloads).
    const withCritical = this._instances.filter(i => !i.ignored && (i.findings?.critical || 0) > 0);
    let critRows = [];
    try {
      const lists = await Promise.all(withCritical.map(inst => Api.get(`/reverse-proxy/instances/${encodeURIComponent(inst.id)}/findings`).then(r => (r.findings || []).filter(f => f.severity === 'critical').map(f => ({ inst, f })))));
      critRows = lists.flat();
      if (!this._snapshots[this._sel()?.id]) await this._loadSnapshot(this._sel().id).catch(() => null);
    } catch (err) {
      if (seq === this._seq) target.innerHTML = this._errorHtml(err);
      return;
    }
    if (seq !== this._seq || !this._container) return;
    const sel = this._sel();
    target.innerHTML = `${this._partialBannerHtml(this._snapshots[sel?.id])}${this._criticalHtml(critRows)}${this._instances.map(i => this._instanceCardHtml(i)).join('')}`;
    this._bindOverview(target);
  },

  _partialBannerHtml(snap) {
    const partial = snap?.partial || [];
    if (!partial.length) return '';
    const sources = partial.map(p => {
      const key = 'reverseProxy.partial.' + p.source;
      const name = i18n.t(key) === key ? p.source : i18n.t(key);
      return p.reason ? `${name} (${p.reason})` : name;
    }).join(', ');
    return `<div class="alert alert-info" style="margin-bottom:14px"><strong>${this._esc(this._t('partial.title'))}</strong><div>${this._esc(this._t('partial.text', { sources }))}</div></div>`;
  },

  _criticalHtml(rows) {
    if (!rows.length) return '';
    return `<div class="card" style="padding:14px;margin-bottom:14px;border-left:4px solid var(--danger, #dc3545)"><strong><i class="fas fa-exclamation-circle"></i> ${this._esc(this._t('overview.criticalTitle'))}</strong><ul style="margin:8px 0 0 18px;display:grid;gap:4px">${rows.map(({ inst, f }) => `<li><span class="badge badge-danger">${this._esc(this._kindLabel(f.kind))}</span> <code>${this._esc(f.targetRef)}</code> <span class="text-muted text-sm">· ${this._esc(inst.containerName)}</span></li>`).join('')}</ul></div>`;
  },

  _instanceCardHtml(inst) {
    const canOp = this._canOperate();
    const providers = [];
    if (inst.providers?.docker) providers.push(this._t('provider.docker'));
    if (inst.providers?.file) providers.push(this._t('provider.file'));
    if (inst.providers?.swarm) providers.push(this._t('provider.swarm'));
    const apiKey = 'apiMethod.' + (inst.apiAccessMethod || 'none');
    const flavor = [inst.flavor, inst.version].filter(Boolean).join(' · ');
    const f = inst.findings || {};
    const scanning = !!this._busy[inst.id];
    const none = this._t('instance.noValue');
    return `<div class="card" style="padding:16px;margin-bottom:12px${inst.ignored ? ';opacity:.6' : ''}" data-instance="${this._esc(inst.id)}">
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
        <div><strong><i class="fas fa-random" aria-hidden="true"></i> ${this._esc(inst.containerName)}</strong>
          ${flavor ? `<span class="badge badge-secondary" style="margin-left:6px">${this._esc(flavor)}</span>` : ''}
          ${inst.ignored ? `<span class="badge badge-secondary" style="margin-left:6px">${this._esc(this._t('instance.ignored'))}</span>` : ''}
          <div class="text-muted text-sm">${this._esc(this._t('instance.host'))}: ${this._esc(this._hostNames[inst.hostId] || inst.hostId)}</div></div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          ${f.critical ? `<span class="badge badge-danger">${this._esc(f.critical)} ${this._esc(this._t('instance.critical'))}</span>` : ''}
          ${f.warning ? `<span class="badge badge-warning">${this._esc(f.warning)} ${this._esc(this._t('instance.warning'))}</span>` : ''}
          <span class="badge badge-secondary">${this._esc(inst.certificates ?? 0)} ${this._esc(this._t('instance.certificates'))}</span>
          ${canOp ? `<button class="btn btn-sm btn-primary" data-scan="${this._esc(inst.id)}"${scanning ? ' disabled' : ''}><i class="fas ${scanning ? 'fa-spinner fa-spin' : 'fa-sync'}"></i> ${this._esc(scanning ? this._t('actions.scanning') : this._t('actions.scan'))}</button>` : ''}
          ${this._isAdmin() ? `<button class="btn btn-sm btn-secondary" data-remove="${this._esc(inst.id)}" title="${this._esc(this._t('actions.remove'))}"><i class="fas fa-trash"></i></button>` : ''}
        </div>
      </div>
      <div class="text-sm" style="margin-top:10px;display:grid;gap:4px">
        <div><span class="text-muted">${this._esc(this._t('instance.providers'))}:</span> ${this._esc(providers.join(', ') || none)}</div>
        <div><span class="text-muted">${this._esc(this._t('instance.apiAccess'))}:</span> ${this._esc(this._t(apiKey))}${inst.apiPort ? ` (:${this._esc(inst.apiPort)})` : ''}</div>
        <div><span class="text-muted">${this._esc(this._t('instance.networks'))}:</span> ${this._esc((inst.networks || []).join(', ') || none)}</div>
        <div><span class="text-muted">${this._esc(this._t('instance.lastScan'))}:</span> ${this._esc(inst.lastScanAt ? this._fmtDate(inst.lastScanAt) : this._t('instance.never'))}</div>
        ${inst.lastError ? `<div class="alert alert-warning" style="margin:4px 0 0"><i class="fas fa-exclamation-triangle"></i> <strong>${this._esc(this._t('instance.lastError'))}</strong>${inst.lastScanAt ? ` (${this._esc(this._fmtDate(inst.lastScanAt))})` : ''}: ${this._esc(inst.lastError)}</div>` : ''}
      </div>
      ${this._isAdmin() ? `<div style="margin-top:10px;display:grid;gap:4px">
        <label class="text-sm"><input type="checkbox" data-setting="acme_read_enabled" data-id="${this._esc(inst.id)}"${inst.acmeReadEnabled ? ' checked' : ''}> ${this._esc(this._t('instance.acmeOptIn'))}</label>
        <div class="text-muted text-sm" style="margin-left:20px">${this._esc(this._t('instance.acmeHint'))}</div>
        <label class="text-sm"><input type="checkbox" data-setting="ignored" data-id="${this._esc(inst.id)}"${inst.ignored ? ' checked' : ''}> ${this._esc(this._t('instance.ignored'))}</label>
      </div>` : ''}
    </div>`;
  },

  _bindOverview(root) {
    root.querySelectorAll('[data-scan]').forEach(btn => btn.addEventListener('click', () => this._scan(btn.getAttribute('data-scan'))));
    root.querySelectorAll('[data-setting]').forEach(box => box.addEventListener('change', () => this._saveSetting(box)));
    root.querySelectorAll('[data-remove]').forEach(btn => btn.addEventListener('click', () => this._remove(btn.getAttribute('data-remove'))));
  },

  async _remove(rawId) {
    const inst = this._instances.find(i => String(i.id) === String(rawId));
    if (!inst || !this._isAdmin()) return;
    const ok = await Modal.confirm(this._t('instance.removeConfirm', { name: inst.containerName }), {
      danger: true, confirmText: this._t('actions.remove'),
    });
    if (!ok) return;
    try {
      await Api.delete(`/reverse-proxy/instances/${encodeURIComponent(inst.id)}`);
      Toast.success(this._t('instance.removed'));
    } catch (err) {
      Toast.error(err.message);
    }
    await this._reload();
  },

  async _scan(rawId) {
    const inst = this._instances.find(i => String(i.id) === String(rawId));
    if (!inst || !this._canOperate() || this._busy[inst.id]) return;
    this._busy[inst.id] = true;
    this._renderTab();
    try {
      const res = await Api.post(`/reverse-proxy/instances/${encodeURIComponent(inst.id)}/scan`);
      Toast.success(this._t('scan.done', { findings: res.findings?.active ?? 0, routers: res.routers ?? 0 }));
    } catch (err) {
      Toast.error(`${this._t('scan.failed')}: ${err.message}`);
    } finally {
      delete this._busy[inst.id];
    }
    await this._reload();
  },

  async _saveSetting(box) {
    if (!this._isAdmin()) return;
    const key = box.getAttribute('data-setting');
    const inst = this._instances.find(i => String(i.id) === box.getAttribute('data-id'));
    if (!inst || !['acme_read_enabled', 'ignored'].includes(key)) return;
    const value = box.checked === true;
    box.disabled = true;
    try {
      await Api.put(`/reverse-proxy/instances/${encodeURIComponent(inst.id)}/settings`, { [key]: value });
      if (key === 'acme_read_enabled') inst.acmeReadEnabled = value; else inst.ignored = value;
      Toast.success(this._t('instance.settingsSaved'));
    } catch (err) {
      box.checked = !value;
      Toast.error(err.message);
    } finally {
      box.disabled = false;
    }
  },

  /* ---------- Routers ---------- */

  _routersHtml(snap) {
    const chains = snap?.chains || [];
    const banner = this._partialBannerHtml(snap);
    if (!chains.length) return banner + this._emptyHtml(this._t('routers.empty'));
    const rows = [];
    chains.forEach(chain => {
      const ups = chain.upstreams && chain.upstreams.length ? chain.upstreams : [null];
      ups.forEach((up, idx) => rows.push(this._routerRowHtml(chain, up, idx === 0)));
    });
    return `${banner}<div style="margin-bottom:10px"><input id="rp-filter" type="search" class="form-control" style="max-width:320px" placeholder="${this._esc(this._t('filter'))}" value="${this._esc(this._filters.routers)}"></div>
      <div class="table-wrap" style="overflow-x:auto"><table class="table"><thead><tr><th>${this._esc(this._t('routers.router'))}</th><th>${this._esc(this._t('routers.rule'))}</th><th>${this._esc(this._t('routers.service'))}</th><th>${this._esc(this._t('routers.upstream'))}</th><th>${this._esc(this._t('routers.state'))}</th></tr></thead><tbody id="rp-router-rows">${rows.join('')}</tbody></table></div><div id="rp-no-match" class="empty-msg" style="display:none">${this._esc(this._t('routers.noMatch'))}</div>`;
  },

  _routerRowHtml(chain, up, first) {
    const search = [chain.router, chain.rule, (chain.hosts || []).join(' '), chain.service, up?.container?.name, up?.url].filter(Boolean).join(' ').toLowerCase();
    const c = up?.container;
    let upstream;
    if (!up) upstream = `<span class="text-muted">${this._esc(this._t('routers.noUpstream'))}</span>`;
    else {
      const name = c ? (c.id ? `<a href="#/containers/${encodeURIComponent(c.id)}">${this._esc(c.name || c.id)}</a>` : this._esc(c.name)) : '';
      const parts = [];
      if (up.url) parts.push(`<code>${this._esc(up.url)}</code>`);
      if (name) parts.push(name);
      if (up.network) parts.push(`<span class="text-muted">${this._esc(up.network)}</span>`);
      upstream = parts.join(' → ');
    }
    const state = up ? up.state : chain.state;
    const label = up?.findingKind ? this._kindLabel(up.findingKind) : this._stateLabel(state);
    return `<tr data-search="${this._esc(search)}">
      <td>${first ? `<strong>${this._esc(chain.router)}</strong> <span class="badge badge-secondary">${this._esc(this._sourceLabel(chain.source))}</span>` : ''}</td>
      <td>${first ? `<code>${this._esc(chain.rule)}</code>${(chain.hosts || []).length ? `<div class="text-muted text-sm">${this._esc(chain.hosts.join(', '))}</div>` : ''}` : ''}</td>
      <td>${first ? this._esc(chain.service) : ''}</td>
      <td>${upstream}</td>
      <td><span class="badge ${this._stateClass(state)}">${this._esc(label)}</span></td></tr>`;
  },

  _applyRouterFilter(body) {
    const needle = this._filters.routers.trim().toLowerCase();
    let visible = 0;
    body.querySelectorAll('#rp-router-rows tr').forEach(tr => {
      const show = !needle || (tr.getAttribute('data-search') || '').includes(needle);
      tr.style.display = show ? '' : 'none';
      if (show) visible++;
    });
    const none = body.querySelector('#rp-no-match');
    if (none) none.style.display = visible ? 'none' : '';
  },

  /* ---------- Certificates ---------- */

  _certsShellHtml() {
    if (!this._certs.length) return this._emptyHtml(this._t('certs.empty'), 'fa-certificate');
    return `<div style="margin-bottom:10px"><input id="rp-filter" type="search" class="form-control" style="max-width:320px" placeholder="${this._esc(this._t('filter'))}" value="${this._esc(this._filters.certs)}"></div><div class="table-wrap" style="overflow-x:auto" id="rp-certs"></div>`;
  },

  _redrawCerts(body) {
    const holder = body.querySelector('#rp-certs');
    if (!holder) return;
    const needle = this._filters.certs.trim().toLowerCase();
    const dir = this._certSortAsc ? 1 : -1;
    const list = this._certs
      .filter(c => !needle || [c.mainDomain, (c.sans || []).join(' '), c.issuer, c.resolver, c.source].filter(Boolean).join(' ').toLowerCase().includes(needle))
      .sort((a, b) => {
        const av = a.daysRemaining === null || a.daysRemaining === undefined ? Infinity : a.daysRemaining;
        const bv = b.daysRemaining === null || b.daysRemaining === undefined ? Infinity : b.daysRemaining;
        if (av === bv) return 0;
        return (av < bv ? -1 : 1) * dir;
      });
    if (!list.length) { holder.innerHTML = this._emptyHtml(this._t('certs.noMatch'), 'fa-certificate'); return; }
    holder.innerHTML = `<table class="table"><thead><tr><th>${this._esc(this._t('certs.domain'))}</th><th>${this._esc(this._t('certs.sans'))}</th><th>${this._esc(this._t('certs.issuer'))}</th><th>${this._esc(this._t('certs.resolver'))}</th><th>${this._esc(this._t('certs.source'))}</th><th>${this._esc(this._t('certs.served'))}</th><th><button type="button" id="rp-sort-exp" class="btn btn-sm btn-secondary">${this._esc(this._t('certs.expires'))} <i class="fas ${this._certSortAsc ? 'fa-sort-up' : 'fa-sort-down'}"></i></button></th></tr></thead><tbody>${list.map(c => this._certRowHtml(c)).join('')}</tbody></table>`;
    holder.querySelector('#rp-sort-exp').addEventListener('click', () => { this._certSortAsc = !this._certSortAsc; this._redrawCerts(body); });
  },

  _certRowHtml(c) {
    const days = c.daysRemaining;
    const hasDays = days !== null && days !== undefined;
    let cls = 'badge-secondary';
    if (hasDays) cls = days < 7 ? 'badge-danger' : days < 30 ? 'badge-warning' : 'badge-success';
    const dayText = !hasDays ? '' : days < 0 ? this._t('certs.expired', { days: Math.abs(days) }) : this._t('certs.daysLeft', { days });
    const sans = c.sans || [];
    return `<tr>
      <td><strong>${this._esc(c.mainDomain)}</strong></td>
      <td title="${this._esc(sans.join(', '))}">${this._esc(sans.length)}</td>
      <td>${this._esc(c.issuer)}${c.caEnv ? ` <span class="text-muted text-sm">(${this._esc(c.caEnv)})</span>` : ''}</td>
      <td>${this._esc(c.resolver)}</td>
      <td><span class="badge badge-secondary">${this._esc(this._sourceLabel(c.source))}</span></td>
      <td>${c.served ? '<i class="fas fa-check-circle" style="color:var(--success, #28a745)" aria-hidden="true"></i>' : ''}</td>
      <td>${c.notAfter ? this._esc(this._fmtDate(c.notAfter)) : ''} <span class="badge ${cls}">${this._esc(dayText || '—')}</span></td></tr>`;
  },

  /* ---------- Findings ---------- */

  _detailsSummary(f) {
    const d = f.details && typeof f.details === 'object' ? f.details : {};
    if (f.kind === 'upstream_ambiguous_alias' && (d.containerCount !== undefined || Array.isArray(d.containers))) {
      const list = (d.containers || []).map(x => (x && typeof x === 'object' ? x.name || x.id : x));
      return this._t('findings.containers', { count: d.containerCount ?? list.length, names: list.slice(0, 3).join(', ') });
    }
    if (f.kind === 'upstream_unreachable_network' && (d.container || d.networks)) {
      const cont = d.container && typeof d.container === 'object' ? d.container.name || d.container.id : d.container;
      const parts = [];
      if (cont) parts.push(`${this._t('findings.container')}: ${cont}`);
      if (Array.isArray(d.networks)) parts.push(`${this._t('findings.networks')}: ${d.networks.join(', ')}`);
      return parts.join('; ');
    }
    let text = '';
    try { text = JSON.stringify(f.details); } catch { text = ''; }
    if (!text || text === '{}' || text === 'null' || text === undefined) return '';
    return text.length > 200 ? text.slice(0, 200) + '…' : text;
  },

  _findingsHtml() {
    const canOp = this._canOperate();
    const toggle = `<label class="text-sm" style="display:inline-block;margin-bottom:10px"><input type="checkbox" id="rp-show-resolved"${this._showResolved ? ' checked' : ''}> ${this._esc(this._t('actions.showResolved'))}</label>`;
    if (!this._findings.length) return toggle + this._emptyHtml(this._t('findings.empty'), 'fa-check-circle');
    const rows = this._findings.map(f => {
      const resolved = !!f.resolvedAt;
      let ack = '';
      if (f.acknowledgedBy) ack = `<span class="text-muted text-sm">${this._esc(this._t('findings.ackBy', { user: f.acknowledgedBy }))}</span>`;
      else if (canOp && !resolved) ack = `<button class="btn btn-sm btn-secondary" data-ack="${this._esc(f.id)}">${this._esc(this._t('actions.acknowledge'))}</button>`;
      return `<tr${resolved ? ' style="opacity:.55"' : ''}>
        <td><span class="badge ${this._sevClass(f.severity)}">${this._esc(this._t('severity.' + (['critical', 'warning', 'info'].includes(f.severity) ? f.severity : 'info')))}</span></td>
        <td>${this._esc(this._kindLabel(f.kind))}${resolved ? ` <span class="badge badge-secondary">${this._esc(this._t('findings.resolved'))} ${this._esc(this._fmtDate(f.resolvedAt))}</span>` : ''}</td>
        <td><code>${this._esc(f.targetRef)}</code></td>
        <td class="text-sm">${this._esc(this._detailsSummary(f))}</td>
        <td class="text-sm">${this._esc(this._fmtDate(f.firstSeen))}</td>
        <td class="text-sm">${this._esc(this._fmtDate(f.lastSeen))}</td>
        <td>${ack}</td></tr>`;
    }).join('');
    return `${toggle}<div class="table-wrap" style="overflow-x:auto"><table class="table"><thead><tr><th>${this._esc(this._t('findings.severity'))}</th><th>${this._esc(this._t('findings.kind'))}</th><th>${this._esc(this._t('findings.target'))}</th><th>${this._esc(this._t('findings.details'))}</th><th>${this._esc(this._t('findings.firstSeen'))}</th><th>${this._esc(this._t('findings.lastSeen'))}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  },

  async _acknowledge(btn) {
    if (!this._canOperate()) return;
    const id = btn.getAttribute('data-ack');
    btn.disabled = true;
    try {
      await Api.post(`/reverse-proxy/findings/${encodeURIComponent(id)}/acknowledge`);
      Toast.success(this._t('findings.acknowledged'));
      await this._renderTab();
    } catch (err) {
      btn.disabled = false;
      Toast.error(err.message);
    }
  },

  destroy() { this._container = null; this._seq++; },
};

if (typeof module !== 'undefined' && module.exports) module.exports = ReverseProxyPage;
