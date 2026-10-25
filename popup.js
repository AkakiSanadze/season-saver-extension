// DOM Elements
const sessionNameInput = document.getElementById('sessionName');
const saveBtn = document.getElementById('saveBtn');
const quickSaveBtn = document.getElementById('quickSaveBtn');
const tabCountSpan = document.getElementById('tabCount');
const sessionsList = document.getElementById('sessionsList');
const noSessionsMsg = document.getElementById('noSessions');
const searchInput = document.getElementById('searchInput');
const sortSelect = document.getElementById('sortSelect');
const totalSessionsSpan = document.getElementById('totalSessions');
const totalTabsSpan = document.getElementById('totalTabs');
const mostUsedSpan = document.getElementById('mostUsed');
const filterBtns = document.querySelectorAll('.filter-btn');
const importBtn = document.getElementById('importBtn');
const exportBtn = document.getElementById('exportBtn');
const importFileInput = document.getElementById('importFileInput');
const themeSelect = document.getElementById('themeSelect');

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

// State
let sessions = [];
let filteredSessions = [];
let currentFilter = 'all';
let currentSessionId = null;
let editingSession = null;
let selectedColor = 'default';
let draggedSessionId = null;

// Color mapping
const colorMap = {
  default: '#1a73e8',
  green: '#34a853',
  orange: '#fbbc04',
  red: '#ea4335',
  purple: '#9334e6',
  teal: '#00a8a8'
};

// Initialize the popup
document.addEventListener('DOMContentLoaded', initialize);

async function initialize() {
  const versionEl = document.getElementById('appVersion');
  if (versionEl && chrome.runtime?.getManifest) {
    versionEl.textContent = `v${chrome.runtime.getManifest().version}`;
  }
  await updateTabCount();
  await loadSessions();
  updateStatistics();
  await initTheme();
  setupEventListeners();
}

// Theme Management
async function initTheme() {
  const savedTheme = await getTheme();
  themeSelect.value = savedTheme || 'system';
  applyTheme(savedTheme || 'system');
  
  // Listen for theme changes
  themeSelect.addEventListener('change', async (e) => {
    const theme = e.target.value;
    await saveTheme(theme);
    applyTheme(theme);
  });
  
  // Listen for system theme changes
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
    console.error('Error getting theme:', error);
    return 'system';
  }
}

async function saveTheme(theme) {
  try {
    await chrome.storage.sync.set({ theme: theme });
  } catch (error) {
    console.error('Error saving theme:', error);
  }
}

function setupEventListeners() {
  // Save buttons
  saveBtn.addEventListener('click', saveSession);
  quickSaveBtn.addEventListener('click', quickSaveSession);
  
  // Input events
  sessionNameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') saveSession();
  });
  
  searchInput.addEventListener('input', filterSessions);
  sortSelect.addEventListener('change', filterSessions);
  
  // Filter buttons
  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      filterSessions();
    });
  });
  
  // Import/Export
  importBtn.addEventListener('click', () => importFileInput.click());
  exportBtn.addEventListener('click', exportSessions);
  importFileInput.addEventListener('change', importSessions);
  
  // Modal events
  closeEditModal.addEventListener('click', closeEditModalFn);
  cancelEditBtn.addEventListener('click', closeEditModalFn);
  saveEditBtn.addEventListener('click', saveEditChanges);
  
  // Color picker
  colorPicker.addEventListener('click', (e) => {
    if (e.target.classList.contains('color-option')) {
      colorPicker.querySelectorAll('.color-option').forEach(c => c.classList.remove('selected'));
      e.target.classList.add('selected');
      selectedColor = e.target.dataset.color;
    }
  });
  
  // Close modal on backdrop click
  editModal.addEventListener('click', (e) => {
    if (e.target === editModal) closeEditModalFn();
  });
  
  // Context menu
  document.addEventListener('click', () => hideContextMenu());
  document.addEventListener('contextmenu', (e) => {
    const sessionItem = e.target.closest('.session-item');
    if (sessionItem) {
      e.preventDefault();
      currentSessionId = sessionItem.dataset.id;
      showContextMenu(e.pageX, e.pageY);
    }
  });
  
  // Context menu actions
  contextMenu.addEventListener('click', (e) => {
    if (e.target.classList.contains('context-item')) {
      const action = e.target.dataset.action;
      handleContextAction(action);
    }
  });
  
  // Drag and drop for sessions list
  setupDragAndDrop();
}

