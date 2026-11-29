/**
 * Season Saver — Side Panel Extension Script
 * Handles session storage, live tab tracking, drag & drop,
 * accessible dialogs, and session restoration.
 */

const VALID_COLORS = new Set(['default', 'green', 'orange', 'red', 'purple', 'teal']);
const VALID_SORTS = new Set([
  'custom',
  'date-desc',
  'date-asc',
  'tabs-desc',
  'tabs-asc',
  'name-asc',
  'name-desc',
  'used-desc'
]);

// DOM Elements
const sessionNameInput = document.getElementById('sessionName');
const saveBtn = document.getElementById('saveBtn');
const quickSaveBtn = document.getElementById('quickSaveBtn');
const tabCountText = document.getElementById('tabCountText');
const tabCountBadge = document.getElementById('tabCountBadge');
const sessionsList = document.getElementById('sessionsList');
const noSessionsMsg = document.getElementById('noSessions');
const sessionsCountBadge = document.getElementById('sessionsCountBadge');
const searchInput = document.getElementById('searchInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
const sortSelect = document.getElementById('sortSelect');
const totalSessionsSpan = document.getElementById('totalSessions');
const totalTabsSpan = document.getElementById('totalTabs');
const mostUsedSpan = document.getElementById('mostUsed');
const filterBtns = document.querySelectorAll('.filter-btn');
const importBtn = document.getElementById('importBtn');
const exportBtn = document.getElementById('exportBtn');
const importFileInput = document.getElementById('importFileInput');
const themeSelect = document.getElementById('themeSelect');
const newColorPicker = document.getElementById('newColorPicker');

// Modal Elements
const editModal = document.getElementById('editModal');
const closeEditModal = document.getElementById('closeEditModal');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const saveEditBtn = document.getElementById('saveEditBtn');
const editSessionName = document.getElementById('editSessionName');
const tabsInEdit = document.getElementById('tabsInEdit');
const tabsListInEdit = document.getElementById('tabsListInEdit');
const colorPicker = document.getElementById('colorPicker');

// Context Menu
const contextMenu = document.getElementById('contextMenu');

// Application State
let sessions = [];
let filteredSessions = [];
let currentFilter = 'all';
let currentSessionId = null;
let editingDraft = null;
let selectedNewColor = 'default';
let draggedSessionId = null;
let lastDragOverItem = null;
let tabCountDebounceTimer = null;
const openDrawerIds = new Set();

// Initialize the extension side panel
document.addEventListener('DOMContentLoaded', initialize);

async function initialize() {
  const versionEl = document.getElementById('appVersion');
  if (versionEl && chrome.runtime?.getManifest) {
    versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
  }

  await initPreferences();
  await updateTabCount();
  setupLiveTabListeners();
  await loadSessions();
  setupEventListeners();
}

/**
 * Live Tab Tracking: updates the live tab badge when tabs/windows change
 */
function scheduleTabCountUpdate() {
  if (tabCountDebounceTimer) {
    clearTimeout(tabCountDebounceTimer);
  }
  tabCountDebounceTimer = setTimeout(() => {
    tabCountDebounceTimer = null;
    updateTabCount();
  }, 120);
}

function setupLiveTabListeners() {
  if (!chrome.tabs) return;

  chrome.tabs.onCreated?.addListener(scheduleTabCountUpdate);
  chrome.tabs.onRemoved?.addListener(scheduleTabCountUpdate);
  chrome.tabs.onAttached?.addListener(scheduleTabCountUpdate);
  chrome.tabs.onDetached?.addListener(scheduleTabCountUpdate);
  chrome.tabs.onUpdated?.addListener((_tabId, changeInfo) => {
    if (changeInfo.status === 'complete' || changeInfo.url) {
      scheduleTabCountUpdate();
    }
  });

  if (chrome.windows) {
    chrome.windows.onFocusChanged?.addListener((windowId) => {
      if (windowId !== chrome.windows.WINDOW_ID_NONE) {
        scheduleTabCountUpdate();
      }
    });
  }
}

async function getCurrentWindowValidTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  return (tabs || []).filter((t) => t.url && isValidUrl(t.url));
}

async function updateTabCount() {
  try {
    const validTabs = await getCurrentWindowValidTabs();
    if (tabCountText) {
      tabCountText.textContent = formatTabCount(validTabs.length);
    }
    if (tabCountBadge) {
      tabCountBadge.title = `${validTabs.length} valid restorable ${validTabs.length === 1 ? 'tab' : 'tabs'} in current window`;
    }
  } catch (error) {
    console.error('Error getting tab count:', error);
    if (tabCountText) tabCountText.textContent = '0 tabs';
  }
}

/**
 * Preferences (Theme & Sort Order)
 */
