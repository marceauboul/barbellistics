// One dropdown for the desktop app. Every native <select> keeps its value, label, form role and
// change events, but opens the same list as the Strength Progress exercise picker (.combo-list)
// instead of the system menu, so every dropdown looks and behaves alike. Desktop only.
(() => {
  'use strict';
  const GAP = 4;
  const EDGE = 8;
  const MAX_HEIGHT = 260;
  let list = null;
  let owner = null;
  let items = [];
  let active = -1;
  let typed = '';
  let typedAt = 0;

  const isSelect = target => target instanceof HTMLSelectElement && !target.multiple && target.size <= 1;
  const visibleOptions = select => [...select.options].filter(option => !option.hidden && getComputedStyle(option).display !== 'none');
  const labelOf = select => select.getAttribute('aria-label') || select.labels?.[0]?.textContent.trim() || 'Options';

  function ensureList() {
    if (list) return list;
    list = document.createElement('div');
    list.id = 'ds-select-list';
    list.className = 'combo-list ds-select-list';
    list.setAttribute('role', 'listbox');
    // Focus stays on the select, so keyboard users and screen readers keep their place.
    list.addEventListener('mousedown', event => event.preventDefault());
    list.addEventListener('click', event => {
      const item = event.target.closest('.combo-item');
      if (item) choose(Number(item.dataset.index));
    });
    list.addEventListener('mousemove', event => {
      const item = event.target.closest('.combo-item');
      if (item && Number(item.dataset.index) !== active) highlight(Number(item.dataset.index), false);
    });
    document.body.append(list);
    return list;
  }

  function place() {
    if (!list || !owner) return;
    const anchor = owner.getBoundingClientRect();
    list.style.minWidth = `${Math.round(anchor.width)}px`;
    list.style.maxHeight = '';
    const below = innerHeight - anchor.bottom - GAP - EDGE;
    const above = anchor.top - GAP - EDGE;
    const natural = Math.min(list.scrollHeight, MAX_HEIGHT);
    const upward = natural > below && above > below;
    const height = Math.min(natural, upward ? above : below);
    list.style.maxHeight = `${Math.max(height, 80)}px`;
    const width = list.offsetWidth;
    list.style.left = `${Math.round(Math.max(EDGE, Math.min(anchor.left, innerWidth - width - EDGE)))}px`;
    list.style.top = `${Math.round(upward ? anchor.top - GAP - list.offsetHeight : anchor.bottom + GAP)}px`;
    list.classList.toggle('is-above', upward);
  }

  function open(select) {
    if (select.disabled) return;
    close();
    owner = select;
    items = visibleOptions(select);
    const box = ensureList();
    box.replaceChildren(...items.map((option, index) => {
      const item = document.createElement('div');
      item.className = 'combo-item';
      item.id = `ds-select-item-${index}`;
      item.dataset.index = String(index);
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(option.selected));
      if (option.disabled) item.setAttribute('aria-disabled', 'true');
      item.textContent = option.textContent.trim();
      return item;
    }));
    box.setAttribute('aria-label', labelOf(select));
    box.classList.add('open');
    select.setAttribute('aria-expanded', 'true');
    select.setAttribute('aria-controls', box.id);
    place();
    highlight(Math.max(0, items.findIndex(option => option.selected)), true);
  }

  function close() {
    if (!owner) return;
    list.classList.remove('open', 'is-above');
    list.replaceChildren();
    owner.setAttribute('aria-expanded', 'false');
    owner.removeAttribute('aria-activedescendant');
    owner = null;
    items = [];
    active = -1;
  }

  function highlight(index, scroll) {
    if (!items.length) return;
    active = Math.max(0, Math.min(index, items.length - 1));
    for (const item of list.children) item.classList.toggle('active', Number(item.dataset.index) === active);
    const current = list.children[active];
    owner.setAttribute('aria-activedescendant', current.id);
    // Scroll the list itself only: scrollIntoView would also scroll the page or dialog behind it.
    if (scroll) {
      const top = current.offsetTop;
      const bottom = top + current.offsetHeight;
      if (top < list.scrollTop) list.scrollTop = top;
      else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
    }
  }

  // Step over disabled options; stay put at either end.
  function move(from, step) {
    for (let index = from + step; index >= 0 && index < items.length; index += step) if (!items[index].disabled) return index;
    return from;
  }

  function choose(index) {
    const select = owner;
    const option = items[index];
    if (!select || !option || option.disabled) return;
    const changed = !option.selected;
    close();
    if (!select.isConnected) return;
    select.focus({ preventScroll: true });
    if (!changed) return;
    option.selected = true;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function typeAhead(key) {
    const now = Date.now();
    typed = now - typedAt > 700 ? key : typed + key;
    typedAt = now;
    const query = typed.toLowerCase();
    const order = items.map((_, offset) => (active + (typed.length === 1 ? 1 : 0) + offset) % items.length);
    const match = order.find(index => !items[index].disabled && items[index].textContent.trim().toLowerCase().startsWith(query));
    if (match !== undefined) highlight(match, true);
  }

  window.addEventListener('mousedown', event => {
    if (owner && list.contains(event.target)) return;
    if (event.button === 0 && isSelect(event.target)) {
      // The system menu opens on mousedown; ours replaces it.
      event.preventDefault();
      const select = event.target;
      const reopen = owner !== select;
      close();
      select.focus({ preventScroll: true });
      if (reopen) open(select);
      return;
    }
    close();
  }, true);

  window.addEventListener('keydown', event => {
    if (owner) {
      const page = Math.max(1, Math.floor(list.clientHeight / (list.firstElementChild?.offsetHeight || 30)) - 1);
      const keys = {
        ArrowDown: () => highlight(move(active, 1), true),
        ArrowUp: () => highlight(move(active, -1), true),
        PageDown: () => highlight(active + page, true),
        PageUp: () => highlight(active - page, true),
        Home: () => highlight(move(-1, 1), true),
        End: () => highlight(move(items.length, -1), true),
        Enter: () => choose(active),
        ' ': () => (typed && Date.now() - typedAt < 700 ? typeAhead(' ') : choose(active)),
        Escape: () => close(),
      };
      if (event.key === 'Tab') { close(); return; }
      const action = keys[event.key] || (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey ? () => typeAhead(event.key) : null);
      if (!action) return;
      // Escape closes the list only, not the dialog or page behind it.
      event.preventDefault();
      event.stopImmediatePropagation();
      action();
      return;
    }
    if (isSelect(event.target) && !event.metaKey && !event.ctrlKey && [' ', 'Enter', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      open(event.target);
    }
  }, true);

  window.addEventListener('focusout', event => { if (event.target === owner) close(); }, true);
  // When the page or a dialog scrolls, the list follows its field, and closes once the field is out of view.
  window.addEventListener('scroll', event => {
    if (!owner || event.target === list) return;
    const field = owner.getBoundingClientRect();
    if (field.bottom < 0 || field.top > innerHeight) close();
    else place();
  }, true);
  window.addEventListener('resize', close);
  window.addEventListener('blur', close);
})();