function setupDragAndDrop() {
  sessionsList.addEventListener('dragover', (e) => {
    e.preventDefault();
    const sessionItem = e.target.closest('.session-item');
    if (!sessionItem || sessionItem.dataset.id === draggedSessionId) return;
    
    // Remove drag-over class from all items
    document.querySelectorAll('.session-item').forEach(item => {
      item.classList.remove('drag-over', 'drag-over-bottom');
    });
    
    const rect = sessionItem.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    
    if (e.clientY < midY) {
      sessionItem.classList.add('drag-over');
    } else {
      sessionItem.classList.add('drag-over-bottom');
    }
  });
  
  sessionsList.addEventListener('dragleave', (e) => {
    const sessionItem = e.target.closest('.session-item');
    if (sessionItem && !sessionItem.contains(e.relatedTarget)) {
      sessionItem.classList.remove('drag-over', 'drag-over-bottom');
    }
  });
  
  sessionsList.addEventListener('drop', (e) => {
    e.preventDefault();
    const targetItem = e.target.closest('.session-item');
    
    // Remove all drag-over classes
    document.querySelectorAll('.session-item').forEach(item => {
      item.classList.remove('drag-over', 'drag-over-bottom');
    });
    
    if (!targetItem || !draggedSessionId || targetItem.dataset.id === draggedSessionId) {
      return;
    }
    
    const targetId = targetItem.dataset.id;
    handleSessionDrop(draggedSessionId, targetId);
    
    // Clear dragging state
    document.querySelectorAll('.session-item').forEach(item => {
      item.classList.remove('dragging');
    });
    draggedSessionId = null;
  });
  
  sessionsList.addEventListener('dragend', () => {
    document.querySelectorAll('.session-item').forEach(item => {
      item.classList.remove('dragging', 'drag-over', 'drag-over-bottom');
    });
    draggedSessionId = null;
  });
}

function handleSessionDrop(draggedId, targetId) {
  if (draggedId === targetId) return;
  
  // Find indices in filtered sessions
  const draggedIndex = filteredSessions.findIndex(s => s.id === draggedId);
  const targetIndex = filteredSessions.findIndex(s => s.id === targetId);
  
  if (draggedIndex === -1 || targetIndex === -1) return;
  
  // Check if drop is above or below the middle
  const draggedElement = document.querySelector(`.session-item[data-id="${draggedId}"]`);
  const targetElement = document.querySelector(`.session-item[data-id="${targetId}"]`);
  
  if (!draggedElement || !targetElement) return;
  
  const rect = targetElement.getBoundingClientRect();
  const midY = rect.top + rect.height / 2;
  
  // Remove from current position
  const [draggedSession] = filteredSessions.splice(draggedIndex, 1);
  
  // Calculate new index
  let newIndex = targetIndex;
  if (draggedIndex < targetIndex && draggedElement.classList.contains('drag-over-bottom')) {
    newIndex = targetIndex; // Insert after
  } else if (draggedIndex < targetIndex && draggedElement.classList.contains('drag-over')) {
    newIndex = targetIndex - 1; // Insert before (but index shifted due to splice)
  } else if (draggedIndex > targetIndex && draggedElement.classList.contains('drag-over')) {
    newIndex = targetIndex; // Insert before
  } else if (draggedIndex > targetIndex && draggedElement.classList.contains('drag-over-bottom')) {
    newIndex = targetIndex + 1; // Insert after (but index shifted due to splice)
  }
  
  // Insert at new position
  filteredSessions.splice(newIndex >= 0 ? newIndex : 0, 0, draggedSession);
  
  // Update order values for all sessions based on new positions
  filteredSessions.forEach((session, index) => {
    session.order = index;
  });
  
  // Reorder the main sessions array to match filtered order
  const orderedIds = filteredSessions.map(s => s.id);
  sessions.sort((a, b) => {
    return orderedIds.indexOf(a.id) - orderedIds.indexOf(b.id);
  });
  
  // Save to storage and re-render
  saveSessionsToStorage(sessions).then(() => {
    renderSessions();
    showToast('Session order changed', 'success');
  });
}

