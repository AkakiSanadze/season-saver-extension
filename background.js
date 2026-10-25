// Service Worker for Season Saver Extension
// Handles tab restoration in the background and side panel behavior

// Configure side panel to open on extension action click
if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((err) => {
    console.warn('Could not set side panel behavior:', err);
  });
}

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((err) => {
      console.warn('Could not set side panel behavior on installed:', err);
    });
  }
});

// Fallback click listener for side panel opening
chrome.action.onClicked.addListener((tab) => {
  if (chrome.sidePanel?.open && tab?.windowId) {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch((error) => {
      console.warn('Failed to open side panel via onClicked:', error);
    });
  }
});

// Handle messages from popup / sidepanel
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'restoreSession') {
    restoreSession(message.session, message.sessionId, Boolean(message.inNewWindow))
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true; // Keep channel open for async response
  }
});

async function restoreSession(session, sessionId, inNewWindow = false) {
  try {
    // Get valid URLs from session
    const urls = (session.urls || []).filter((url) => url && isValidUrl(url));

    if (urls.length === 0) {
      return { success: false, error: 'No valid URLs in this session to restore' };
    }

    // Update last used timestamp and usage counter in storage
    const { sessions } = await chrome.storage.local.get('sessions');
    if (sessions && Array.isArray(sessions)) {
      const sessionIndex = sessions.findIndex((s) => s.id === sessionId);
      if (sessionIndex !== -1) {
        sessions[sessionIndex].lastUsed = new Date().toISOString();
        sessions[sessionIndex].useCount = (sessions[sessionIndex].useCount || 0) + 1;
        await chrome.storage.local.set({ sessions });
      }
    }

    if (inNewWindow) {
      // Create a brand new browser window with the session URLs
      await chrome.windows.create({
        url: urls,
        focused: true
      });
    } else {
      // Restore in the current browser window
      const tabPromises = urls.map((url, index) => {
        return chrome.tabs.create({
          url: url,
          active: index === 0 // First tab is focused, others background
        });
      });
      await Promise.all(tabPromises);
    }

    return {
      success: true,
      tabsOpened: urls.length,
      sessionName: session.name,
      inNewWindow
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
