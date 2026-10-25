/**
 * Season Saver — Modern Chrome Extension Script
 * Handles session storage, live tab tracking, responsive drag & drop,
 * accessible dialogs, and session restoration.
 */

// DOM Elements
const sessionNameInput = document.getElementById('sessionName');
const saveBtn = document.getElementById('saveBtn');
const quickSaveBtn = document.getElementById('quickSaveBtn');
const tabCountSpan = document.getElementById('tabCount');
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
let editingDraft = null; // Isolated draft for Edit modal (prevents unwanted mutation on cancel)
let selectedNewColor = 'default';
let draggedSessionId = null;
let lastDeletedSession = null; // For Undo feature
let undoTimer = null;

// Initialize the extension popup / side panel
document.addEventListener('DOMContentLoaded', initialize);

async function initialize() {
  // Update version indicator from manifest
  const versionEl = document.getElementById('appVersion');
  if (versionEl && chrome.runtime?.getManifest) {
    versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
  }

  await updateTabCount();
  setupLiveTabListeners();
  await loadSessions();
  await initTheme();
  setupEventListeners();
}

/**
 * Live Tab Tracking: updates the live tab badge whenever tabs change in the browser
 */
function setupLiveTabListeners() {
  if (!chrome.tabs) return;

  chrome.tabs.onCreated?.addListener(updateTabCount);
  chrome.tabs.onRemoved?.addListener(updateTabCount);
  chrome.tabs.onUpdated?.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'complete' || changeInfo.url) {
      updateTabCount();
    }
  });

  if (chrome.windows) {
    chrome.windows.onFocusChanged?.addListener((windowId) => {
      if (windowId !== chrome.windows.WINDOW_ID_NONE) {
        updateTabCount();
      }
    });
  }
}

async function updateTabCount() {
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const validTabs = (tabs || []).filter((t) => t.url && isValidUrl(t.url));
    if (tabCountSpan) {
      tabCountSpan.textContent = validTabs.length;
    }
    if (tabCountBadge) {
      tabCountBadge.title = `${validTabs.length} valid restorable tabs in current window`;
    }
  } catch (error) {
    console.error('Error getting tab count:', error);
    if (tabCountSpan) tabCountSpan.textContent = '0';
  }
}

/**
 * Theme Management
 */
async function initTheme() {
  const savedTheme = await getTheme();
  themeSelect.value = savedTheme || 'system';
  applyTheme(savedTheme || 'system');

  themeSelect.addEventListener('change', async (e) => {
    const theme = e.target.value;
    await saveTheme(theme);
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

async function getTheme() {
  try {
    const result = await chrome.storage.sync.get('theme');
    return result.theme || 'system';
  } catch (error) {
    console.warn('Error reading theme preference:', error);
    return 'system';
  }
}

async function saveTheme(theme) {
  try {
    await chrome.storage.sync.set({ theme });
  } catch (error) {
    console.warn('Error saving theme preference:', error);
  }
}

/**
 * Event Listeners Setup
 */
function setupEventListeners() {
  // Save buttons
  saveBtn.addEventListener('click', saveSession);
  quickSaveBtn.addEventListener('click', quickSaveSession);

  // New session color picker
  if (newColorPicker) {
    newColorPicker.addEventListener('click', (e) => {
      const dot = e.target.closest('.color-dot');
      if (dot) {
        newColorPicker.querySelectorAll('.color-dot').forEach((d) => d.classList.remove('selected'));
        dot.classList.add('selected');
        selectedNewColor = dot.dataset.color || 'default';
      }
    });
  }

  // Keyboard shortcut to save
  sessionNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveSession();
    }
  });

  // Search & Clear Search
  searchInput.addEventListener('input', () => {
    clearSearchBtn.style.display = searchInput.value ? 'block' : 'none';
    filterSessions();
  });

  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    clearSearchBtn.style.display = 'none';
    searchInput.focus();
    filterSessions();
  });

  // Sort
  sortSelect.addEventListener('change', filterSessions);

  // Filter tabs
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

  // Import / Export
  importBtn.addEventListener('click', () => importFileInput.click());
  exportBtn.addEventListener('click', exportSessions);
  importFileInput.addEventListener('change', importSessions);

  // Modal events
  closeEditModal.addEventListener('click', closeEditModalFn);
  cancelEditBtn.addEventListener('click', closeEditModalFn);
  saveEditBtn.addEventListener('click', saveEditChanges);

  // Modal color picker
  colorPicker.addEventListener('click', (e) => {
    const opt = e.target.closest('.color-option');
    if (opt) {
      colorPicker.querySelectorAll('.color-option').forEach((c) => c.classList.remove('selected'));
      opt.classList.add('selected');
      if (editingDraft) {
        editingDraft.color = opt.dataset.color || 'default';
      }
    }
  });

  // Close context menu on outside click
  document.addEventListener('click', (e) => {
    if (!contextMenu.contains(e.target)) {
      hideContextMenu();
    }
  });

  // Context menu on session item
  document.addEventListener('contextmenu', (e) => {
    const sessionItem = e.target.closest('.session-item');
    if (sessionItem) {
      e.preventDefault();
      currentSessionId = sessionItem.dataset.id;
      showContextMenu(e.clientX, e.clientY);
    }
  });

  // Context menu actions
  contextMenu.addEventListener('click', (e) => {
    const item = e.target.closest('.context-item');
    if (item) {
      const action = item.dataset.action;
      handleContextAction(action);
    }
  });

  // Drag and drop
  setupDragAndDrop();

  // Fallback click outside dialog backdrop (per modern-web-guidance)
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
}