async function initPreferences() {
  let prefs = { theme: 'system', sortOrder: 'custom' };
  try {
    const stored = await chrome.storage.sync.get(['theme', 'sortOrder']);
    if (stored.theme) prefs.theme = stored.theme;
    if (stored.sortOrder && VALID_SORTS.has(stored.sortOrder)) {
      prefs.sortOrder = stored.sortOrder;
    }
  } catch (error) {
    console.warn('Error reading preferences:', error);
  }

  themeSelect.value = prefs.theme;
  applyTheme(prefs.theme);
  sortSelect.value = prefs.sortOrder;

  themeSelect.addEventListener('change', async (e) => {
    const theme = e.target.value;
    await saveSyncSetting('theme', theme);
    applyTheme(theme);
  });

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeSelect.value === 'system') {
      applyTheme('system');
    }
  });
}

function applyTheme(theme) {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  let effectiveTheme;

  switch (theme) {
    case 'dark':
      effectiveTheme = 'dark';
      break;
    case 'light':
      effectiveTheme = 'light';
      break;
    case 'system':
    default:
      effectiveTheme = prefersDark ? 'dark' : 'light';
      break;
  }

  document.documentElement.setAttribute('data-theme', effectiveTheme);
}

async function saveSyncSetting(key, value) {
  try {
    await chrome.storage.sync.set({ [key]: value });
  } catch (error) {
    console.warn(`Error saving ${key} preference:`, error);
  }
}

/**
 * Event Listeners Setup
 */
function setupEventListeners() {
  saveBtn.addEventListener('click', saveSession);
  quickSaveBtn.addEventListener('click', quickSaveSession);

  if (newColorPicker) {
    newColorPicker.addEventListener('click', (e) => {
      const dot = e.target.closest('.color-dot');
      if (dot) {
        selectedNewColor = sanitizeColor(dot.dataset.color);
        updateRadioColorSelection(newColorPicker, '.color-dot', selectedNewColor);
      }
    });
  }

  sessionNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveSession();
    }
  });

  searchInput.addEventListener('input', () => {
    clearSearchBtn.classList.toggle('hidden', !searchInput.value);
    filterSessions();
  });

  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    clearSearchBtn.classList.add('hidden');
    searchInput.focus();
    filterSessions();
  });

  sortSelect.addEventListener('change', () => {
    saveSyncSetting('sortOrder', sortSelect.value);
    filterSessions();
  });

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      filterBtns.forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      currentFilter = btn.dataset.filter;
      filterSessions();
    });
  });

  importBtn.addEventListener('click', () => importFileInput.click());
  exportBtn.addEventListener('click', exportSessions);
  importFileInput.addEventListener('change', importSessions);

  // Modal events
  closeEditModal.addEventListener('click', closeEditModalFn);
  cancelEditBtn.addEventListener('click', closeEditModalFn);
  saveEditBtn.addEventListener('click', saveEditChanges);
  editSessionName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveEditChanges();
    }
  });
  editModal.addEventListener('close', () => {
    editingDraft = null;
  });

  colorPicker.addEventListener('click', (e) => {
    const opt = e.target.closest('.color-option');
    if (opt) {
      const color = sanitizeColor(opt.dataset.color);
      updateRadioColorSelection(colorPicker, '.color-option', color);
      if (editingDraft) {
        editingDraft.color = color;
      }
    }
  });

  // Fallback click outside dialog backdrop
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    editModal.addEventListener('click', (event) => {
      if (event.target !== editModal) return;
      const rect = editModal.getBoundingClientRect();
      const isInside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!isInside) {
        closeEditModalFn();
      }
    });
  }

  // Context Menu listeners
  document.addEventListener('click', (e) => {
    if (!contextMenu.contains(e.target) && !e.target.closest('.more-options-btn')) {
      hideContextMenu();
    }
  });

  document.addEventListener('contextmenu', (e) => {
    const sessionItem = e.target.closest('.session-item');
    if (sessionItem) {
      e.preventDefault();
      currentSessionId = sessionItem.dataset.id;
      showContextMenu(e.clientX, e.clientY);
    } else if (!contextMenu.contains(e.target)) {
      hideContextMenu();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && contextMenu.classList.contains('show')) {
      hideContextMenu();
    }
  });

  sessionsList.addEventListener('scroll', hideContextMenu, { passive: true });

  contextMenu.addEventListener('click', (e) => {
    const item = e.target.closest('.context-item');
    if (item) {
      handleContextAction(item.dataset.action);
    }
  });

  setupDragAndDrop();
}

function updateRadioColorSelection(container, selector, activeColor) {
  container.querySelectorAll(selector).forEach((el) => {
    const isMatch = el.dataset.color === activeColor;
    el.classList.toggle('selected', isMatch);
    el.setAttribute('aria-checked', String(isMatch));
  });
}

/**
 * Drag and Drop Logic
 */
function clearDragIndicators() {
  if (lastDragOverItem) {
    lastDragOverItem.classList.remove('drag-over', 'drag-over-bottom');
    lastDragOverItem = null;
  }
}