async function updateTabCount() {
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });
    tabCountSpan.textContent = tabs.length;
  } catch (error) {
    console.error('Error getting tab count:', error);
    tabCountSpan.textContent = '0';
  }
}

async function saveSession() {
  const name = sessionNameInput.value.trim();

  if (!name) {
    showToast('Please enter a session name', 'error');
    sessionNameInput.focus();
    return;
  }

  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });

    if (tabs.length === 0) {
      showToast('No tabs to save', 'error');
      return;
    }

    // Check for duplicate session name
    if (sessions.some(s => s.name.toLowerCase() === name.toLowerCase())) {
      showToast('A session with this name already exists', 'error');
      return;
    }

    // Calculate order - new sessions go to the end
    const maxOrder = sessions.reduce((max, s) => Math.max(max, s.order || 0), -1);
    
    const session = {
      id: Date.now().toString(),
      name: name,
      urls: tabs.map(tab => tab.url),
      titles: tabs.map(tab => tab.title),
      tabCount: tabs.length,
      color: 'default',
      createdAt: new Date().toISOString(),
      lastUsed: null,
      order: maxOrder + 1
    };

    await saveSessionToStorage(session);
    sessionNameInput.value = '';
    await loadSessions();
    updateStatistics();
    showToast(`Session "${name}" saved with ${tabs.length} tabs`, 'success');
  } catch (error) {
    console.error('Error saving session:', error);
    showToast('Failed to save session', 'error');
  }
}

async function quickSaveSession() {
  try {
    const tabs = await chrome.tabs.query({ currentWindow: true });

    if (tabs.length === 0) {
      showToast('No tabs to save', 'error');
      return;
    }

    const date = new Date();
    const name = `Session ${date.toLocaleDateString()} ${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`;
    
    // Check if similar name exists, add suffix if needed
    let finalName = name;
    let counter = 1;
    while (sessions.some(s => s.name === finalName)) {
      finalName = `${name} (${counter})`;
      counter++;
    }

    // Calculate order - new sessions go to the end
    const maxOrder = sessions.reduce((max, s) => Math.max(max, s.order || 0), -1);
    
    const session = {
      id: Date.now().toString(),
      name: finalName,
      urls: tabs.map(tab => tab.url),
      titles: tabs.map(tab => tab.title),
      tabCount: tabs.length,
      color: 'default',
      createdAt: new Date().toISOString(),
      lastUsed: null,
      order: maxOrder + 1
    };

    await saveSessionToStorage(session);
    await loadSessions();
    updateStatistics();
    showToast(`Session "${finalName}" saved with ${tabs.length} tabs`, 'success');
  } catch (error) {
    console.error('Error quick saving session:', error);
    showToast('Failed to save session', 'error');
  }
}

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
  const searchTerm = searchInput.value.toLowerCase();
  
  // Apply search filter
  filteredSessions = sessions.filter(session => {
    const matchesSearch = session.name.toLowerCase().includes(searchTerm) ||
                         session.titles.some(t => t.toLowerCase().includes(searchTerm));
    return matchesSearch;
  });
  
  // Apply date filter
  const now = new Date();
  filteredSessions = filteredSessions.filter(session => {
    const created = new Date(session.createdAt);
    
    switch (currentFilter) {
      case 'today':
        return created.toDateString() === now.toDateString();
      case 'week':
        const weekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
        return created >= weekAgo;
      case 'month':
        const monthAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);
        return created >= monthAgo;
      default:
        return true;
    }
  });
  
  // Apply sorting
  const sortValue = sortSelect.value;
  filteredSessions.sort((a, b) => {
    switch (sortValue) {
      case 'date-desc':
        // If both have order, respect it first, then by date
        if (a.order !== undefined && b.order !== undefined) {
          return a.order - b.order || new Date(b.createdAt) - new Date(a.createdAt);
        }
        return new Date(b.createdAt) - new Date(a.createdAt);
      case 'date-asc':
        if (a.order !== undefined && b.order !== undefined) {
          return a.order - b.order || new Date(a.createdAt) - new Date(b.createdAt);
        }
        return new Date(a.createdAt) - new Date(b.createdAt);
      case 'tabs-desc':
        return b.tabCount - a.tabCount;
      case 'tabs-asc':
        return a.tabCount - b.tabCount;
      case 'name-asc':
        return a.name.localeCompare(b.name);
      case 'name-desc':
        return b.name.localeCompare(a.name);
      case 'used-desc':
        const aUsed = a.lastUsed ? new Date(a.lastUsed) : new Date(0);
        const bUsed = b.lastUsed ? new Date(b.lastUsed) : new Date(0);
        return bUsed - aUsed;
      default:
        // Default: sort by order
        return (a.order || 0) - (b.order || 0);
    }
  });
  
  renderSessions();
}

