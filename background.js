// Service Worker for Season Saver Extension
// Handles tab restoration in the background

// Open side panel when extension icon is clicked
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId }, () => {
    if (chrome.runtime.lastError) {
      console.error('Failed to open side panel:', chrome.runtime.lastError);
    }
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'restoreSession') {
    restoreSession(message.session, message.sessionId)
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ error: error.message }));
    return true; // Keep channel open for async response
  }
});

async function restoreSession(session, sessionId) {
  try {
    // Get valid URLs from session
    const urls = session.urls.filter(url => url && isValidUrl(url));

    if (urls.length === 0) {
      return { success: false, error: 'No valid URLs in this session' };
    }

    // Update last used timestamp
    const { sessions } = await chrome.storage.local.get('sessions');
    if (sessions) {
      const sessionIndex = sessions.findIndex(s => s.id === sessionId);
      if (sessionIndex !== -1) {
        sessions[sessionIndex].lastUsed = new Date().toISOString();
        await chrome.storage.local.set({ sessions });
      }
    }

    // Create all tabs
    const tabPromises = urls.map((url, index) => {
      return chrome.tabs.create({
        url: url,
        active: index === 0 // First tab is active, rest are in background
      });
    });

    await Promise.all(tabPromises);

    return {
      success: true,
      tabsOpened: urls.length,
      sessionName: session.name
    };
  } catch (error) {
    console.error('Error restoring session:', error);
    return { success: false, error: error.message };
  }
}

function isValidUrl(string) {
  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