function setupDragAndDrop() {
  sessionsList.addEventListener('dragover', (e) => {
    e.preventDefault();
    const targetItem = e.target.closest('.session-item');
    if (!targetItem || targetItem.dataset.id === draggedSessionId) {
      clearDragIndicators();
      return;
    }

    if (lastDragOverItem && lastDragOverItem !== targetItem) {
      lastDragOverItem.classList.remove('drag-over', 'drag-over-bottom');
    }

    const rect = targetItem.getBoundingClientRect();
    const insertAfter = e.clientY >= rect.top + rect.height / 2;

    targetItem.classList.toggle('drag-over', !insertAfter);
    targetItem.classList.toggle('drag-over-bottom', insertAfter);
    lastDragOverItem = targetItem;
  });

  sessionsList.addEventListener('dragleave', (e) => {
    const targetItem = e.target.closest('.session-item');
    if (targetItem && !targetItem.contains(e.relatedTarget)) {
      targetItem.classList.remove('drag-over', 'drag-over-bottom');
      if (lastDragOverItem === targetItem) {
        lastDragOverItem = null;
      }
    }
  });

  sessionsList.addEventListener('drop', (e) => {
    e.preventDefault();
    const targetItem = e.target.closest('.session-item');
    const insertAfter = targetItem ? targetItem.classList.contains('drag-over-bottom') : false;

    clearDragIndicators();
    sessionsList.querySelectorAll('.session-item.dragging').forEach((item) => {
      item.classList.remove('dragging');
    });

    if (targetItem && draggedSessionId && targetItem.dataset.id !== draggedSessionId) {
      handleSessionDrop(draggedSessionId, targetItem.dataset.id, insertAfter);
    }

    draggedSessionId = null;
  });

  sessionsList.addEventListener('dragend', () => {
    clearDragIndicators();
    sessionsList.querySelectorAll('.session-item.dragging').forEach((item) => {
      item.classList.remove('dragging');
    });
    draggedSessionId = null;
  });
}

async function handleSessionDrop(draggedId, targetId, insertAfter) {
  if (draggedId === targetId) return;

  // Materialize current sort order into sessions before moving, so cards don't jump
  const currentSort = sortSelect.value;
  sessions.sort((a, b) => compareSessions(a, b, currentSort));

  const draggedIndex = sessions.findIndex((s) => s.id === draggedId);
  if (draggedIndex === -1) return;

  const [draggedItem] = sessions.splice(draggedIndex, 1);
  const newTargetIndex = sessions.findIndex((s) => s.id === targetId);
  if (newTargetIndex === -1) {
    sessions.splice(draggedIndex, 0, draggedItem);
    return;
  }

  const newIndex = insertAfter ? newTargetIndex + 1 : newTargetIndex;
  sessions.splice(newIndex, 0, draggedItem);

  sessions.forEach((s, idx) => {
    s.order = idx;
  });

  if (sortSelect.value !== 'custom') {
    sortSelect.value = 'custom';
    await saveSyncSetting('sortOrder', 'custom');
  }

  await saveSessionsToStorage(sessions);
  refreshView();
  showToast('Session reordered', 'success');
}

/**
 * Save & Quick Save
 */
function buildSessionFromTabs(name, validTabs, color, createdAt = new Date().toISOString()) {
  const maxOrder = sessions.reduce((max, s) => Math.max(max, s.order ?? 0), -1);
  return {
    id: generateSessionId(),
    name,
    urls: validTabs.map((t) => t.url),
    titles: validTabs.map((t) => t.title || t.url),
    tabCount: validTabs.length,
    color: sanitizeColor(color),
    createdAt,
    lastUsed: null,
    useCount: 0,
    order: maxOrder + 1
  };
}

async function saveSession() {
  const name = sessionNameInput.value.trim();

  if (!name) {
    showToast('Please enter a session name', 'error');
    sessionNameInput.focus();
    return;
  }

  try {
    const validTabs = await getCurrentWindowValidTabs();
    if (validTabs.length === 0) {
      showToast('No valid web tabs (http/https) to save in this window', 'error');
      return;
    }

    if (sessions.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      showToast('A session with this name already exists', 'error');
      sessionNameInput.focus();
      return;
    }

    const session = buildSessionFromTabs(name, validTabs, selectedNewColor);
    sessions.push(session);
    await saveSessionsToStorage(sessions);

    sessionNameInput.value = '';
    refreshView();
    showToast(`Session "${name}" saved (${formatTabCount(validTabs.length)})`, 'success');
  } catch (error) {
    console.error('Error saving session:', error);
    showToast('Failed to save session', 'error');
  }
}