/**
 * Drag and Drop Logic (Fixed & Robust)
 */
function setupDragAndDrop() {
  sessionsList.addEventListener('dragover', (e) => {
    e.preventDefault();
    const targetItem = e.target.closest('.session-item');
    if (!targetItem || targetItem.dataset.id === draggedSessionId) return;

    // Remove existing drag indicators
    document.querySelectorAll('.session-item').forEach((item) => {
      item.classList.remove('drag-over', 'drag-over-bottom');
    });

    const rect = targetItem.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;

    if (e.clientY < midY) {
      targetItem.classList.add('drag-over');
    } else {
      targetItem.classList.add('drag-over-bottom');
    }
  });

  sessionsList.addEventListener('dragleave', (e) => {
    const targetItem = e.target.closest('.session-item');
    if (targetItem && !targetItem.contains(e.relatedTarget)) {
      targetItem.classList.remove('drag-over', 'drag-over-bottom');
    }
  });

  sessionsList.addEventListener('drop', (e) => {
    e.preventDefault();
    const targetItem = e.target.closest('.session-item');

    if (!targetItem || !draggedSessionId || targetItem.dataset.id === draggedSessionId) {
      document.querySelectorAll('.session-item').forEach((item) => {
        item.classList.remove('drag-over', 'drag-over-bottom');
      });
      return;
    }

    const insertAfter = targetItem.classList.contains('drag-over-bottom');
    const targetId = targetItem.dataset.id;

    // Clean up indicator classes
    document.querySelectorAll('.session-item').forEach((item) => {
      item.classList.remove('drag-over', 'drag-over-bottom', 'dragging');
    });

    handleSessionDrop(draggedSessionId, targetId, insertAfter);
    draggedSessionId = null;
  });

  sessionsList.addEventListener('dragend', () => {
    document.querySelectorAll('.session-item').forEach((item) => {
      item.classList.remove('dragging', 'drag-over', 'drag-over-bottom');
    });
    draggedSessionId = null;
  });
}

function handleSessionDrop(draggedId, targetId, insertAfter) {
  if (draggedId === targetId) return;

  const draggedIndex = sessions.findIndex((s) => s.id === draggedId);
  const targetIndex = sessions.findIndex((s) => s.id === targetId);

  if (draggedIndex === -1 || targetIndex === -1) return;

  // Remove dragged item from sessions
  const [draggedItem] = sessions.splice(draggedIndex, 1);

  // Determine new index
  let newTargetIndex = sessions.findIndex((s) => s.id === targetId);
  let newIndex = insertAfter ? newTargetIndex + 1 : newTargetIndex;

  sessions.splice(newIndex, 0, draggedItem);

  // Update order index for all items
  sessions.forEach((s, idx) => {
    s.order = idx;
  });

  // Switch sort to custom to reflect user's manual ordering
  sortSelect.value = 'custom';

  saveSessionsToStorage(sessions).then(() => {
    filterSessions();
    showToast('Session reordered', 'success');
  });
}

