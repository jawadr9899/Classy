export default defineBackground(() => {
  const appUrl = browser.runtime.getURL('/index.html');

  browser.action.onClicked.addListener(async () => {
    
    const existingTabs = await browser.tabs.query({ url: appUrl });

    if (existingTabs.length > 0 && existingTabs[0].id) {
      await browser.tabs.update(existingTabs[0].id, { active: true });
      if (existingTabs[0].windowId) {
        await browser.windows.update(existingTabs[0].windowId, { focused: true });
      }
    } else {
      await browser.tabs.create({ url: appUrl });
    }
  });
});