async function quickSaveSession() {
  try {
    const validTabs = await getCurrentWindowValidTabs();
    if (validTabs.length === 0) {
      showToast('No valid web tabs to save in this window', 'error');
      return;
    }

    const now = new Date();
    const dateStr = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
    const baseName = `Session ${dateStr} ${timeStr}`;

    let finalName = baseName;
    let counter = 1;
    while (sessions.some((s) => s.name.toLowerCase() === finalName.toLowerCase())) {
      finalName = `${baseName} (${counter})`;
      counter++;
    }

    const session = buildSessionFromTabs(finalName, validTabs, selectedNewColor, now.toISOString());
    sessions.push(session);
    await saveSessionsToStorage(sessions);

    refreshView();
    showToast(`Quick-saved "${finalName}" (${formatTabCount(validTabs.length)})`, 'success');
  } catch (error) {
    console.error('Error quick saving session:', error);
    showToast('Failed to quick save session', 'error');
  }
}

/**
 * Load, Filter & Sort Sessions
 */
async function loadSessions() {
  try {
    sessions = await getSessions();
    refreshView();
  } catch (error) {
    console.error('Error loading sessions:', error);
    showToast('Failed to load sessions', 'error');
  }
}

function refreshView() {
  filterSessions();
  updateStatistics();
}

function compareSessions(a, b, sortValue) {
  switch (sortValue) {
    case 'date-desc':
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    case 'date-asc':
      return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
    case 'tabs-desc':
      return (b.tabCount ?? (b.urls?.length || 0)) - (a.tabCount ?? (a.urls?.length || 0));
    case 'tabs-asc':
      return (a.tabCount ?? (a.urls?.length || 0)) - (b.tabCount ?? (b.urls?.length || 0));
    case 'name-asc':
      return (a.name || '').localeCompare(b.name || '');
    case 'name-desc':
      return (b.name || '').localeCompare(a.name || '');
    case 'used-desc': {
      const aUsed = a.lastUsed ? new Date(a.lastUsed) : new Date(0);
      const bUsed = b.lastUsed ? new Date(b.lastUsed) : new Date(0);
      return bUsed - aUsed;
    }
    case 'custom':
    default:
      return (a.order ?? 0) - (b.order ?? 0);
  }
}

function filterSessions() {
  const searchTerm = searchInput.value.trim().toLowerCase();
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const todayStr = now.toDateString();

  filteredSessions = sessions.filter((session) => {
    if (searchTerm) {
      const matchName = (session.name || '').toLowerCase().includes(searchTerm);
      const matchTitles = (session.titles || []).some((t) => (t || '').toLowerCase().includes(searchTerm));
      const matchUrls = (session.urls || []).some((u) => (u || '').toLowerCase().includes(searchTerm));
      if (!matchName && !matchTitles && !matchUrls) return false;
    }

    if (currentFilter === 'all') return true;
    const created = new Date(session.createdAt || 0);
    if (currentFilter === 'today') return created.toDateString() === todayStr;
    if (currentFilter === 'week') return created >= weekAgo;
    if (currentFilter === 'month') return created >= monthAgo;
    return true;
  });

  filteredSessions.sort((a, b) => compareSessions(a, b, sortSelect.value));
  renderSessions();
}

/**
 * Render Sessions List
 */
function renderSessions() {
  sessionsList.innerHTML = '';

  if (sessionsCountBadge) {
    sessionsCountBadge.textContent = filteredSessions.length;
  }

  if (filteredSessions.length === 0) {
    noSessionsMsg.classList.remove('hidden');
    return;
  }

  noSessionsMsg.classList.add('hidden');

  const fragment = document.createDocumentFragment();
  filteredSessions.forEach((session) => {
    fragment.appendChild(createSessionElement(session));
  });
  sessionsList.appendChild(fragment);
}