/**
 * Save & Quick Save
 */
async function saveSession() {
  const name = sessionNameInput.value.trim();

  if (!name) {
    showToast('Please enter a session name', 'error');
    sessionNameInput.focus();
    return;
  }

  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    // Filter out internal non-restorable URLs (chrome://, devtools://, etc.)
    const validTabs = (tabs || []).filter((t) => t.url && isValidUrl(t.url));

    if (validTabs.length === 0) {
      showToast('No valid web tabs (http/https) to save in this window', 'error');
      return;
    }

    if (sessions.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
      showToast('A session with this name already exists', 'error');
      sessionNameInput.focus();
      return;
    }

    const maxOrder = sessions.reduce((max, s) => Math.max(max, s.order ?? 0), -1);

    const session = {
      id: Date.now().toString(),
      name,
      urls: validTabs.map((t) => t.url),
      titles: validTabs.map((t) => t.title || t.url),
      tabCount: validTabs.length,
      color: selectedNewColor || 'default',
      createdAt: new Date().toISOString(),
      lastUsed: null,
      useCount: 0,
      order: maxOrder + 1
    };

    sessions.push(session);
    await saveSessionsToStorage(sessions);

    sessionNameInput.value = '';
    await loadSessions();
    showToast(`Session "${name}" saved (${validTabs.length} tabs)`, 'success');
  } catch (error) {
    console.error('Error saving session:', error);
    showToast('Failed to save session', 'error');
  }
}

async function quickSaveSession() {
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const validTabs = (tabs || []).filter((t) => t.url && isValidUrl(t.url));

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

    const maxOrder = sessions.reduce((max, s) => Math.max(max, s.order ?? 0), -1);

    const session = {
      id: Date.now().toString(),
      name: finalName,
      urls: validTabs.map((t) => t.url),
      titles: validTabs.map((t) => t.title || t.url),
      tabCount: validTabs.length,
      color: selectedNewColor || 'default',
      createdAt: now.toISOString(),
      lastUsed: null,
      useCount: 0,
      order: maxOrder + 1
    };

    sessions.push(session);
    await saveSessionsToStorage(sessions);

    await loadSessions();
    showToast(`Quick-saved "${finalName}" (${validTabs.length} tabs)`, 'success');
  } catch (error) {
    console.error('Error quick saving session:', error);
    showToast('Failed to quick save session', 'error');
  }
}

/**
 * Load & Filter Sessions
 */
async function loadSessions() {
  try {
    sessions = await getSessions();
    filterSessions();
    updateStatistics();
  } catch (error) {
    console.error('Error loading sessions:', error);
    showToast('Failed to load sessions', 'error');
  }
}

function filterSessions() {
  const searchTerm = searchInput.value.trim().toLowerCase();

  // Search filter
  filteredSessions = sessions.filter((session) => {
    if (!searchTerm) return true;
    const matchName = (session.name || '').toLowerCase().includes(searchTerm);
    const matchTitles = (session.titles || []).some((t) => (t || '').toLowerCase().includes(searchTerm));
    const matchUrls = (session.urls || []).some((u) => (u || '').toLowerCase().includes(searchTerm));
    return matchName || matchTitles || matchUrls;
  });

  // Date filter
  const now = new Date();
  filteredSessions = filteredSessions.filter((session) => {
    const created = new Date(session.createdAt || 0);
    switch (currentFilter) {
      case 'today':
        return created.toDateString() === now.toDateString();
      case 'week':
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        return created >= weekAgo;
      case 'month':
        const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        return created >= monthAgo;
      case 'all':
      default:
        return true;
    }
  });

  // Sorting
  const sortValue = sortSelect.value;
  filteredSessions.sort((a, b) => {
    switch (sortValue) {
      case 'date-desc':
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      case 'date-asc':
        return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
      case 'tabs-desc':
        return (b.tabCount || b.urls?.length || 0) - (a.tabCount || a.urls?.length || 0);
      case 'tabs-asc':
        return (a.tabCount || a.urls?.length || 0) - (b.tabCount || b.urls?.length || 0);
      case 'name-asc':
        return (a.name || '').localeCompare(b.name || '');
      case 'name-desc':
        return (b.name || '').localeCompare(a.name || '');
      case 'used-desc':
        const aUsed = a.lastUsed ? new Date(a.lastUsed) : new Date(0);
        const bUsed = b.lastUsed ? new Date(b.lastUsed) : new Date(0);
        return bUsed - aUsed;
      case 'custom':
      default:
        return (a.order ?? 0) - (b.order ?? 0);
    }
  });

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
    noSessionsMsg.style.display = 'flex';
    return;
  }

  noSessionsMsg.style.display = 'none';

  filteredSessions.forEach((session) => {
    const sessionEl = createSessionElement(session);
    sessionsList.appendChild(sessionEl);
  });
}