function renderSessions() {
  sessionsList.innerHTML = '';

  if (filteredSessions.length === 0) {
    noSessionsMsg.style.display = 'block';
    return;
  }

  noSessionsMsg.style.display = 'none';

  for (const session of filteredSessions) {
    const sessionEl = createSessionElement(session);
    sessionsList.appendChild(sessionEl);
  }
}

function createSessionElement(session) {
  const div = document.createElement('div');
  div.className = `session-item color-${session.color || 'default'}`;
  div.dataset.id = session.id;

  const date = new Date(session.createdAt).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  // Get first few tab titles for preview
  const tabsPreview = session.titles.slice(0, 3).join(', ');
  const moreTabs = session.titles.length > 3 ? ` +${session.titles.length - 3} more` : '';

  div.innerHTML = `
    <div class="drag-handle" draggable="true" title="Drag to reorder">⋮⋮</div>
    <div class="session-content">
      <div class="session-header">
        <div class="session-info">
          <div class="session-name">${escapeHtml(session.name)}</div>
          <div class="session-meta">${session.tabCount} tabs • ${date}</div>
          <div class="session-tabs-preview" title="${escapeHtml(session.titles.join('\n'))}">
            ${escapeHtml(tabsPreview)}${moreTabs ? escapeHtml(moreTabs) : ''}
          </div>
        </div>
        <div class="session-actions">
          <button class="action-btn restore-btn" data-id="${session.id}" title="Restore">Restore</button>
          <button class="action-btn edit-btn" data-id="${session.id}" title="Edit">Edit</button>
          <button class="action-btn delete-btn" data-id="${session.id}" title="Delete">Delete</button>
        </div>
      </div>
    </div>
  `;

  // Add event listeners
  div.querySelector('.restore-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    restoreSession(session.id);
  });
  
  div.querySelector('.edit-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    openEditModal(session.id);
  });
  
  div.querySelector('.delete-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    deleteSession(session.id);
  });

  // Drag event listeners - only on handle
  const handle = div.querySelector('.drag-handle');
  handle.addEventListener('dragstart', (e) => {
    e.stopPropagation();
    draggedSessionId = session.id;
    div.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', session.id);
  });

  handle.addEventListener('dragend', (e) => {
    e.stopPropagation();
    div.classList.remove('dragging');
    draggedSessionId = null;
  });

  return div;
}

async function restoreSession(sessionId) {
  try {
    const session = sessions.find(s => s.id === sessionId);

    if (!session) {
      showToast('Session not found', 'error');
      return;
    }

    // Send message to background script to restore session
    // This ensures all tabs are created even if popup closes
    const response = await chrome.runtime.sendMessage({
      action: 'restoreSession',
      session: session,
      sessionId: sessionId
    });

    if (response && response.success) {
      showToast(`Opened ${response.tabsOpened} tabs from "${response.sessionName}"`, 'success');
    } else {
      showToast(response?.error || 'Failed to restore session', 'error');
    }
  } catch (error) {
    console.error('Error restoring session:', error);
    showToast('Failed to restore session', 'error');
  }
}