function createSessionElement(session) {
  const color = sanitizeColor(session.color);
  const card = document.createElement('div');
  card.className = `session-item color-${color}`;
  card.dataset.id = session.id;
  card.setAttribute('role', 'listitem');

  const date = new Date(session.createdAt || Date.now()).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric'
  });

  const tabCount = session.tabCount ?? (session.urls?.length || 0);
  const useCountStr = session.useCount ? ` • Restored ${session.useCount}x` : '';
  const isDrawerOpen = openDrawerIds.has(session.id);

  card.innerHTML = `
    <div class="session-main-row">
      <div class="drag-handle" draggable="true" title="Drag to reorder session" aria-label="Drag handle">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="9" cy="5" r="2"></circle><circle cx="15" cy="5" r="2"></circle>
          <circle cx="9" cy="12" r="2"></circle><circle cx="15" cy="12" r="2"></circle>
          <circle cx="9" cy="19" r="2"></circle><circle cx="15" cy="19" r="2"></circle>
        </svg>
      </div>

      <div class="session-info" title="Click to view tabs">
        <div class="session-title-line">
          <span class="session-name">${escapeHtml(session.name)}</span>
        </div>
        <div class="session-meta-line">
          <span>${formatTabCount(tabCount)}</span>
          <span>•</span>
          <span>${date}${useCountStr}</span>
        </div>
      </div>

      <div class="session-actions-row">
        <button type="button" class="action-icon-btn primary-action restore-btn" title="Restore in this window" aria-label="Restore in this window">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="23 4 23 10 17 10"></polyline>
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>
          </svg>
        </button>
        <button type="button" class="action-icon-btn new-window-btn" title="Restore in new window" aria-label="Restore in new window">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="3" width="20" height="14" rx="2" ry="2"></rect>
            <line x1="8" y1="21" x2="16" y2="21"></line>
            <line x1="12" y1="17" x2="12" y2="21"></line>
          </svg>
        </button>
        <button type="button" class="action-icon-btn toggle-drawer-btn" title="Expand/collapse tabs" aria-label="Toggle tabs preview" aria-expanded="${isDrawerOpen}">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </button>
        <button type="button" class="action-icon-btn more-options-btn" title="More options" aria-label="More options" aria-haspopup="menu">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="12" cy="12" r="1.5"></circle>
            <circle cx="12" cy="5" r="1.5"></circle>
            <circle cx="12" cy="19" r="1.5"></circle>
          </svg>
        </button>
      </div>
    </div>

    <div class="session-tabs-drawer${isDrawerOpen ? ' open' : ''}"></div>
  `;

  card.querySelector('.restore-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    restoreSession(session.id, false);
  });

  card.querySelector('.new-window-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    restoreSession(session.id, true);
  });

  const drawerBtn = card.querySelector('.toggle-drawer-btn');
  const drawer = card.querySelector('.session-tabs-drawer');

  if (isDrawerOpen) {
    renderDrawerTabs(drawer, session);
  }

  const toggleDrawer = () => {
    const currentlyOpen = drawer.classList.contains('open');
    if (currentlyOpen) {
      drawer.classList.remove('open');
      drawerBtn.setAttribute('aria-expanded', 'false');
      openDrawerIds.delete(session.id);
    } else {
      renderDrawerTabs(drawer, session);
      drawer.classList.add('open');
      drawerBtn.setAttribute('aria-expanded', 'true');
      openDrawerIds.add(session.id);
    }
  };

  drawerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleDrawer();
  });

  card.querySelector('.session-info').addEventListener('click', toggleDrawer);

  card.querySelector('.more-options-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    if (contextMenu.classList.contains('show') && currentSessionId === session.id) {
      hideContextMenu();
      return;
    }
    currentSessionId = session.id;
    const rect = e.currentTarget.getBoundingClientRect();
    showContextMenu(rect.left - 130, rect.bottom + 4);
  });

  const handle = card.querySelector('.drag-handle');
  handle.addEventListener('dragstart', (e) => {
    e.stopPropagation();
    draggedSessionId = session.id;
    card.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', session.id);
  });

  handle.addEventListener('dragend', () => {
    clearDragIndicators();
    card.classList.remove('dragging');
    draggedSessionId = null;
  });

  return card;
}

/**
 * Render Tabs Drawer within a Session Item
 */
function renderDrawerTabs(drawer, session) {
  drawer.innerHTML = '';
  const urls = Array.isArray(session.urls) ? session.urls : [];
  if (!Array.isArray(session.titles)) {
    session.titles = urls.slice();
  }

  if (urls.length === 0) {
    drawer.innerHTML = '<div class="drawer-empty">No tabs in this session.</div>';
    return;
  }

  const fragment = document.createDocumentFragment();
  urls.forEach((url, idx) => {
    const title = session.titles[idx] || url;
    let domain = '';
    try {
      domain = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      domain = '';
    }

    const item = document.createElement('div');
    item.className = 'drawer-tab-item';
    item.innerHTML = `
      <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="drawer-tab-link" title="${escapeHtml(title)} (${escapeHtml(url)})">
        <span class="drawer-tab-icon" aria-hidden="true">🌐</span>
        <span class="drawer-tab-title">${escapeHtml(title)}</span>
        ${domain ? `<span class="drawer-tab-domain">${escapeHtml(domain)}</span>` : ''}
      </a>
      <button type="button" class="drawer-tab-remove-btn" title="Remove tab from session" aria-label="Remove tab from session">✕</button>
    `;

    item.querySelector('.drawer-tab-link').addEventListener('click', (e) => {
      e.preventDefault();
      chrome.tabs.create({ url, active: true });
    });

    item.querySelector('.drawer-tab-remove-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      if (session.urls.length <= 1) {
        await deleteSession(session.id);
        return;
      }

      session.urls.splice(idx, 1);
      session.titles.splice(idx, 1);
      session.tabCount = session.urls.length;
      await saveSessionsToStorage(sessions);
      refreshView();
      showToast('Tab removed from session', 'info');
    });

    fragment.appendChild(item);
  });

  drawer.appendChild(fragment);
}

/**
 * Restore Session
 */