function createSessionElement(session) {
  const card = document.createElement('div');
  card.className = `session-item color-${session.color || 'default'}`;
  card.dataset.id = session.id;

  const date = new Date(session.createdAt || Date.now()).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric'
  });

  const tabCount = session.tabCount ?? (session.urls?.length || 0);
  const useCountStr = session.useCount ? ` • Restored ${session.useCount}x` : '';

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
          <span>${tabCount} tabs</span>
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
        <button type="button" class="action-icon-btn toggle-drawer-btn" title="Expand/collapse tabs" aria-label="Toggle tabs preview">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="6 9 12 15 18 9"></polyline>
          </svg>
        </button>
        <button type="button" class="action-icon-btn more-options-btn" title="More options" aria-label="More options">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="12" cy="12" r="1.5"></circle>
            <circle cx="12" cy="5" r="1.5"></circle>
            <circle cx="12" cy="19" r="1.5"></circle>
          </svg>
        </button>
      </div>
    </div>

    <!-- Expandable tabs list drawer -->
    <div class="session-tabs-drawer">
      <!-- Injected when toggled -->
    </div>
  `;

  // Restore current window
  card.querySelector('.restore-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    restoreSession(session.id, false);
  });

  // Restore new window
  card.querySelector('.new-window-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    restoreSession(session.id, true);
  });

  // Drawer toggle
  const drawerBtn = card.querySelector('.toggle-drawer-btn');
  const drawer = card.querySelector('.session-tabs-drawer');
  const toggleDrawer = () => {
    const isOpen = drawer.classList.contains('open');
    if (isOpen) {
      drawer.classList.remove('open');
      drawerBtn.style.transform = 'rotate(0deg)';
    } else {
      renderDrawerTabs(drawer, session);
      drawer.classList.add('open');
      drawerBtn.style.transform = 'rotate(180deg)';
    }
  };

  drawerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleDrawer();
  });

  card.querySelector('.session-info').addEventListener('click', () => {
    toggleDrawer();
  });

  // More options context menu trigger
  card.querySelector('.more-options-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    currentSessionId = session.id;
    const rect = e.currentTarget.getBoundingClientRect();
    showContextMenu(rect.left - 130, rect.bottom + 4);
  });

  // Drag handle events
  const handle = card.querySelector('.drag-handle');
  handle.addEventListener('dragstart', (e) => {
    e.stopPropagation();
    draggedSessionId = session.id;
    card.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', session.id);
  });

  handle.addEventListener('dragend', () => {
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
  const urls = session.urls || [];
  const titles = session.titles || [];

  if (urls.length === 0) {
    drawer.innerHTML = '<div style="font-size:11px;color:var(--text-muted);padding:4px;">No tabs in this session.</div>';
    return;
  }

  urls.forEach((url, idx) => {
    const title = titles[idx] || url;
    let domain = '';
    try {
      domain = new URL(url).hostname.replace('www.', '');
    } catch {
      domain = '';
    }

    const item = document.createElement('div');
    item.className = 'drawer-tab-item';
    item.innerHTML = `
      <a href="${escapeHtml(url)}" target="_blank" class="drawer-tab-link" title="${escapeHtml(title)} (${escapeHtml(url)})">
        <span class="drawer-tab-icon">🌐</span>
        <span style="overflow:hidden;text-overflow:ellipsis;">${escapeHtml(title)}</span>
        ${domain ? `<span style="font-size:9.5px;color:var(--text-subtle);flex-shrink:0;">${escapeHtml(domain)}</span>` : ''}
      </a>
      <button type="button" class="drawer-tab-remove-btn" title="Remove tab from session">✕</button>
    `;

    // Click to open individual tab
    item.querySelector('.drawer-tab-link').addEventListener('click', (e) => {
      e.preventDefault();
      chrome.tabs.create({ url, active: true });
    });

    // Remove tab from session
    item.querySelector('.drawer-tab-remove-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      session.urls.splice(idx, 1);
      session.titles.splice(idx, 1);
      session.tabCount = session.urls.length;
      await saveSessionsToStorage(sessions);
      renderDrawerTabs(drawer, session);
      filterSessions();
      updateStatistics();
      showToast('Tab removed from session', 'info');
    });

    drawer.appendChild(item);
  });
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

    const response = await chrome.runtime.sendMessage({
      action: 'restoreSession',
      session,
      sessionId,
      inNewWindow
    });

    if (response && response.success) {
      const windowMsg = inNewWindow ? ' in a new window' : '';
      showToast(`Restored ${response.tabsOpened} tabs${windowMsg}`, 'success');

      // Reload sessions to refresh lastUsed and useCount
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

  // Deep-clone into isolated draft so Cancel or backdrop click won't mutate data
  editingDraft = {
    id: session.id,
    name: session.name,
    color: session.color || 'default',
    urls: [...(session.urls || [])],
    titles: [...(session.titles || [])]
  };

  editSessionName.value = editingDraft.name;

  // Update color options in modal
  colorPicker.querySelectorAll('.color-option').forEach((opt) => {
    opt.classList.toggle('selected', opt.dataset.color === editingDraft.color);
  });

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
    tabsListInEdit.innerHTML = '<div style="padding:8px;font-size:11px;color:var(--text-muted);text-align:center;">All tabs removed. Add or cancel.</div>';
    return;
  }

  editingDraft.urls.forEach((url, index) => {
    const title = editingDraft.titles[index] || url;
    const tabItem = document.createElement('div');
    tabItem.className = 'tab-item';
    tabItem.innerHTML = `
      <span class="tab-title" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
      <button type="button" class="tab-remove" title="Remove tab">✕</button>
    `;

    tabItem.querySelector('.tab-remove').addEventListener('click', () => {
      editingDraft.urls.splice(index, 1);
      editingDraft.titles.splice(index, 1);
      renderTabsInEdit();
    });

    tabsListInEdit.appendChild(tabItem);
  });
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

  // Check name conflict
  const duplicate = sessions.some(
    (s) => s.id !== editingDraft.id && s.name.toLowerCase() === newName.toLowerCase()
  );
  if (duplicate) {
    showToast('Another session with this name already exists', 'error');
    return;
  }

  const targetIndex = sessions.findIndex((s) => s.id === editingDraft.id);
  if (targetIndex !== -1) {
    sessions[targetIndex].name = newName;
    sessions[targetIndex].color = editingDraft.color || 'default';
    sessions[targetIndex].urls = [...editingDraft.urls];
    sessions[targetIndex].titles = [...editingDraft.titles];
    sessions[targetIndex].tabCount = editingDraft.urls.length;

    await saveSessionsToStorage(sessions);
    closeEditModalFn();
    await loadSessions();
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

    const newSession = {
      ...original,
      id: Date.now().toString() + Math.random().toString(36).substring(2, 6),
      name: newName,
      createdAt: new Date().toISOString(),
      lastUsed: null,
      useCount: 0,
      order: maxOrder + 1
    };

    sessions.push(newSession);
    await saveSessionsToStorage(sessions);

    await loadSessions();
    showToast(`Duplicated "${newName}"`, 'success');
  } catch (error) {
    console.error('Error duplicating session:', error);
    showToast('Failed to duplicate session', 'error');
  }
}

/**
 * Delete Session with Undo
 */
async function deleteSession(sessionId) {
  try {
    const sessionToDelete = sessions.find((s) => s.id === sessionId);
    if (!sessionToDelete) {
      showToast('Session not found', 'error');
      return;
    }

    lastDeletedSession = { ...sessionToDelete };
    sessions = sessions.filter((s) => s.id !== sessionId);
    await saveSessionsToStorage(sessions);

    await loadSessions();

    showToastWithUndo(`Deleted "${sessionToDelete.name}"`, async () => {
      if (lastDeletedSession) {
        sessions.push(lastDeletedSession);
        // Re-sort to preserve order
        sessions.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
        await saveSessionsToStorage(sessions);
        lastDeletedSession = null;
        await loadSessions();
        showToast('Session restored', 'success');
      }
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

    if (session.urls.includes(activeTab.url)) {
      showToast('This tab is already in the session', 'info');
      return;
    }

    session.urls.push(activeTab.url);
    session.titles.push(activeTab.title || activeTab.url);
    session.tabCount = session.urls.length;

    await saveSessionsToStorage(sessions);
    await loadSessions();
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

  // Viewport bounds checking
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
async function exportSessions() {
  try {
    if (sessions.length === 0) {
      showToast('No sessions to export', 'info');
      return;
    }

    const data = JSON.stringify(sessions, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = `season-saver-backup-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showToast(`Exported ${sessions.length} sessions`, 'success');
  } catch (error) {
    console.error('Error exporting sessions:', error);
    showToast('Failed to export sessions', 'error');
  }
}