async function deleteSession(sessionId) {
  try {
    const sessionToDelete = sessions.find(s => s.id === sessionId);

    if (!sessionToDelete) {
      showToast('Session not found', 'error');
      return;
    }

    sessions = sessions.filter(s => s.id !== sessionId);
    await saveSessionsToStorage(sessions);
    
    await loadSessions();
    showToast(`Session "${sessionToDelete.name}" deleted`, 'success');
  } catch (error) {
    console.error('Error deleting session:', error);
    showToast('Failed to delete session', 'error');
  }
}

// Edit Modal Functions
function openEditModal(sessionId) {
  editingSession = sessions.find(s => s.id === sessionId);
  
  if (!editingSession) {
    showToast('Session not found', 'error');
    return;
  }

  editSessionName.value = editingSession.name;
  selectedColor = editingSession.color || 'default';
  
  // Update color picker
  colorPicker.querySelectorAll('.color-option').forEach(opt => {
    opt.classList.toggle('selected', opt.dataset.color === selectedColor);
  });
  
  // Render tabs list
  renderTabsInEdit();
  
  editModal.classList.add('show');
}

function renderTabsInEdit() {
  if (!editingSession) return;
  
  tabsInEdit.textContent = editingSession.titles.length;
  tabsListInEdit.innerHTML = '';
  
  editingSession.titles.forEach((title, index) => {
    const tabItem = document.createElement('div');
    tabItem.className = 'tab-item';
    tabItem.innerHTML = `
      <span class="tab-title" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
      <button class="tab-remove" data-index="${index}" title="Remove tab">✕</button>
    `;
    
    tabItem.querySelector('.tab-remove').addEventListener('click', () => {
      removeTabFromEdit(index);
    });
    
    tabsListInEdit.appendChild(tabItem);
  });
}

function removeTabFromEdit(index) {
  if (!editingSession) return;
  
  editingSession.urls.splice(index, 1);
  editingSession.titles.splice(index, 1);
  editingSession.tabCount = editingSession.urls.length;
  
  renderTabsInEdit();
}

function closeEditModalFn() {
  editModal.classList.remove('show');
  editingSession = null;
}

async function saveEditChanges() {
  if (!editingSession) return;
  
  const newName = editSessionName.value.trim();
  
  if (!newName) {
    showToast('Please enter a session name', 'error');
    editSessionName.focus();
    return;
  }
  
  // Check for duplicate name (excluding current session)
  const duplicateExists = sessions.some(s => 
    s.id !== editingSession.id && 
    s.name.toLowerCase() === newName.toLowerCase()
  );
  
  if (duplicateExists) {
    showToast('A session with this name already exists', 'error');
    return;
  }
  
  // Update session
  editingSession.name = newName;
  editingSession.color = selectedColor;
  
  // Save to storage
  await saveSessionsToStorage(sessions);
  
  await loadSessions();
  closeEditModalFn();
  showToast('Session updated successfully', 'success');
}

// Duplicate Session
async function duplicateSession(sessionId) {
  try {
    const originalSession = sessions.find(s => s.id === sessionId);
    
    if (!originalSession) {
      showToast('Session not found', 'error');
      return;
    }
    
    // Generate new name
    let newName = `${originalSession.name} (Copy)`;
    let counter = 1;
    while (sessions.some(s => s.name === newName)) {
      newName = `${originalSession.name} (Copy ${counter})`;
      counter++;
    }
    
    // Calculate order - new sessions go to the end
    const maxOrder = sessions.reduce((max, s) => Math.max(max, s.order || 0), -1);
    
    const newSession = {
      ...originalSession,
      id: Date.now().toString(),
      name: newName,
      createdAt: new Date().toISOString(),
      lastUsed: null,
      order: maxOrder + 1
    };
    
    sessions.push(newSession);
    await saveSessionsToStorage(sessions);
    
    await loadSessions();
    updateStatistics();
    showToast(`Session "${newName}" created`, 'success');
  } catch (error) {
    console.error('Error duplicating session:', error);
    showToast('Failed to duplicate session', 'error');
  }
}