async function restoreSession(sessionId, inNewWindow = false) {
  try {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) {
      showToast('Session not found', 'error');
      return;
    }

    showToast(`Restoring "${session.name}"...`, 'info');

    let windowId = null;
    if (!inNewWindow && chrome.windows?.getCurrent) {
      try {
        const currentWindow = await chrome.windows.getCurrent();
        windowId = currentWindow?.id ?? null;
      } catch {
        windowId = null;
      }
    }

    const response = await chrome.runtime.sendMessage({
      action: 'restoreSession',
      session,
      sessionId,
      inNewWindow,
      windowId
    });

    if (response && response.success) {
      const windowMsg = inNewWindow ? ' in a new window' : '';
      showToast(`Restored ${formatTabCount(response.tabsOpened)}${windowMsg}`, 'success');
      await loadSessions();
    } else {
      showToast(response?.error || 'Failed to restore session', 'error');
    }
  } catch (error) {
    console.error('Error restoring session:', error);
    showToast('Failed to restore session', 'error');
  }
}

/**
 * Edit Session Modal (Safe Copy Implementation)
 */
function openEditModal(sessionId) {
  const session = sessions.find((s) => s.id === sessionId);
  if (!session) {
    showToast('Session not found', 'error');
    return;
  }

  editingDraft = cloneSession(session);
  editingDraft.color = sanitizeColor(editingDraft.color);

  editSessionName.value = editingDraft.name;
  updateRadioColorSelection(colorPicker, '.color-option', editingDraft.color);
  renderTabsInEdit();

  if (typeof editModal.showModal === 'function') {
    editModal.showModal();
  } else {
    editModal.setAttribute('open', '');
  }
}

function renderTabsInEdit() {
  if (!editingDraft) return;

  tabsInEdit.textContent = editingDraft.urls.length;
  tabsListInEdit.innerHTML = '';

  if (editingDraft.urls.length === 0) {
    tabsListInEdit.innerHTML = '<div class="edit-empty-msg">All tabs removed. Cancel to keep session or restore tabs.</div>';
    return;
  }

  const fragment = document.createDocumentFragment();
  editingDraft.urls.forEach((url, index) => {
    const title = editingDraft.titles[index] || url;
    const tabItem = document.createElement('div');
    tabItem.className = 'tab-item';
    tabItem.innerHTML = `
      <span class="tab-title" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
      <button type="button" class="tab-remove" title="Remove tab" aria-label="Remove tab">✕</button>
    `;

    tabItem.querySelector('.tab-remove').addEventListener('click', () => {
      editingDraft.urls.splice(index, 1);
      editingDraft.titles.splice(index, 1);
      renderTabsInEdit();
    });

    fragment.appendChild(tabItem);
  });
  tabsListInEdit.appendChild(fragment);
}

function closeEditModalFn() {
  if (typeof editModal.close === 'function') {
    editModal.close();
  } else {
    editModal.removeAttribute('open');
  }
  editingDraft = null;
}

async function saveEditChanges() {
  if (!editingDraft) return;

  const newName = editSessionName.value.trim();
  if (!newName) {
    showToast('Please enter a session name', 'error');
    editSessionName.focus();
    return;
  }

  if (editingDraft.urls.length === 0) {
    showToast('Cannot save an empty session with 0 tabs', 'error');
    return;
  }

  const duplicate = sessions.some(
    (s) => s.id !== editingDraft.id && s.name.toLowerCase() === newName.toLowerCase()
  );
  if (duplicate) {
    showToast('Another session with this name already exists', 'error');
    editSessionName.focus();
    return;
  }

  const targetIndex = sessions.findIndex((s) => s.id === editingDraft.id);
  if (targetIndex !== -1) {
    sessions[targetIndex].name = newName;
    sessions[targetIndex].color = sanitizeColor(editingDraft.color);
    sessions[targetIndex].urls = [...editingDraft.urls];
    sessions[targetIndex].titles = [...editingDraft.titles];
    sessions[targetIndex].tabCount = editingDraft.urls.length;

    await saveSessionsToStorage(sessions);
    closeEditModalFn();
    refreshView();
    showToast('Session updated successfully', 'success');
  }
}

/**
 * Duplicate Session
 */
async function duplicateSession(sessionId) {
  try {
    const original = sessions.find((s) => s.id === sessionId);
    if (!original) {
      showToast('Session not found', 'error');
      return;
    }

    let newName = `${original.name} (Copy)`;
    let counter = 1;
    while (sessions.some((s) => s.name.toLowerCase() === newName.toLowerCase())) {
      newName = `${original.name} (Copy ${counter})`;
      counter++;
    }

    const maxOrder = sessions.reduce((max, s) => Math.max(max, s.order ?? 0), -1);
    const cloned = cloneSession(original);

    const newSession = {
      ...cloned,
      id: generateSessionId(),
      name: newName,
      createdAt: new Date().toISOString(),
      lastUsed: null,
      useCount: 0,
      order: maxOrder + 1
    };

    sessions.push(newSession);
    await saveSessionsToStorage(sessions);

    refreshView();
    showToast(`Duplicated "${newName}"`, 'success');
  } catch (error) {
    console.error('Error duplicating session:', error);
    showToast('Failed to duplicate session', 'error');
  }
}