async function exportSingleSession(sessionId) {
  try {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;

    const data = JSON.stringify([session], null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    const safeName = session.name.replace(/[^a-z0-9]/gi, '-').toLowerCase();
    a.download = `session-${safeName}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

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
      if (!item.name || !Array.isArray(item.urls) || item.urls.length === 0) {
        continue;
      }

      // Validating urls
      const validUrls = item.urls.filter((u) => u && isValidUrl(u));
      if (validUrls.length === 0) continue;

      // Ensure titles array matches urls
      const titles = Array.isArray(item.titles) && item.titles.length === validUrls.length
        ? item.titles
        : validUrls.map((u) => u);

      let finalName = item.name;
      let suffix = 1;
      while (sessions.some((s) => s.name.toLowerCase() === finalName.toLowerCase())) {
        finalName = `${item.name} (${suffix})`;
        suffix++;
      }

      const newSession = {
        id: Date.now().toString() + Math.random().toString(36).substring(2, 7),
        name: finalName,
        urls: validUrls,
        titles,
        tabCount: validUrls.length,
        color: item.color || 'default',
        createdAt: item.createdAt || new Date().toISOString(),
        lastUsed: item.lastUsed || null,
        useCount: item.useCount || 0,
        order: maxOrder + 1 + count
      };

      sessions.push(newSession);
      count++;
    }

    if (count > 0) {
      await saveSessionsToStorage(sessions);
      await loadSessions();
      showToast(`Imported ${count} session(s) successfully`, 'success');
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

  // Find most restored session by useCount or lastUsed
  const withUsage = sessions.filter((s) => (s.useCount || 0) > 0 || s.lastUsed);
  if (withUsage.length > 0) {
    withUsage.sort((a, b) => (b.useCount || 0) - (a.useCount || 0) || new Date(b.lastUsed || 0) - new Date(a.lastUsed || 0));
    const most = withUsage[0].name;
    mostUsedSpan.textContent = most.length > 12 ? `${most.substring(0, 11)}…` : most;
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

  // Trigger entrance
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

  if (undoTimer) clearTimeout(undoTimer);

  const toast = document.createElement('div');
  toast.className = 'toast info';

  const textSpan = document.createElement('span');
  textSpan.textContent = message;

  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.className = 'toast-undo-btn';
  undoBtn.textContent = 'Undo';

  undoBtn.addEventListener('click', () => {
    onUndo();
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 200);
  });

  toast.appendChild(textSpan);
  toast.appendChild(undoBtn);
  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('show');
  });

  undoTimer = setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 250);
  }, 5000);
}
