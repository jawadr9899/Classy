const insideExtension = typeof chrome !== "undefined" && !!chrome.storage;

export async function load<T>(key: string, fallback: T): Promise<T> {
  if (insideExtension) {
    const found = await chrome.storage.local.get(key);
    return key in found ? (found[key] as T) : fallback;
  }
  const text = localStorage.getItem(key);
  return text ? JSON.parse(text) : fallback;
}

export async function save(key: string, value: unknown) {
  if (insideExtension) await chrome.storage.local.set({ [key]: value });
  else localStorage.setItem(key, JSON.stringify(value));
}

export async function remove(key: string) {
  if (insideExtension) await chrome.storage.local.remove(key);
  else localStorage.removeItem(key);
}