/**
 * Delete Session with Isolated Per-Toast Undo
 */
async function deleteSession(sessionId) {
  try {
    const sessionToDelete = sessions.find((s) => s.id === sessionId);
    if (!sessionToDelete) {
      showToast('Session not found', 'error');
      return;
    }

    const deletedSnapshot = cloneSession(sessionToDelete);
    openDrawerIds.delete(sessionId);
    sessions = sessions.filter((s) => s.id !== sessionId);
    await saveSessionsToStorage(sessions);
    refreshView();

    let restored = false;
    showToastWithUndo(`Deleted "${deletedSnapshot.name}"`, async () => {
      if (restored) return;
      restored = true;

      if (!sessions.some((s) => s.id === deletedSnapshot.id)) {
        sessions.push(deletedSnapshot);
        sessions.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        await saveSessionsToStorage(sessions);
        refreshView();
      }
      showToast('Session restored', 'success');
    });
  } catch (error) {
    console.error('Error deleting session:', error);
    showToast('Failed to delete session', 'error');
  }
}

/**
 * Add Current Active Tab to an Existing Session
 */
async function addCurrentTabToSession(sessionId) {
  try {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) {
      showToast('Session not found', 'error');
      return;
    }

    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab || !activeTab.url || !isValidUrl(activeTab.url)) {
      showToast('Current tab is not a valid web page', 'error');
      return;
    }

    if (!Array.isArray(session.urls)) session.urls = [];
    if (!Array.isArray(session.titles)) session.titles = session.urls.slice();

    if (session.urls.includes(activeTab.url)) {
      showToast('This tab is already in the session', 'info');
      return;
    }

    session.urls.push(activeTab.url);
    session.titles.push(activeTab.title || activeTab.url);
    session.tabCount = session.urls.length;

    await saveSessionsToStorage(sessions);
    refreshView();
    showToast(`Added "${activeTab.title || activeTab.url}" to ${session.name}`, 'success');
  } catch (error) {
    console.error('Error adding current tab:', error);
    showToast('Failed to add tab to session', 'error');
  }
}

/**
 * Viewport-Aware Context Menu
 */
function showContextMenu(clientX, clientY) {
  contextMenu.style.visibility = 'hidden';
  contextMenu.classList.add('show');
  contextMenu.setAttribute('aria-hidden', 'false');

  const menuWidth = contextMenu.offsetWidth || 180;
  const menuHeight = contextMenu.offsetHeight || 220;

  let posX = clientX;
  let posY = clientY;

  if (posX + menuWidth > window.innerWidth - 8) {
    posX = window.innerWidth - menuWidth - 8;
  }
  if (posX < 8) posX = 8;

  if (posY + menuHeight > window.innerHeight - 8) {
    posY = window.innerHeight - menuHeight - 8;
  }
  if (posY < 8) posY = 8;

  contextMenu.style.left = `${posX}px`;
  contextMenu.style.top = `${posY}px`;
  contextMenu.style.visibility = 'visible';
}

function hideContextMenu() {
  contextMenu.classList.remove('show');
  contextMenu.setAttribute('aria-hidden', 'true');
}

function handleContextAction(action) {
  if (!currentSessionId) return;

  switch (action) {
    case 'restore':
      restoreSession(currentSessionId, false);
      break;
    case 'restore-new-window':
      restoreSession(currentSessionId, true);
      break;
    case 'add-current-tab':
      addCurrentTabToSession(currentSessionId);
      break;
    case 'edit':
      openEditModal(currentSessionId);
      break;
    case 'duplicate':
      duplicateSession(currentSessionId);
      break;
    case 'export':
      exportSingleSession(currentSessionId);
      break;
    case 'delete':
      deleteSession(currentSessionId);
      break;
  }

  hideContextMenu();
}

/**
 * Export / Import
 */
