// Service Worker for Season Saver Extension
// Handles tab restoration in the background and side panel behavior

function configureSidePanel() {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((err) => {
      console.warn('Could not set side panel behavior:', err);
    });
  }
}

configureSidePanel();
chrome.runtime.onInstalled.addListener(configureSidePanel);

// Fallback click listener only when setPanelBehavior is unavailable
if (!chrome.sidePanel?.setPanelBehavior) {
  chrome.action.onClicked.addListener((tab) => {
    if (chrome.sidePanel?.open && tab?.windowId) {
      chrome.sidePanel.open({ windowId: tab.windowId }).catch((error) => {
        console.warn('Failed to open side panel via onClicked:', error);
      });
    }
  });
}

// Handle messages from side panel
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.action === 'restoreSession') {
    restoreSession(
      message.session,
      message.sessionId,
      Boolean(message.inNewWindow),
      message.windowId ?? null
    )
      .then((result) => sendResponse(result))
      .catch((error) => sendResponse({ success: false, error: error.message }));
    return true; // Keep channel open for async response
  }
  return false;
});

async function restoreSession(session, sessionId, inNewWindow = false, windowId = null) {
  try {
    const urls = (session?.urls || []).filter((url) => url && isValidUrl(url));

    if (urls.length === 0) {
      return { success: false, error: 'No valid URLs in this session to restore' };
    }

    if (inNewWindow) {
      await chrome.windows.create({
        url: urls,
        focused: true
      });
    } else {
      // Create tabs sequentially to guarantee saved order
      for (let i = 0; i < urls.length; i++) {
        const createProps = {
          url: urls[i],
          active: i === 0
        };
        if (windowId !== null) {
          createProps.windowId = windowId;
        }
        await chrome.tabs.create(createProps);
      }
    }

    // Update last used timestamp and usage counter in storage
    const { sessions } = await chrome.storage.local.get('sessions');
    if (Array.isArray(sessions)) {
      const sessionIndex = sessions.findIndex((s) => s.id === sessionId);
      if (sessionIndex !== -1) {
        sessions[sessionIndex].lastUsed = new Date().toISOString();
        sessions[sessionIndex].useCount = (sessions[sessionIndex].useCount || 0) + 1;
        await chrome.storage.local.set({ sessions });
      }
    }

    return {
      success: true,
      tabsOpened: urls.length,
      sessionName: session?.name,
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
