'use strict';

// The UI is part of the normal logged-in app. This module never decides who is
// the owner: it asks the Edge Function, which validates the session against the
// server-only OWNER_USER_ID secret before returning even one client field.
(function createOwnerDashboard() {
  const endpoint = 'https://lazpjqivgjjafmyjmvjd.supabase.co/functions/v1/owner-dashboard';
  const navigation = [...document.querySelectorAll('[data-owner-nav]')];
  const panels = {
    loading: document.getElementById('owner-loading-panel'),
    error: document.getElementById('owner-error-panel'),
    dashboard: document.getElementById('owner-dashboard-panel'),
  };
  const refreshButton = document.getElementById('owner-refresh-button');
  const retryButton = document.getElementById('owner-retry-button');
  const statusFilter = document.getElementById('owner-status-filter');
  const clientRows = document.getElementById('owner-client-rows');
  const emptyState = document.getElementById('owner-empty-state');

  let accessGranted = false;
  let dashboardData = null;
  let requestGeneration = 0;
  let checkedUserId = null;
  let accessCheckPromise = null;

  function showPanel(name) {
    Object.entries(panels).forEach(([panelName, element]) => {
      if (element) element.hidden = panelName !== name;
    });
  }

  function setNavigationVisible(visible) {
    navigation.forEach(element => { element.hidden = !visible; });
  }

  function reset() {
    requestGeneration += 1;
    accessGranted = false;
    dashboardData = null;
    checkedUserId = null;
    accessCheckPromise = null;
    setNavigationVisible(false);
    clientRows?.replaceChildren();
    Object.values(panels).forEach(panel => { if (panel) panel.hidden = true; });
  }

  function formatDate(value, options = {}) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      ...(options.withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
    }).format(date);
  }

  function statusLabel(status) {
    const labels = {
      active: 'Paying',
      trialing: 'Trial',
      past_due: 'Past due',
      unpaid: 'Unpaid',
      canceled: 'Canceled',
      inactive: 'Non-paying',
      free: 'Non-paying',
    };
    return labels[status] || 'Non-paying';
  }

  function planLabel(planType) {
    if (planType === 'monthly') return 'Monthly';
    if (planType === 'yearly') return 'Yearly';
    return 'Free';
  }

  function periodLabel(account) {
    if (!account.current_period_end) return '—';
    const date = formatDate(account.current_period_end);
    if (account.cancel_at_period_end || account.status === 'canceled') return `Ends ${date}`;
    if (account.status === 'active' || account.status === 'trialing') return `Renews ${date}`;
    return date;
  }

  function addCell(row, label, value, className = '') {
    const cell = document.createElement('td');
    cell.dataset.label = label;
    cell.textContent = value;
    if (className) cell.className = className;
    row.appendChild(cell);
    return cell;
  }

  function addClientIdentityCell(row, account) {
    const cell = document.createElement('td');
    cell.dataset.label = 'Client';
    cell.className = 'owner-client-identity';

    if (account.client_name) {
      const name = document.createElement('strong');
      name.className = 'owner-client-name';
      name.textContent = account.client_name;
      cell.appendChild(name);
    }

    if (account.client_email) {
      const email = document.createElement('span');
      email.className = 'owner-client-email';
      email.textContent = account.client_email;
      cell.appendChild(email);
    }

    const alias = document.createElement('span');
    alias.className = 'owner-client-alias';
    alias.textContent = account.client_label;
    cell.appendChild(alias);
    row.appendChild(cell);
  }

  function matchesFilter(account, filter) {
    if (filter === 'all') return true;
    if (filter === 'active') return account.status === 'active';
    if (filter === 'trialing') return account.status === 'trialing';
    if (filter === 'attention') return account.status === 'past_due' || account.status === 'unpaid';
    if (filter === 'non-paying') return !['active', 'trialing', 'past_due', 'unpaid'].includes(account.status);
    return true;
  }

  function renderRows() {
    if (!clientRows || !statusFilter || !emptyState) return;
    const accounts = dashboardData?.clients || [];
    const visibleAccounts = accounts.filter(account => matchesFilter(account, statusFilter.value));
    const fragment = document.createDocumentFragment();

    visibleAccounts.forEach(account => {
      const row = document.createElement('tr');
      addClientIdentityCell(row, account);
      addCell(row, 'Joined', formatDate(account.joined_at));
      addCell(row, 'Last sign-in', formatDate(account.last_sign_in_at, { withTime: true }));
      addCell(row, 'Recorded sign-ins', dashboardData.audit_logs.observed ? String(account.recorded_login_count) : '—');
      addCell(row, 'Plan', planLabel(account.plan_type));

      const statusCell = document.createElement('td');
      statusCell.dataset.label = 'Status';
      const chip = document.createElement('span');
      const allowedStatuses = ['active', 'trialing', 'past_due', 'unpaid', 'canceled', 'inactive', 'free'];
      const safeStatus = allowedStatuses.includes(account.status) ? account.status : 'free';
      chip.className = `owner-status-chip owner-status-${safeStatus}`;
      chip.textContent = statusLabel(safeStatus);
      statusCell.appendChild(chip);
      row.appendChild(statusCell);

      addCell(row, 'Renews / ends', periodLabel(account));
      fragment.appendChild(row);
    });

    clientRows.replaceChildren(fragment);
    emptyState.hidden = visibleAccounts.length !== 0;
  }

  function setText(id, value) {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  }

  function renderDashboard(data) {
    dashboardData = data;
    setText('owner-summary-clients', String(data.summary.clients));
    setText('owner-summary-paying', String(data.summary.paying));
    setText('owner-summary-monthly', String(data.summary.monthly));
    setText('owner-summary-yearly', String(data.summary.yearly));
    setText('owner-summary-trials', String(data.summary.trials));
    setText('owner-summary-attention', String(data.summary.needs_attention));
    setText('owner-generated-at', `Updated ${formatDate(data.generated_at, { withTime: true })}`);

    const auditNote = document.getElementById('owner-audit-note');
    if (auditNote) {
      auditNote.textContent = data.audit_logs.observed
        ? `Recorded sign-ins come from retained Supabase Auth audit logs beginning ${formatDate(data.audit_logs.first_recorded_at)}. They are a retained-history count, not a guaranteed lifetime count.`
        : 'Recorded sign-in counts are unavailable because no database Auth login logs were found. Last sign-in dates are still available from Supabase Auth.';
    }
    renderRows();
  }

  async function currentSession() {
    const { data, error } = await _sbClient.auth.getSession();
    if (error) throw new Error('Your secure session could not be read.');
    return data.session;
  }

  async function request(action, session) {
    const response = await fetch(endpoint, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'omit',
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action }),
    });

    if (response.status === 401) {
      const error = new Error('Your session has expired. Please sign in again.');
      error.code = 'UNAUTHENTICATED';
      throw error;
    }
    if (response.status === 403) {
      const error = new Error('Owner access required.');
      error.code = 'FORBIDDEN';
      throw error;
    }
    if (!response.ok) throw new Error('The read-only client dashboard could not be loaded safely.');
    return response.json();
  }

  async function checkAccess(session) {
    if (!session?.user?.id) {
      reset();
      return false;
    }
    if (accessGranted && checkedUserId === session.user.id) return true;
    if (accessCheckPromise && checkedUserId === session.user.id) return accessCheckPromise;

    checkedUserId = session.user.id;
    const generation = ++requestGeneration;
    accessCheckPromise = (async () => {
      try {
        const result = await request('access-check', session);
        if (generation !== requestGeneration || result.owner !== true) return false;
        accessGranted = true;
        setNavigationVisible(true);
        if (new URLSearchParams(window.location.search).get('tab') === 'clients') open(false);
        return true;
      } catch (error) {
        if (generation !== requestGeneration) return false;
        accessGranted = false;
        setNavigationVisible(false);
        // A 403 is the expected response for every normal client account.
        if (error.code !== 'FORBIDDEN' && error.code !== 'UNAUTHENTICATED') {
          console.warn('Owner access check unavailable');
        }
        return false;
      } finally {
        if (checkedUserId === session.user.id) accessCheckPromise = null;
      }
    })();
    return accessCheckPromise;
  }

  async function load(force = false) {
    if (!accessGranted) return;
    if (dashboardData && !force) {
      showPanel('dashboard');
      return;
    }

    const generation = ++requestGeneration;
    showPanel('loading');
    if (refreshButton) refreshButton.disabled = true;

    try {
      const session = await currentSession();
      if (!session) throw Object.assign(new Error('Your session has expired. Please sign in again.'), { code: 'UNAUTHENTICATED' });
      const data = await request('dashboard', session);
      if (generation !== requestGeneration) return;
      renderDashboard(data);
      showPanel('dashboard');
    } catch (error) {
      if (generation !== requestGeneration) return;
      if (error.code === 'FORBIDDEN' || error.code === 'UNAUTHENTICATED') {
        reset();
        switchTab('overview');
        return;
      }
      setText('owner-error-message', error.message || 'The read-only dashboard could not be loaded safely.');
      showPanel('error');
    } finally {
      if (generation === requestGeneration && refreshButton) refreshButton.disabled = false;
    }
  }

  function open(pushState = true) {
    if (!accessGranted) return;
    document.getElementById('mob-more')?.classList.remove('open');
    document.getElementById('import-section').style.display = 'none';
    document.getElementById('dashboard').style.display = 'block';
    switchTab('clients', pushState);
  }

  refreshButton?.addEventListener('click', () => load(true));
  retryButton?.addEventListener('click', () => load(true));
  statusFilter?.addEventListener('change', renderRows);

  window.BarbellisticsOwner = {
    checkAccess,
    hasAccess: () => accessGranted,
    load,
    open,
    reset,
  };

  window.addEventListener('DOMContentLoaded', async () => {
    try {
      await checkAccess(await currentSession());
    } catch {
      reset();
    }
    _sbClient.auth.onAuthStateChange((_event, session) => {
      if (session) checkAccess(session);
      else reset();
    });
  });
})();