function downloadJsonFile(filename, data) {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportSessions() {
  try {
    if (sessions.length === 0) {
      showToast('No sessions to export', 'info');
      return;
    }

    const filename = `season-saver-backup-${new Date().toISOString().split('T')[0]}.json`;
    downloadJsonFile(filename, sessions);
    showToast(`Exported ${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'}`, 'success');
  } catch (error) {
    console.error('Error exporting sessions:', error);
    showToast('Failed to export sessions', 'error');
  }
}

function exportSingleSession(sessionId) {
  try {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const safeName = session.name
      .trim()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'session';

    downloadJsonFile(`session-${safeName}.json`, [session]);
    showToast(`Exported "${session.name}"`, 'success');
  } catch (error) {
    console.error('Error exporting session:', error);
    showToast('Failed to export session', 'error');
  }
}

async function importSessions(event) {
  const file = event.target.files[0];
  if (!file) return;

  try {
    const text = await file.text();
    const importedData = JSON.parse(text);

    if (!Array.isArray(importedData)) {
      throw new Error('Invalid JSON structure: expected array');
    }

    let count = 0;
    const maxOrder = sessions.reduce((max, s) => Math.max(max, s.order ?? 0), -1);

    for (const item of importedData) {
      if (!item || typeof item.name !== 'string' || !item.name.trim() || !Array.isArray(item.urls)) {
        continue;
      }

      const rawTitles = Array.isArray(item.titles) ? item.titles : [];
      const validUrls = [];
      const validTitles = [];

      item.urls.forEach((u, idx) => {
        if (typeof u === 'string' && isValidUrl(u)) {
          validUrls.push(u);
          const rawTitle = rawTitles[idx];
          validTitles.push(typeof rawTitle === 'string' && rawTitle.trim() ? rawTitle : u);
        }
      });

      if (validUrls.length === 0) continue;

      const baseName = item.name.trim().slice(0, 50);
      let finalName = baseName;
      let suffix = 1;
      while (sessions.some((s) => s.name.toLowerCase() === finalName.toLowerCase())) {
        finalName = `${baseName} (${suffix})`;
        suffix++;
      }

      const createdAt = item.createdAt && !Number.isNaN(Date.parse(item.createdAt))
        ? new Date(item.createdAt).toISOString()
        : new Date().toISOString();

      const lastUsed = item.lastUsed && !Number.isNaN(Date.parse(item.lastUsed))
        ? new Date(item.lastUsed).toISOString()
        : null;

      const useCount = Number.isInteger(item.useCount) && item.useCount >= 0 ? item.useCount : 0;

      const newSession = {
        id: generateSessionId(),
        name: finalName,
        urls: validUrls,
        titles: validTitles,
        tabCount: validUrls.length,
        color: sanitizeColor(item.color),
        createdAt,
        lastUsed,
        useCount,
        order: maxOrder + 1 + count
      };

      sessions.push(newSession);
      count++;
    }

    if (count > 0) {
      await saveSessionsToStorage(sessions);
      refreshView();
      showToast(`Imported ${count} ${count === 1 ? 'session' : 'sessions'} successfully`, 'success');
    } else {
      showToast('No valid sessions found in file', 'error');
    }
  } catch (error) {
    console.error('Error importing:', error);
    showToast('Invalid backup file', 'error');
  } finally {
    event.target.value = '';
  }
}

/**
 * Statistics
 */
function updateStatistics() {
  const totalSessions = sessions.length;
  const totalTabs = sessions.reduce((sum, s) => sum + (s.tabCount ?? (s.urls?.length || 0)), 0);

  if (totalSessionsSpan) totalSessionsSpan.textContent = totalSessions;
  if (totalTabsSpan) totalTabsSpan.textContent = totalTabs;

  const withUsage = sessions.filter((s) => (s.useCount || 0) > 0 || s.lastUsed);
  if (withUsage.length > 0) {
    withUsage.sort((a, b) => (b.useCount || 0) - (a.useCount || 0) || new Date(b.lastUsed || 0) - new Date(a.lastUsed || 0));
    const most = withUsage[0].name;
    mostUsedSpan.textContent = most;
    mostUsedSpan.title = most;
  } else {
    mostUsedSpan.textContent = '-';
    mostUsedSpan.title = 'No sessions restored yet';
  }
}

/**
 * Storage Helpers
 */
async function getSessions() {
  try {
    const result = await chrome.storage.local.get('sessions');
    return Array.isArray(result.sessions) ? result.sessions : [];
  } catch (error) {
    console.error('Error getting sessions from storage:', error);
    return [];
  }
}

async function saveSessionsToStorage(sessionsToSave) {
  await chrome.storage.local.set({ sessions: sessionsToSave });
}

/**
 * Utilities & Toasts
 */
function generateSessionId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 8);
}

function cloneSession(session) {
  const urls = Array.isArray(session.urls) ? [...session.urls] : [];
  const titles = Array.isArray(session.titles) ? [...session.titles] : [...urls];
  return {
    ...session,
    urls,
    titles,
    tabCount: urls.length
  };
}

function sanitizeColor(color) {
  return VALID_COLORS.has(color) ? color : 'default';
}

function formatTabCount(count) {
  return `${count} ${count === 1 ? 'tab' : 'tabs'}`;
}

function isValidUrl(string) {
  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 250);
  }, 2600);
}

function showToastWithUndo(message, onUndo) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'toast info';

  const textSpan = document.createElement('span');
  textSpan.textContent = message;

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'toast-undo-btn';
  undoBtn.textContent = 'Undo';

  let dismissed = false;
  const dismissToast = () => {
    if (dismissed) return;
    dismissed = true;
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 250);
  };

  const timer = setTimeout(dismissToast, 5000);

  undoBtn.addEventListener('click', () => {
    clearTimeout(timer);
    dismissToast();
    onUndo();
  });

  toast.appendChild(textSpan);
  toast.appendChild(undoBtn);
  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('show');
  });
}