// Context Menu Functions
function showContextMenu(x, y) {
  contextMenu.style.left = `${x}px`;
  contextMenu.style.top = `${y}px`;
  contextMenu.classList.add('show');
}

function hideContextMenu() {
  contextMenu.classList.remove('show');
}

function handleContextAction(action) {
  if (!currentSessionId) return;
  
  switch (action) {
    case 'restore':
      restoreSession(currentSessionId);
      break;
    case 'edit':
      openEditModal(currentSessionId);
      break;
    case 'duplicate':
      duplicateSession(currentSessionId);
      break;
    case 'export':
      exportSession(currentSessionId);
      break;
    case 'delete':
      deleteSession(currentSessionId);
      break;
  }
  
  hideContextMenu();
}

// Export/Import Functions
async function exportSessions() {
  try {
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

async function exportSession(sessionId) {
  try {
    const session = sessions.find(s => s.id === sessionId);
    
    if (!session) {
      showToast('Session not found', 'error');
      return;
    }
    
    const data = JSON.stringify([session], null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `session-${session.name.replace(/[^a-z0-9]/gi, '-')}.json`;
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
    const importedSessions = JSON.parse(text);
    
    if (!Array.isArray(importedSessions)) {
      throw new Error('Invalid format');
    }
    
    let importedCount = 0;
    
    for (const session of importedSessions) {
      // Validate session structure
      if (!session.name || !session.urls || !Array.isArray(session.urls)) {
        continue;
      }
      
      // Generate new ID to avoid conflicts
      const maxOrder = sessions.reduce((max, s) => Math.max(max, s.order || 0), -1);
      
      const newSession = {
        ...session,
        id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
        createdAt: new Date().toISOString(),
        lastUsed: null,
        order: maxOrder + 1 + importedCount
      };
      
      // Avoid duplicate names
      let finalName = newSession.name;
      let counter = 1;
      while (sessions.some(s => s.name === finalName)) {
        finalName = `${newSession.name} (${counter})`;
        counter++;
      }
      newSession.name = finalName;
      
      sessions.push(newSession);
      importedCount++;
    }
    
    await saveSessionsToStorage(sessions);
    await loadSessions();
    updateStatistics();
    
    showToast(`Imported ${importedCount} session(s)`, 'success');
  } catch (error) {
    console.error('Error importing sessions:', error);
    showToast('Failed to import sessions. Invalid file format.', 'error');
  }
  
  // Reset file input
  event.target.value = '';
}

// Statistics
function updateStatistics() {
  const totalSessions = sessions.length;
  const totalTabs = sessions.reduce((sum, s) => sum + (s.tabCount || 0), 0);
  
  totalSessionsSpan.textContent = totalSessions;
  totalTabsSpan.textContent = totalTabs;
  
  // Find most used session
  const usedSessions = sessions.filter(s => s.lastUsed).sort((a, b) => {
    return new Date(b.lastUsed) - new Date(a.lastUsed);
  });
  
  if (usedSessions.length > 0) {
    mostUsedSpan.textContent = usedSessions[0].name.length > 10 
      ? usedSessions[0].name.substring(0, 10) + '...'
      : usedSessions[0].name;
  } else {
    mostUsedSpan.textContent = '-';
  }
}

// Storage functions
async function getSessions() {
  try {
    const result = await chrome.storage.local.get('sessions');
    return result.sessions || [];
  } catch (error) {
    console.error('Error getting sessions:', error);
    return [];
  }
}

async function saveSessionToStorage(session) {
  sessions.push(session);
  await chrome.storage.local.set({ sessions: sessions });
}

async function saveSessionsToStorage(sessionsToSave) {
  await chrome.storage.local.set({ sessions: sessionsToSave });
}

// Utility functions
function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function isValidUrl(string) {
  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  
  // Trigger reflow for animation
  toast.offsetHeight;
  toast.classList.add('show');
  
  setTimeout(() => {
    toast.classList.remove('show');
    setTimeout(() => toast.remove(), 300);
  }, 2500);
}
